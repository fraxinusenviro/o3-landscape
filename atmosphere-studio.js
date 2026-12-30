/* OZONE — the Atmosphere Studio (classic script after app.js, before studio.js; shares the explorer's globals: S, gl, $,
 * makeProgram, SHADOW, showToast, setRangeBackground). The model is atmosphere.js (OzoneAtmosphere); this file draws it.
 *
 *  SKY      One full-screen pass: the clear sky by the sun's height, haze, stars by hashing the view direction, the Milky Way,
 *           the moon with its phase, aurora as noise curtains, noctilucent clouds, meteors, layered clouds drifting on
 *           the wind, a storm's shelf cloud and lightning, and the special skies (eclipse, twin suns and a ringed planet,
 *           impressionist strokes, a synthwave sun, the sea surface seen from below). A few fbm octaves; no ray marching.
 *  LIGHT    The same computed atmosphere gives app.js its key light (sun or moon: direction, strength, colour), the sky's light
 *           on the ground, the haze colour, its glow toward the sun and the view distance (the hooks atmosSunDir,
 *           atmosSunPower, atmosFogColor, atmosFogScale, atmosUniforms, atmosDrawSky). Clouds cast moving shadows on the ground
 *           and the vegetation; under water the sun arrives as caustics.
 *  PANEL    A pane of the Studio's editor (OzoneStudio.addPane) — a floating panel where there is no Studio shell — with the
 *           skies as rendered thumbnails and each sky's parameters, and an Atmosphere tab on the ribbon (AtmosphereRibbon).
 *  MOTION   Clouds drift, aurora and stars move, lightning flashes and the time-lapse runs only while Animate is on, which
 *           starts off when the system asks for reduced motion; lightning flashes never show then.
 *  KEPT     The chosen sky, each sky's changed parameters, the hour and Animate are kept in this browser (ozone.atmosphere). */
(function () {
  'use strict';
  const AM = window.OzoneAtmosphere; if (!AM || typeof gl === 'undefined' || !gl) return;
  const doc = document, make = (tag, cls, html) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const KEY = 'ozone.atmosphere';

  /* ================================================================ state */
  const AT = {
    preset: 'cumulus', lastStudio: 'cumulus', params: {}, open: false, animate: !reduced.matches, volume: !matchMedia('(pointer: coarse)').matches, steps: 26, small: false, flashes: true, timelapse: false, tlRate: 0.4,
    cur: null, from: null, fade: null, clock: 0, last: 0, wind: [0, 0], flash: { v: 0, next: 0, pulses: [], dir: [0, -1], seed: 0, bolt: 0 },
    prog: null, failed: false, loc: new Map(), thumbs: new Map(),
  };
  const sky = () => AM.byId(AT.preset);
  const studioSky = () => AM.isStudio(AT.preset);
  const paramsOf = (id) => AM.paramsFor(id, AT.params[id]);
  const motion = () => AT.animate;

  /* ================================================================ the sky shader */
  const SKY_V = `#version 300 es
out vec2 vUV;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const SKY_F = () => `#version 300 es
precision highp float;
in vec2 vUV;out vec4 frag;
uniform vec3 uRight;uniform vec3 uUp;uniform vec3 uFwd;uniform vec2 uTan;uniform vec3 uCam;uniform float uGround;
uniform vec3 uSun;uniform vec3 uMoon;uniform vec3 uZen;uniform vec3 uHor;uniform vec3 uGlow;uniform vec3 uSunCol;uniform vec3 uCloudLit;uniform vec3 uCloudShade;uniform vec3 uAurA;uniform vec3 uAurB;
uniform float uMoonK;uniform float uPhase;uniform float uStars;uniform float uMilky;uniform float uAurora;uniform float uNlc;uniform float uMeteors;uniform float uShelf;
uniform float uHorPow;uniform float uSkyHaze;uniform float uExposure;uniform float uHdr;uniform float uTime;uniform float uMotion;uniform vec2 uWindFrom,uShape;uniform float uVol;uniform vec3 uKey;uniform vec4 uFlash;uniform int uMode;
${ATMOS_GLSL}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
// Stars: a point in some cells of a 3D grid hashed by the view direction, at two scales, coloured by temperature, twinkling.
vec3 stars(vec3 d){vec3 c=vec3(0.);for(int l=0;l<2;l++){float sc=l==0?90.:210.,keep=l==0?.93:.84;vec3 p=d*sc,i=floor(p),f=fract(p),r=h33(i+float(l)*41.);
  if(r.x<keep)continue;vec3 o=.2+.6*h33(i+7.);float px=max(length(fwidth(p)),.02),s=exp(-dot(f-o,f-o)/(px*px*.35));
  float b=pow((r.x-keep)/(1.-keep),3.)*(l==0?2.6:1.1)+.12;b*=mix(1.,.65+.35*sin(uTime*(2.+r.z*5.)+r.y*30.),uMotion);
  c+=mix(vec3(.75,.82,1.),vec3(1.,.86,.7),r.y)*s*b;}return c;}
vec3 milky(vec3 d){vec3 n=normalize(vec3(.42,.55,-.72));float b=dot(d,n),band=exp(-b*b*18.);if(band<.01)return vec3(0.);
 float m=n3(d*7.)*.55+n3(d*17.)*.3+n3(d*41.)*.15,dust=smoothstep(.42,.7,n3(d*11.+3.7))*exp(-b*b*90.);
 return vec3(.62,.62,.78)*band*(.25+.75*m)*(1.-.75*dust);}
// The moon: a sphere lit from the side its phase puts the sun (new: from behind, full: from the viewer), with maria and a halo.
vec3 moon(vec3 d,out float a){a=0.;vec3 m=normalize(uMoon);float c=dot(d,m);if(c<.97)return vec3(0.);
 float R=.026,lit0=(1.-cos(uPhase*6.2832))*.5;vec3 rt=normalize(cross(vec3(0.,1.,0.),m)),up=cross(m,rt);vec2 uv=vec2(dot(d,rt),dot(d,up))/R;float r2=dot(uv,uv);
 vec3 col=vec3(.75,.8,.95)*.09*exp(-sqrt(r2)*.8)*lit0;
 if(r2<1.){vec3 n=vec3(uv,sqrt(1.-r2));float th=uPhase*6.2832;vec3 L=vec3(sin(th),0.,-cos(th));
  float lit=smoothstep(-.03,.08,dot(n,L)),mar=.7+.3*smoothstep(.35,.65,atFbm(uv*2.2+4.,3));a=smoothstep(1.,.9,r2);col=mix(col,vec3(1.,.97,.9)*lit*mar+vec3(.025,.03,.045),a);}
 return col;}
// Aurora: curtains as bands on stacked planes high above, wavering along their length, with rays; green low, the second colour high.
vec3 aurora(vec3 d){if(d.y<.015)return vec3(0.);vec3 acc=vec3(0.);float t=uTime*.03*uMotion+11.;
 for(int i=0;i<16;i++){float fi=float(i)/16.;vec2 p=d.xz/d.y*(1.+fi*1.6)*.32;float u=p.x,v=-p.y;
  float f=1.3+.6*sin(u*.45+t)+.9*(atNoise(vec2(u*.6+t*1.7,1.3))-.5)+.5*(atNoise(vec2(u*1.9-t*2.3,7.1))-.5);
  float band=exp(-pow((v-f)*3.2,2.))+.6*exp(-pow((v-f-1.1)*3.8,2.)),rn=atNoise(vec2(u*13.+t*9.,fi*.7)),rays=.12+1.5*rn*rn;
  acc+=mix(uAurA,uAurB,smoothstep(.2,.85,fi))*band*rays*(1.-fi)*(1.-fi);}
 return acc*.16*smoothstep(.015,.18,d.y);}
vec3 meteors(vec3 d){vec3 c=vec3(0.);float rate=mix(9.,1.6,uMeteors);
 for(int i=0;i<4;i++){float k=uTime/rate+float(i)*.37,id=floor(k),ph=fract(k);if(ph>.16)continue;float life=ph/.16;
  vec3 r=h33(vec3(id,float(i),3.7));float az=r.x*6.2832,el=.3+.6*r.y;vec3 p0=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));
  vec3 side=normalize(cross(p0,vec3(0.,1.,0.))),dn=normalize(vec3(0.,-1.,0.)+p0*p0.y),dir=normalize(mix(side*(r.z>.5?1.:-1.),dn,.45));
  vec3 head=normalize(p0+dir*.32*life),tail=normalize(p0+dir*.32*max(life-.4,0.)),ab=head-tail;
  float h=clamp(dot(d-tail,ab)/max(dot(ab,ab),1e-6),0.,1.),dist=length(d-tail-ab*h),w=.0016+.0012*h;
  c+=vec3(.85,.92,1.)*exp(-dist*dist/(w*w))*h*h*(1.-life)*1.8;}return c;}
void main(){
 vec3 d=normalize(uFwd+uRight*(vUV.x*2.-1.)*uTan.x+uUp*(vUV.y*2.-1.)*uTan.y);
 if(uMode==3){vec2 q=vec2(atan(d.x,d.z)*3.,d.y*9.);d=normalize(d+vec3(atNoise(q*1.7)-.5,(atNoise(q*1.7+9.)-.5)*.4,atNoise(q*1.7+4.)-.5)*.06);}
 vec3 s=normalize(uSun);float h=max(d.y,0.),ca=dot(d,s);vec2 hz=normalize(d.xz+1e-5);
 vec3 haze=atHaze(d,uHor,uGlow,s);
 vec3 sky=atHaze(d,mix(uHor,uZen,pow(h,uHorPow)),uGlow,s);
 sky=mix(sky,haze,uSkyHaze*(1.-smoothstep(0.,.12+.6*uSkyHaze,h)));
 if(uMode==5){
  // UNDER WATER: the surface overhead, bright inside Snell's window, rippling with caustics, and shafts from the refracted sun.
  float win=1.-smoothstep(.78,.88,acos(clamp(d.y,-1.,1.)));vec2 p=d.xz/max(d.y,.05)*2.;float c=atCaustic(p,uTime*.6*uMotion+3.);
  sky+=vec3(.55,.85,.85)*win*(.25+.55*c)*h;
  vec3 sr=normalize(vec3(s.x*.45,1.,s.z*.45)),a1=normalize(cross(sr,vec3(1.,0.,0.))),a2=cross(sr,a1);float ang=atan(dot(d,a2),dot(d,a1)),sa=max(dot(d,sr),0.);
  sky+=vec3(.6,.95,.9)*smoothstep(.45,1.,atNoise(vec2(ang*16.,uTime*.15*uMotion)))*pow(sa,3.)*.5;
  vec3 mo=d*60.+vec3(0.,uTime*.4*uMotion,0.),mf=fract(mo)-.5;float mr=h31(floor(mo));sky+=vec3(.7,.9,.85)*step(.97,mr)*exp(-dot(mf,mf)*90.)*.25;
  frag=vec4(min(sky*uExposure,vec3(1.)),1.);return;}
 if(d.y<0.){
  vec3 g=haze;
  if(uMode==4){float t=(uCam.y-uGround)/max(-d.y,1e-3);vec2 p=(uCam.xz+d.xz*t)/12.,fw=fwidth(p),ga=abs(fract(p-.5)-.5)/max(fw,1e-4);g=mix(g,vec3(.03,0.,.07),.6)+vec3(.25,.9,1.)*(1.-min(min(ga.x,ga.y),1.))*(1.-smoothstep(.15,.5,max(fw.x,fw.y)))*.8;}
  frag=vec4(min(g*uExposure,vec3(1.)),1.);return;}
 float fadeH=smoothstep(0.,.12,d.y);
 // the night sky, behind everything
 if(uStars>0.)sky+=stars(d)*uStars*fadeH*(1.+uMilky*1.2*exp(-pow(dot(d,normalize(vec3(.42,.55,-.72))),2.)*18.));
 if(uMilky>0.)sky+=milky(d)*uMilky*.28*fadeH;
 if(uAurora>0.)sky+=aurora(d)*uAurora;
 if(uNlc>0.){vec2 p=d.xz/(d.y+.04)*.55;float w=atFbm(p*1.3+vec2(uTime*.004*uMotion,0.),4),rip=.55+.45*sin(dot(p,vec2(7.,3.))+w*9.);
  float toward=max(dot(hz,normalize(s.xz+1e-5)),0.);sky+=vec3(.5,.78,1.)*smoothstep(.42,.72,w)*rip*smoothstep(0.,.03,d.y)*(1.-smoothstep(.1,.32,d.y))*(.25+.75*toward)*uNlc*.95;}
 if(uMeteors>0.)sky+=meteors(d);
 float ma;vec3 mc=moon(d,ma);if(uMoonK>0.)sky=mix(sky+mc*uMoonK*(1.-ma),mc*uMoonK+sky*(1.-uMoonK),ma*min(uMoonK*1.5,1.));
 // the sun, and what the special skies put in its place
 vec3 rt=normalize(cross(vec3(0.,1.,0.),s)),up=cross(s,rt);
 if(uMode==1){
  // ECLIPSE: the moon's black disc in a streaming corona with pink prominences at the limb.
  float r=acos(clamp(ca,-1.,1.)),R=.028,ang=atan(dot(d,up),dot(d,rt));
  if(r<R)sky=vec3(.004,.004,.008);
  else{float q=r-R,st=pow(atNoise(vec2(ang*4.5,2.)),2.)*1.6+.3;sky+=vec3(.9,.93,1.)*(exp(-q/.012)*.9+exp(-q/(.05*st))*.45*st+exp(-q/.2)*.06);
   sky+=vec3(1.,.28,.4)*exp(-pow(q/.0014,2.))*smoothstep(.55,.85,atNoise(vec2(ang*12.,5.)));}}
 else if(uMode==4){
  // SYNTHWAVE: a great striped sun sinking into the horizon, its glow, and a bright line where the grid meets the sky.
  vec2 q=vec2(dot(d,rt),dot(d,up))/.16;float r=length(q);
  if(ca>0.){float disc=1.-smoothstep(.985,1.,r);if(q.y<.2){float k=fract((q.y-.2)*5.5-uTime*.12*uMotion),gap=mix(.08,.6,clamp((.2-q.y)/1.2,0.,1.));disc*=step(gap,k);}
   sky=mix(sky,mix(vec3(1.,.12,.55),vec3(1.,.9,.32),smoothstep(-.9,.85,q.y)),disc);sky+=vec3(1.,.25,.6)*exp(-max(r-1.,0.)*3.5)*.32;}
  sky+=vec3(1.,.35,.85)*exp(-d.y*70.)*.55;}
 else{
  float disk=smoothstep(.999925,.999945,ca);sky+=uSunCol*(pow(max(ca,0.),1400.)*.6+pow(max(ca,0.),110.)*.12);sky=mix(sky,uSunCol*1.6,disk*min(1.,dot(uSunCol,vec3(1.))));
  if(uMode==2){
   // TWIN SUNS: a second, smaller orange sun, and a ringed gas giant (a ray-traced sphere and ring plane) lit by the first.
   vec3 s2=normalize(vec3(s.x*cos(.16)-s.z*sin(.16),s.y+.05,s.x*sin(.16)+s.z*cos(.16)));float c2=dot(d,s2);
   sky+=vec3(1.,.5,.25)*(pow(max(c2,0.),900.)*.7+pow(max(c2,0.),60.)*.12);sky=mix(sky,vec3(1.,.62,.36)*1.5,smoothstep(.99988,.99991,c2));
   vec3 C=normalize(vec3(.55,.3,-.78))*10.,rn=normalize(vec3(.32,1.,.22));float Rp=1.85,b=dot(d,C),dsc=b*b-dot(C,C)+Rp*Rp,tp=1e9;vec3 pc=vec3(0.);float pa=0.;
   if(dsc>0.){tp=b-sqrt(dsc);vec3 X=d*tp,n=normalize(X-C);float lat=dot(n,rn),bands=.5+.5*sin(lat*26.+atNoise(vec2(lat*40.,dot(n,rt)*3.))*2.5);
    pc=mix(vec3(.86,.66,.48),vec3(.6,.4,.36),bands)*(.05+.95*max(dot(n,s),0.))+vec3(.55,.4,.85)*pow(1.-max(dot(n,-d),0.),3.)*.3;pa=1.;}
   float dn=dot(d,rn);if(abs(dn)>1e-4){float tr=dot(C,rn)/dn;if(tr>0.){vec3 X=d*tr;float rr=length(X-C)/Rp;
    float ring=smoothstep(1.3,1.36,rr)*(1.-smoothstep(2.25,2.32,rr))*(.55+.45*sin(rr*38.))*(1.-.85*smoothstep(1.8,1.83,rr)*(1.-smoothstep(1.9,1.93,rr)));
    vec3 tc=X-C;float shade=1.-.85*step(length(tc-s*dot(tc,s)),Rp)*step(dot(tc,s),0.);vec3 rc=vec3(.92,.82,.68)*(.35+.65*abs(dot(s,rn)))*shade;
    if(tr<tp){pc=mix(pc,rc,ring*.85);pa=max(pa,ring*.85);}else if(pa<.5){pc=rc;pa=ring*.85;}}}
   sky=mix(sky,pc,pa*(1.-.25*uSkyHaze));}}
 // Cirrus travels faster than the lower deck. Stretch its fibres downwind.
 float cloudA=0.,H=uClouds.y-uCam.y;
 if(uShape.y>0.&&H+5300.>0.){
   vec2 p=(uCam.xz+d.xz*((H+5300.)/max(d.y,.035))+1.85*uClouds.zw)/4600.;
   vec2 q=vec2(dot(p,uWindFrom),dot(p,vec2(-uWindFrom.y,uWindFrom.x)));
   q.y+=.55*atNoise(q*.85)+.09*atNoise(q*3.8);
   float veil=smoothstep(.37,.79,atFbm(q*vec2(.72,5.8)+4.,4))*(.35+.65*atNoise(p));
   sky=mix(sky,uCloudLit+.58*uGlow,veil*uShape.y*.85*smoothstep(.04,.2,d.y));}
 // Three sections through a sheared cloud, composited from top to base.
 // The up-light density sample shades thick cores and backlights the thin rims.
 if(uClouds.x>0.&&d.y>.005){
   float growth=uShape.x,mu=max(dot(d,uKey),0.),deck=smoothstep(.88,.98,uClouds.x);
   if(uVol>.5){
     // VOLUME (4.2). The same sheared cloud, marched through from its base to its top instead of cut in three sections: uVol
     // steps along the view, each lit by three more toward the sun or moon. Its footprint at the base is the field the ground's
     // shadows are cast from (atCloud), so a shadow still lies under its cloud. Front to back; a ray stops once nothing shows through.
     float thick=uCloudB.x*(.055+.48*growth),inv=1./max(d.y,.015),t0=max(H*inv,0.),t1=min((H+thick)*inv,uCloudB.x*45.);
     if(t1>t0){
       int N=int(uVol);float dt=(t1-t0)/float(N),jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
       float T=1.,cut0=mix(.75,.17,uClouds.x),cm=dot(d,uKey),g=.74;vec3 acc=vec3(0.);
       float ph=mix((1.-g*g)/pow(1.+g*g-2.*g*cm,1.5),.9/pow(1.1+.6*cm,1.5),.45)*.16; // light thrown forward through thin cloud, a little back
       for(int i=0;i<40;i++){if(i>=N||T<.03)break;
         float t=t0+(float(i)+jit)*dt;vec3 P=uCam+d*t;float h=clamp((P.y-uClouds.y)/thick,0.,1.);
         vec2 q=(P.xz+uClouds.zw)/uCloudB.x-uWindFrom*h*.12;
         float cut=cut0+h*h*(.19-.09*growth),body=atMass(q,4)-cut;
         if(body<-.13&&deck<.01)continue; // clear air: the fine billows cannot reach it
         vec2 curl=q+.15*vec2(atNoise(q*3.3),atNoise(q*3.3+13.));
         body+=.18*(atFbm(curl*8.4+3.,3)-.5);
         float dens=mix(smoothstep(-.018,.135,body),1.,deck*(1.-h));
         if(dens<.01)continue;
         float od=0.;
         for(int k=1;k<=3;k++){vec3 Q=P+uKey*(float(k)*thick*.2);float hh=(Q.y-uClouds.y)/thick;if(hh>1.||hh<0.)break;
           vec2 qq=(Q.xz+uClouds.zw)/uCloudB.x-uWindFrom*hh*.12;od+=smoothstep(-.03,.2,atMass(qq,3)-cut0-hh*hh*(.19-.09*growth));}
         float sun=exp(-od*1.05),lit=clamp(.16+.72*sun+.22*h-.17*deck,0.,1.);
         vec3 cc=mix(uCloudShade,uCloudLit,lit)+uCloudLit*ph*sun*(1.-smoothstep(0.,.7,dens));
         float a=(1.-exp(-dens*dt*7./thick))*exp(-t/(uCloudB.x*14.))*smoothstep(0.,60.,t);
         acc+=T*a*cc;T*=1.-a;}
       float A=(1.-T)*smoothstep(.012,.17,d.y);
       if(A>.003){vec3 cc=acc/max(1.-T,1e-4);if(uHdr<.5){vec3 peak=max(vec3(0.),cc-.74);cc=cc-peak+peak/(1.+peak*4.);}
         sky=mix(sky,cc,A);cloudA+=A*(1.-cloudA);}
     }
   }else for(int i=2;i>=0;i--){
     float h=float(i)*.5,t=(H+uCloudB.x*h*(.055+.48*growth))/max(d.y,.015);
     if(t<=0.)continue;
     vec2 q=(uCam.xz+d.xz*t+uClouds.zw)/uCloudB.x-uWindFrom*h*.12;
     float mass=atMass(q,5);
     vec2 curl=q+.15*vec2(atNoise(q*3.3),atNoise(q*3.3+13.));
     float billow=atFbm(curl*8.4+3.,3);
     float cut=mix(.75,.17,uClouds.x)+h*h*(.19-.09*growth);
     float body=mass+.18*(billow-.5)-cut;
     float alpha=mix(smoothstep(-.018,.135,body),1.,deck*(1.-h));
     if(alpha<.005)continue;
     float shadow=atMass(q+uKey.xz*(.14+.12*growth),3);
     float occlusion=smoothstep(-.09,.4,shadow-cut+max(0.,body)*.36);
     float rim=pow(mu,12.)*(1.-smoothstep(.0,.18,body));
     float lit=clamp(.70-.61*occlusion+.23*h+.24*(billow-.5)-.17*deck,0.,1.);
     vec3 cc=mix(uCloudShade,uCloudLit,lit)+uCloudLit*rim*.54;
     if(uHdr<.5){vec3 peak=max(vec3(0.),cc-.74);cc=cc-peak+peak/(1.+peak*4.);}
     float a=alpha*exp(-t/(uCloudB.x*14.))*smoothstep(.012,.17,d.y)*smoothstep(0.,60.,t);
     sky=mix(sky,cc,a);cloudA+=a*(1.-cloudA);
   }}
 if(uShelf>0.){
  // the storm's shelf cloud: a dark, layered wedge low on the side the wind comes from, with brighter sky beneath it
  float az=atan(d.x,d.z),side=smoothstep(-.35,.45,dot(hz,normalize(uWindFrom+1e-5)))*uShelf,base=.03+.03*atFbm(vec2(az*4.,uTime*.005*uMotion),3),top=base+.1+.06*atNoise(vec2(az*3.,2.));
  float sh=smoothstep(base-.004,base+.012,d.y)*(1.-smoothstep(top,top+.1,d.y))*side;
  vec3 sc=uCloudShade*(.45+.35*smoothstep(base,top,d.y))*(.85+.25*sin((d.y-base)*140.+atNoise(vec2(az*20.,d.y*30.))*3.));
  sky=mix(sky,sc,sh*.94);sky+=uHor*.16*side*smoothstep(0.,base*.5,d.y)*(1.-smoothstep(base*.5,base,d.y));}
 if(uFlash.x>0.){
  // lightning: the clouds lit from within toward the strike, and the bolt itself for its brightest instant
  vec2 fd=normalize(uFlash.yz+1e-5);float near=pow(max(dot(hz,fd),0.),10.);sky+=vec3(.75,.8,1.)*uFlash.x*(.12+.9*near)*(.25+cloudA)*smoothstep(0.,.08,d.y);
  if(uFlash.w>0.&&d.y<.1){float da=atan(d.x,d.z)-atan(fd.x,fd.y);da=mod(da+3.14159,6.28318)-3.14159;
   float off=(atNoise(vec2(d.y*60.,uFlash.w))-.5)*.03+(atNoise(vec2(d.y*14.,uFlash.w+3.))-.5)*.05,w=max(fwidth(da)*1.3,.0012);sky+=vec3(.9,.92,1.)*exp(-pow((da-off)/w,2.))*uFlash.x*2.2;}}
 if(uMode==3){
  // IMPRESSIONIST: colours posterised into soft bands along brush strokes, a little broken colour, and the paper's grain
  float L=dot(sky,vec3(.3,.59,.11)),st=atNoise(vec2(atan(d.x,d.z)*14.,d.y*10.)),q=floor(L*7.+st*.9)/7.;
  sky=mix(sky,sky*(q+.04)/max(L,.02),.6)+(vec3(atNoise(d.xz*9.),atNoise(d.xz*9.+3.),atNoise(d.xz*9.+7.))-.5)*.07;sky*=.95+.07*atNoise(gl_FragCoord.xy*.55);}
 frag=vec4(min(sky*uExposure,vec3(1.+uHdr*11.)),1.); // in high dynamic range the sun, the moon and lightning keep what they have above white (post.js blooms it)
}`;
  function program() {
    if (AT.prog || AT.failed) return AT.prog;
    try { AT.prog = makeProgram(SKY_V, SKY_F()); } catch (e) { console.error(e); AT.failed = true; if (typeof showToast === 'function') showToast('The studio sky could not be compiled here · using the classic sky'); }
    return AT.prog;
  }
  const windFrom = (deg) => { const r = deg * Math.PI / 180; return [Math.sin(r), -Math.cos(r)]; }; // scene x east, z south
  const cloudBase = (A) => (S.min || 0) + A.cloudAlt + Math.max(0, (S.max - S.min) * ((S.ve || 1) - 1));
  // Uniform locations belong to one WebGL program and its context. Island
  // Travel has its own canvas and wind clock, independent of the Studio square.
  function skyBinder(gl, loc, travel) {
    const U = (p, n) => { const k = n; let l = loc.get(k); if (l === undefined) { l = gl.getUniformLocation(p, n); loc.set(k, l); } return l; };
    const u1 = (p, n, v) => { const l = U(p, n); if (l) gl.uniform1f(l, v); }, u2 = (p, n, v) => { const l = U(p, n); if (l) gl.uniform2fv(l, v); };
    const u3 = (p, n, v) => { const l = U(p, n); if (l) gl.uniform3fv(l, v); }, u4 = (p, n, v) => { const l = U(p, n); if (l) gl.uniform4fv(l, v); };
    const ui = (p, n, v) => { const l = U(p, n); if (l) gl.uniform1i(l, v); };
    return function (p, A, cam, view, tan, time, mo, wind = AT.wind) {
      u3(p, 'uRight', [view[0], view[4], view[8]]); u3(p, 'uUp', [view[1], view[5], view[9]]); u3(p, 'uFwd', [-view[2], -view[6], -view[10]]); u2(p, 'uTan', tan);
      u3(p, 'uCam', cam); u1(p, 'uGround', travel ? 0 : S.min || 0);
      u3(p, 'uSun', A.sunDir); u3(p, 'uMoon', A.moonDir); u3(p, 'uZen', A.zen); u3(p, 'uHor', A.hor); u3(p, 'uGlow', A.glow); u3(p, 'uSunCol', A.sunDisk);
      u2(p, 'uShape', [A.towers, A.cirrus]); u3(p, 'uKey', A.keyDir); u3(p, 'uCloudLit', A.cloudLit); u3(p, 'uCloudShade', A.cloudShade); u3(p, 'uAurA', A.aurA); u3(p, 'uAurB', A.aurB);
      u1(p, 'uMoonK', A.moonVis); u1(p, 'uPhase', A.moonPhase); u1(p, 'uStars', A.stars); u1(p, 'uMilky', A.milky); u1(p, 'uAurora', A.aurora); u1(p, 'uNlc', A.nlc);
      u1(p, 'uMeteors', mo ? A.meteors : 0); u1(p, 'uShelf', A.shelf); u1(p, 'uHorPow', A.horPow); u1(p, 'uSkyHaze', A.skyHaze); u1(p, 'uExposure', A.exposure); u1(p, 'uHdr', (travel ? gl.ozHdr === true /* Island Travel sets this while it draws into its own HDR target (post.js) */ : typeof POST !== 'undefined' && POST.bright()) ? 1 : 0);
      u1(p, 'uTime', time); u1(p, 'uMotion', mo ? 1 : 0); u2(p, 'uWindFrom', windFrom(A.windDir)); ui(p, 'uMode', Math.round(A.mode));
      const F = AT.flash; u4(p, 'uFlash', [A.flash || 0, F.dir[0], F.dir[1], F.bolt ? F.seed : 0]);
      const on = A.caustics ? 1 : A.cover;
      u4(p, 'uClouds', [on > 0.004 ? on : 0, travel ? A.cloudAlt : cloudBase(A), wind[0], wind[1]]);
      u4(p, 'uCloudB', [A.cloudSize, A.cloudOpacity, A.caustics, time]);
      u1(p, 'uVol', AT.volume && !AT.small ? AT.steps : 0); // a thumbnail keeps the three sections: it is drawn once, small
    };
  }
  const skyUniforms = skyBinder(gl, AT.loc, false);
  function travelSky(context) {
    const bind = skyBinder(context, new Map(), true);
    let last, clock = AT.clock;
    const wind = AT.wind.slice();
    return { vertex: SKY_V, fragment: SKY_F(), draw(p, A, eye, yaw, pitch, aspect, time) {
      const mo = motion(), dt = mo && last != null ? clamp(time - last, 0, .25) : 0;
      last = time; clock += dt;
      const w = windFrom(A.windDir);
      wind[0] += w[0] * A.cloudSpeed * dt; wind[1] += w[1] * A.cloudSpeed * dt;
      const c = Math.cos(yaw), s = Math.sin(yaw), h = Math.cos(pitch), v = Math.sin(pitch);
      const view = [c, -s*v, -s*h, 0, 0, h, -v, 0, s, c*v, c*h];
      context.useProgram(p);
      bind(p, A, eye, view, [aspect / 1.45, 1 / 1.45], clock, mo, wind);
      context.drawArrays(context.TRIANGLES, 0, 3);
    } };
  }

  /* ================================================================ the frame: time, wind, lightning, the time-lapse, the fade */
  function tick(time) {
    const now = time, dt = AT.last ? clamp(now - AT.last, 0, 0.25) : 0; AT.last = now; const mo = motion();
    if (mo) AT.clock += dt * (AT.timelapse ? 4 : 1);
    if (AT.timelapse && studioSky()) setHour((S.hour + AT.tlRate * dt) % 24, true);
    const s = sky(), p = s && !s.engine ? paramsOf(s.id) : null;
    if (p && mo) { const w = windFrom(p.windDir), sp = p.cloudSpeed * (AT.timelapse ? 40 : 1) * dt; AT.wind[0] += w[0] * sp; AT.wind[1] += w[1] * sp; } // sampled at x + drift, so the field moves away from where the wind comes
    // Lightning: rare, gentle flashes of two or three pulses; never with reduced motion, nor with flashes or Animate off.
    const F = AT.flash, canFlash = p && p.lightning > 0 && AT.flashes && mo && !reduced.matches;
    if (!canFlash) { F.v = 0; F.pulses = []; F.next = 0; }
    else {
      if (!F.next) F.next = now + 2 + Math.random() * 6;
      if (now >= F.next) { const n = 2 + (Math.random() * 2 | 0); F.pulses = []; for (let i = 0; i < n; i++) F.pulses.push([now + i * (0.07 + Math.random() * 0.12), 0.18 + Math.random() * 0.2]);
        const wf = windFrom(p.windDir), a = Math.atan2(wf[0], wf[1]) + (Math.random() - 0.5) * 1.6; F.dir = [Math.sin(a), Math.cos(a)]; F.seed = 1 + Math.random() * 50;
        F.next = now + (60 / (p.lightning * 6)) * (0.4 + Math.random() * 1.2); }
      let v = 0; for (const [t0, a] of F.pulses) { const x = (now - t0) / 0.06; if (x > -2) v = Math.max(v, a * Math.exp(-x * x * (x < 0 ? 4 : 0.35))); }
      F.v = v; F.bolt = v > 0.22 ? 1 : 0;
    }
    // The atmosphere now, cross-faded from the last sky while a change is under way.
    const NM = p && typeof window.nightMoon === 'function' ? window.nightMoon(p.moon) : null, pm = NM && !NM.off ? Object.assign({}, p, { moon: NM.phase }) : p;
    const A = s && !s.engine ? AM.compute(s.id, pm, S.hour, { flash: F.v, moonOff: !!(NM && NM.off), moonGain: NM ? NM.gain : 1, glow: NM ? NM.glow || 0 : 0 }) : null;
    if (AT.fade) { const k = clamp((performance.now() - AT.fade.t0) / AT.fade.ms, 0, 1), e = k * k * (3 - 2 * k);
      if (AT.fade.hour) setHour(AM.hourToward(AT.fade.hour[0], AT.fade.hour[1], e), true);
      AT.cur = AM.blend(AT.fade.from, A, e); if (k >= 1) { AT.fade = null; syncHourUI(); } }
    else AT.cur = A;
    if (AT.cur) { const sl = AM.shaderLight(AT.cur); AT.cur.shSun = sl.sunTint; AT.cur.shAmb = sl.ambTint; }
  }

  /* ================================================================ the hooks app.js calls */
  window.atmosSunDir = () => (AT.cur ? AT.cur.keyDir : null);
  window.atmosSunPower = () => (AT.cur ? AT.cur.power : null);
  window.atmosFogColor = () => (AT.cur ? AT.cur.fog : null);
  window.atmosFogScale = () => (AT.cur ? AT.cur.fogScale : null);
  const Z3 = [0, 0, 0], Z4 = [0, 0, 0, 0];
  window.atmosUniforms = function (p) {
    const A = AT.cur;
    // An offscreen picture (a library thumbnail) keeps a neutral afternoon light whatever the sky.
    const fb = SHADOW.pass ? null : gl.getParameter(gl.FRAMEBUFFER_BINDING), thumb = fb !== null && fb !== AT.fbo && !(typeof POST !== 'undefined' && POST.isMain(fb)); // the frame's own target (post.js) is the scene, not a thumbnail
    if (!A || thumb) {
      u3x(p, 'uSunTint', Z3); u3x(p, 'uAmbTint', Z3); u3x(p, 'uFogSun', Z3); u4x(p, 'uClouds', Z4); u4x(p, 'uCloudB', Z4); u4x(p, 'uAtGrid', Z4);
      if (A && thumb) { u3x(p, 'uSunDir', [0.38, 0.8, 0.47]); u1x(p, 'uSunPower', 1); }
      return;
    }
    u3x(p, 'uSunTint', A.shSun); u3x(p, 'uAmbTint', A.shAmb); u3x(p, 'uFogSun', A.fogSun);
    const on = A.caustics ? 1 : A.cover; u4x(p, 'uClouds', [on > 0.004 ? on : 0, cloudBase(A), AT.wind[0], AT.wind[1]]); u4x(p, 'uCloudB', [A.cloudSize, A.cloudOpacity, A.caustics, AT.clock]);
    u4x(p, 'uAtGrid', A.grid > 0.01 ? [A.gridCol[0] * A.grid, A.gridCol[1] * A.grid, A.gridCol[2] * A.grid, 12] : Z4);
  };
  // For other programs (no location cache: a location belongs to its program).
  function u1x(p, n, v) { const l = gl.getUniformLocation(p, n); if (l) gl.uniform1f(l, v); }
  function u3x(p, n, v) { const l = gl.getUniformLocation(p, n); if (l) gl.uniform3fv(l, v); }
  function u4x(p, n, v) { const l = gl.getUniformLocation(p, n); if (l) gl.uniform4fv(l, v); }
  window.atmosDrawSky = function (view, fovY, aspect, time) {
    tick(time);
    if (!AT.cur) return false; const p = program(); if (!p) return false;
    gl.useProgram(p); skyUniforms(p, AT.cur, [S.camera.x, S.camera.y, S.camera.z], view, [Math.tan(fovY / 2) * aspect, Math.tan(fovY / 2)], AT.clock, motion());
    gl.drawArrays(gl.TRIANGLES, 0, 3); return true;
  };

  /* ================================================================ choosing a sky */
  function setHour(h, quiet) {
    S.hour = ((h % 24) + 24) % 24; const sl = $('sunSlider');
    if (sl) { const v = Math.round(S.hour * 2) / 2; if (Number(sl.value) !== v) { sl.value = String(v % 24); if (typeof setRangeBackground === 'function') setRangeBackground(sl); } }
    const o = $('sunValue'); if (o) o.textContent = fmtHour(S.hour);
    if (!quiet) syncHourUI(); else if (AT.open && (!AT._hq || performance.now() - AT._hq > 200)) { AT._hq = performance.now(); syncHourUI(); }
  }
  const fmtHour = (h) => { const m = Math.round(h * 60) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const skySelect = () => $('skySelect');
  let quietSelect = false;
  function syncSelect() {
    const sel = skySelect(); if (!sel) return; const s = sky(), want = s.engine || 'studio';
    const opt = sel.querySelector('option[value="studio"]'); if (opt) opt.textContent = 'Studio · ' + (studioSky() ? s.name : AM.byId(AT.lastStudio).name);
    if (sel.value !== want) { quietSelect = true; sel.value = want; sel.dispatchEvent(new Event('change', { bubbles: true })); quietSelect = false; }
  }
  /** Choose a sky. opts: { instant: no cross-fade, keepHour: leave the hour as it is }. */
  function set(id, opts = {}) {
    const s = AM.byId(id); if (!s) return; const was = AT.cur;
    if (s.engine === 'atmosphere' && AT.timelapse) setTimelapse(false);
    AT.preset = id; if (!s.engine) AT.lastStudio = id;
    const fadeOK = !opts.instant && !reduced.matches && was && !s.engine;
    const hourTo = !s.engine && s.hour != null && !opts.keepHour ? s.hour : null;
    if (fadeOK) AT.fade = { from: was, t0: performance.now(), ms: 1400, hour: hourTo != null ? [S.hour, hourTo] : null };
    else { AT.fade = null; if (hourTo != null) setHour(hourTo); }
    if (!s.engine) AT.flash.next = 0;
    syncSelect(); save(); render(); ribbon();
  }
  function setParam(k, v) { const id = AT.preset; if (!AM.isStudio(id)) return; (AT.params[id] = AT.params[id] || {})[k] = v; save(); paramsUI(); thumbLater(id); }
  function resetParams() { const id = AT.preset; delete AT.params[id]; const s = sky(); if (s && s.hour != null) setHour(s.hour); save(); render(); thumbLater(id); }
  function setTimelapse(on) { AT.timelapse = on == null ? !AT.timelapse : !!on; if (AT.timelapse) { if (!studioSky()) set(AT.lastStudio); if (!AT.animate) setAnimate(true); } else syncHourUI(); headUI(); ribbon(); }
  /** Volumetric clouds: the cloud marched through as a volume (the sky shader's uVol), or the three flat sections it was.
   *  On by default with a mouse, off on a touch screen (a tablet's GPU pays for every pixel of sky); kept in this browser. */
  function setVolume(on) { AT.volume = on == null ? !AT.volume : !!on; save(); headUI(); ribbon(); if (typeof showToast === 'function') showToast(AT.volume ? 'Volumetric clouds · marched through as a volume, lit from the sun' : 'Layered clouds · three sections, lighter to draw'); }
  function setAnimate(on) { AT.animate = on == null ? !AT.animate : !!on; if (!AT.animate && AT.timelapse) AT.timelapse = false; save(); headUI(); paramsUI(); ribbon(); }
  const ribbon = () => { if (window.TerrainStudioSync) TerrainStudioSync(); };

  /* ================================================================ kept in this browser */
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, preset: AT.preset, last: AT.lastStudio, params: AT.params, animate: AT.animate, volume: AT.volume, flashes: AT.flashes, hour: S.hour })); } catch (e) { /* not kept */ } }, 300); }
  function restore() {
    let k = null; try { k = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { k = null; }
    if (!k || typeof k !== 'object') { set('cumulus', { instant: true }); return; }
    if (k.params && typeof k.params === 'object') for (const [id, o] of Object.entries(k.params)) if (AM.isStudio(id) && o && typeof o === 'object') AT.params[id] = o;
    if (typeof k.animate === 'boolean' && !(reduced.matches && k.animate)) AT.animate = k.animate;
    if (typeof k.volume === 'boolean') AT.volume = k.volume;
    if (typeof k.flashes === 'boolean') AT.flashes = k.flashes;
    if (AM.isStudio(k.last)) AT.lastStudio = k.last;
    // the default is Broken cumulus; a sky this build no longer has (the old Simple and Simulated engine skies) becomes it
    if (AM.isStudio(k.preset)) { set(k.preset, { instant: true, keepHour: true }); if (Number.isFinite(k.hour)) setHour(k.hour); } else set('cumulus', { instant: true });
  }

  /* ================================================================ the panel */
  const IC = { close: '<path d="M6 6l12 12M18 6L6 18"/>', play: '<path d="M7 4l12 8-12 8z"/>', pause: '<path d="M7 5h3v14H7zM14 5h3v14h-3z"/>', reset: '<path d="M4 12a8 8 0 108-8H7"/><path d="M10 1L7 4l3 3"/>',
    wave: '<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>', sky: '<path d="M6 18a4 4 0 010-8 6 6 0 0111.500-1.500A4.500 4.500 0 0118 18z"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>' };
  const svg = (k, s = 16) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || ''}</svg>`;
  const panel = make('section', 'at-panel'); panel.id = 'atPanel'; panel.hidden = true; panel.setAttribute('aria-label', 'Atmosphere Studio');
  const GROUPS = [['day', 'Day'], ['weather', 'Weather'], ['night', 'Twilight and night'], ['imagined', 'Imagined']];
  panel.innerHTML = `<div class="at-head"><b class="at-title">${svg('sky')}<span>ATMOSPHERE</span></b>
      <button type="button" class="at-tog" id="atAnimate" aria-pressed="false" title="Animate: drifting clouds, moving aurora, twinkling stars, lightning and the time-lapse. Off when your system asks for reduced motion">${svg('wave', 15)}<span>Animate</span></button>
      <button type="button" class="at-tog" id="atVolume" aria-pressed="false" title="Volumetric clouds: the clouds marched through as a volume and lit from the sun, rather than drawn as three flat sections. Heavier to draw: off by default on a touch screen">${svg('wave', 15)}<span>Volume</span></button>
      <button type="button" class="at-tog" id="atTimelapse" aria-pressed="false" title="Time-lapse: the hour runs on (a day in a minute) and the clouds race; the sky and the light on the terrain follow">${svg('play', 15)}<span>Time-lapse</span></button>
      <button type="button" class="at-ic" id="atReset" title="Put this sky's settings and hour back" aria-label="Reset this sky">${svg('reset')}</button>
      <button type="button" class="at-ic" id="atClose" title="Close the Atmosphere Studio" aria-label="Close the Atmosphere Studio">${svg('close')}</button></div>
    <div class="at-body">
      <div class="at-cur" id="atCur" aria-live="polite"></div>
      <div class="at-skies" id="atSkies" role="radiogroup" aria-label="Skies">${GROUPS.map(([g, label]) => `<h4>${label}</h4><div class="at-grid">${AM.SKIES.filter((s) => s.group === g).map((s) =>
        `<button type="button" class="at-card" role="radio" aria-checked="false" data-sky="${s.id}" title="${esc(s.name + ' — ' + s.blurb)}"><span class="at-thumb" data-thumb="${s.id}"></span><span class="at-name">${esc(s.name)}</span></button>`).join('')}</div>`).join('')}</div>
      <div class="at-params" id="atParams"></div>
      <div class="at-engine" id="atEngine"></div>
      <p class="at-note">The skies are illustrative, not weather data. Each one lights the terrain: the sun’s or moon’s direction, colour and strength, the sky’s light in the shade, the haze colour and how far you see. Clouds cast their shadows where they are.</p>
    </div>`;
  const Q = (sel) => panel.querySelector(sel);
  // Every parameter row is made once (the ribbon's compact sliders hold on to the exposure and haze inputs); a sky shows the ones it uses.
  const rows = {};
  (function buildParams() {
    const box = Q('#atParams'), sec = (t) => { const h = make('h4'); h.textContent = t; box.append(h); return h; };
    const hourRow = make('label', 'at-row'); hourRow.innerHTML = `<span>Solar hour</span><input type="range" id="atHour" min="0" max="24" step="0.05" class="range" aria-label="Solar hour" /><output id="atHourValue"></output>`;
    sec('Light'); box.append(hourRow);
    hourRow.querySelector('input').addEventListener('input', (e) => { if (AT.timelapse) setTimelapse(false); AT.fade = null; setHour(Number(e.target.value)); save(); });
    const order = [['Light', ['exposure']], ['Clouds', ['cover', 'towers', 'cirrus', 'cloudAlt', 'cloudSpeed', 'windDir']], ['Haze', ['haze', 'hazeTint']], ['Night sky', ['stars', 'moon', 'nlc', 'meteors']], ['Aurora', ['aurora', 'auroraA', 'auroraB']], ['Storm', ['lightning']]];
    for (const [title, keys] of order) {
      const h = title === 'Light' ? null : sec(title);
      for (const k of keys) {
        const d = AM.PARAMS[k], r = make('label', 'at-row' + (d.color ? ' at-color' : '')), id = 'at' + k[0].toUpperCase() + k.slice(1);
        r.innerHTML = d.color ? `<span>${d.label}</span><input type="color" id="${id}" aria-label="${d.label}" /><output id="${id}Value"></output>`
          : `<span>${d.label}</span><input type="range" class="range" id="${id}" min="${d.min}" max="${d.max}" step="${d.step}" aria-label="${d.label}" /><output id="${id}Value"></output>`;
        if (k === 'moon') { const b = make('button', 'at-mini', 'Tonight'); b.type = 'button'; b.title = 'The moon’s real phase tonight'; b.addEventListener('click', (e) => { e.preventDefault(); setParam('moon', Math.round(AM.moonPhase(new Date()) * 100) / 100); }); r.append(b); }
        const inp = r.querySelector('input');
        inp.addEventListener('input', () => { const v = d.color ? inp.value : Number(inp.value); setParam(k, v); });
        rows[k] = { row: r, head: h, inp, out: r.querySelector('output'), d }; box.append(r);
      }
    }
    const fl = make('label', 'at-row at-chk'); fl.innerHTML = '<input type="checkbox" id="atFlashes" /><span>Show lightning flashes <small>(gentle; never with reduced motion)</small></span>';
    fl.querySelector('input').addEventListener('change', (e) => { AT.flashes = e.target.checked; save(); }); box.append(fl); rows._flashes = { row: fl, head: null };
  })();
  function headUI() {
    const a = Q('#atAnimate'), t = Q('#atTimelapse');
    a.classList.toggle('on', AT.animate); a.setAttribute('aria-pressed', AT.animate);
    { const v = Q('#atVolume'); if (v) { v.classList.toggle('on', AT.volume); v.setAttribute('aria-pressed', AT.volume); } }
    t.classList.toggle('on', AT.timelapse); t.setAttribute('aria-pressed', AT.timelapse); t.innerHTML = svg(AT.timelapse ? 'pause' : 'play', 15) + '<span>Time-lapse</span>';
    t.disabled = sky().engine === 'atmosphere';
  }
  function syncHourUI() { const r = $('atHour'); if (r && doc.activeElement !== r) { r.value = S.hour; if (typeof setRangeBackground === 'function') setRangeBackground(r); } const o = $('atHourValue'); if (o) o.textContent = fmtHour(S.hour); }
  function paramsUI() {
    const s = sky(), id = s.id, on = new Set(AM.controlsOf(id)), p = s.engine ? null : paramsOf(id);
    Q('#atParams').hidden = !!s.engine;
    const heads = new Map();
    for (const [k, R] of Object.entries(rows)) {
      if (k === '_flashes') continue; const vis = on.has(k); R.row.hidden = !vis; if (R.head) heads.set(R.head, (heads.get(R.head) || false) || vis);
      if (!p) continue; const v = p[k];
      if (R.d.color) { if (R.inp.value !== v) R.inp.value = v; R.out.textContent = v === '#ffffff' && k === 'hazeTint' ? 'none' : v; }
      else { if (doc.activeElement !== R.inp) { R.inp.value = v; if (typeof setRangeBackground === 'function') setRangeBackground(R.inp); } R.out.textContent = R.d.fmt(v); }
    }
    for (const [h, vis] of heads) h.hidden = !vis;
    const fl = rows._flashes.row, cb = fl.querySelector('input'); fl.hidden = !on.has('lightning'); cb.checked = AT.flashes && !reduced.matches; cb.disabled = reduced.matches;
    if (rows.lightning) rows.lightning.row.title = reduced.matches ? 'Your system asks for reduced motion: lightning is not shown' : AT.animate ? '' : 'Lightning shows while Animate is on';
    syncHourUI();
  }
  function engineUI() {
    const s = sky(), box = Q('#atEngine'); box.innerHTML = ''; if (!s.engine) { box.hidden = true; return; } box.hidden = false;
    if (s.engine === 'atmosphere') {
      for (const [id, label] of [['weatherSelect', 'Weather'], ['seasonSelect', 'Date']]) { const src = $(id); if (!src) continue;
        const r = make('label', 'at-row'), sel = make('select'); sel.innerHTML = src.innerHTML; sel.value = src.value; sel.setAttribute('aria-label', label);
        sel.addEventListener('change', () => { src.value = sel.value; src.dispatchEvent(new Event('change', { bubbles: true })); });
        const sp = make('span'); sp.textContent = label; r.append(sp, sel); box.append(r); }
    }
    const n = make('p', 'at-note'); n.textContent = s.blurb + (s.engine === 'atmosphere' ? ' The solar hour is in the ribbon’s Light group and under Properties ▸ Sky.' : ''); box.append(n);
  }
  function render() {
    const s = sky();
    for (const b of panel.querySelectorAll('.at-card')) { const on = b.dataset.sky === s.id; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    Q('#atCur').innerHTML = `<b>${esc(s.name)}</b><small>${esc(s.blurb)}</small>`;
    headUI(); paramsUI(); engineUI(); if (window.OzoneStudio && OzoneStudio.editorHead) OzoneStudio.editorHead();
  }
  Q('#atSkies').addEventListener('click', (e) => { const b = e.target.closest('.at-card'); if (b) set(b.dataset.sky); });
  Q('#atSkies').addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return; const cards = [...panel.querySelectorAll('.at-card')], i = cards.indexOf(doc.activeElement); if (i < 0) return;
    e.preventDefault(); const n = cards[clamp(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1), 0, cards.length - 1)]; n.focus(); set(n.dataset.sky);
  });
  Q('#atAnimate').addEventListener('click', () => setAnimate());
  Q('#atVolume')?.addEventListener('click', () => setVolume());
  Q('#atTimelapse').addEventListener('click', () => setTimelapse());
  Q('#atReset').addEventListener('click', resetParams);
  Q('#atClose').addEventListener('click', () => show(false));
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart', 'keydown']) panel.addEventListener(ev, (e) => { if (ev !== 'keydown' || e.key !== 'Escape') e.stopPropagation(); }, ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  // Until the Studio shell takes it (DOMContentLoaded), the panel waits in the page, so the ribbon can find its inputs.
  ($('app') || doc.body).append(panel);
  let OS = null;
  function show(on) {
    AT.open = on == null ? !AT.open : !!on; doc.body.classList.toggle('at-on', AT.open);
    if (OS) OS.showPane('atmos', AT.open); else panel.hidden = !AT.open;
    if (AT.open) { render(); thumbsLater(); } ribbon();
  }

  /* ================================================================ thumbnails: each sky drawn small, with hills lit by its own light */
  const TW = 112, TH = 70;
  function thumbCanvas(id) { let c = AT.thumbs.get(id); if (!c) { c = make('canvas'); c.width = TW; c.height = TH; c.setAttribute('aria-hidden', 'true'); AT.thumbs.set(id, c); } return c; }
  function lookFor(s, A) {
    // toward the sun, or north for the aurora and the night, a little up so the horizon sits low
    const north = A && (A.aurora > 0 || (A.dark > 0.6 && A.moonVis < 0.1) || s.id === 'nlc'), d = north ? [0, 0, -1] : s.group === 'night' && A.moonVis > .1 ? A.moonDir : A ? A.sunDir : [0, 0, -1];
    const yaw = Math.atan2(d[0], -d[2]); let pitch = 0.18; if (s.id === 'eclipse') pitch = 0.62; if (s.group === 'night' && A.moonVis > .1) pitch = clamp(Math.asin(d[1]) * 0.6, 0.15, 0.5);
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], r = [Math.cos(yaw), 0, Math.sin(yaw)], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const v = new Float32Array(16); v[0] = r[0]; v[4] = r[1]; v[8] = r[2]; v[1] = u[0]; v[5] = u[1]; v[9] = u[2]; v[2] = -f[0]; v[6] = -f[1]; v[10] = -f[2]; return { view: v, pitch };
  }
  function groundColour(A, k, base) {
    const sl = AM.shaderLight(A), w = [1.06, 1, 1 - clamp((A.hour - 6) / 6, 0, 1) * 0.3], ndl = Math.max(0.15, A.keyDir[1]) * 0.9, amb = 0.43 * (0.3 + 0.7 * A.power);
    const c = base.map((b, i) => b * (amb * (1 + sl.ambTint[i]) + 0.69 * ndl * A.power * (1 + sl.sunTint[i]) * (A.cover > 0.97 ? 1 - A.cloudOpacity : 1)) * w[i]);
    return c.map((v, i) => Math.min(1, v + (A.fog[i] - v) * k));
  }
  function renderThumb(id) {
    const s = AM.byId(id), cv = thumbCanvas(id), x = cv.getContext('2d');
    if (s.engine) { // the engine skies: a gradient as their swatch
      const g = x.createLinearGradient(0, 0, 0, TH); if (s.engine === 'simple') { g.addColorStop(0, '#36617f'); g.addColorStop(0.6, '#a3bab8'); g.addColorStop(0.62, '#4c5a35'); g.addColorStop(1, '#2d3a22'); }
      else { g.addColorStop(0, '#2f6fb5'); g.addColorStop(0.45, '#9cc4e6'); g.addColorStop(0.6, '#f2d9b8'); g.addColorStop(0.62, '#55643a'); g.addColorStop(1, '#33401f'); }
      x.fillStyle = g; x.fillRect(0, 0, TW, TH); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '600 10px system-ui,sans-serif'; x.fillText(s.engine === 'simple' ? 'CLASSIC' : 'MODEL', 6, 14); return;
    }
    const p = paramsOf(id), A0 = AM.compute(id, p, AT.preset === id ? S.hour : s.hour, { glow: window.nightMoon?.(p.moon)?.glow ?? 0.55 }), A = Object.assign({}, A0, { stars: A0.stars * 0.4 }); const prog = program(); if (!prog) return cssThumb(cv, A);
    if (!AT.fbo) { AT.ftex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, AT.ftex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TW, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      AT.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, AT.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, AT.ftex, 0); }
    const L = lookFor(s, A), fov = 1.25, tan = [Math.tan(fov / 2) * TW / TH, Math.tan(fov / 2)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, AT.fbo); gl.viewport(0, 0, TW, TH); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(prog);
    AT.small = true; try { skyUniforms(prog, A, [0, (S.min || 0) + 30, 0], L.view, tan, 20, false); } finally { AT.small = false; } gl.drawArrays(gl.TRIANGLES, 0, 3);
    const raw = new Uint8Array(TW * TH * 4); gl.readPixels(0, 0, TW, TH, gl.RGBA, gl.UNSIGNED_BYTE, raw); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    const im = x.createImageData(TW, TH); for (let y = 0; y < TH; y++) im.data.set(raw.subarray((TH - 1 - y) * TW * 4, (TH - y) * TW * 4), y * TW * 4); x.putImageData(im, 0, 0);
    hills(x, A, L.pitch);
  }
  function hills(x, A, pitch) {
    // two ridges in front of the horizon: the far one deep in haze, the near one lit by the sky's own light
    const hy = TH / 2 + Math.tan(pitch) / Math.tan(1.25 / 2) * TH / 2, rgb = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`;
    const ridge = (y0, amp, f, ph, col) => { x.beginPath(); x.moveTo(0, TH); for (let i = 0; i <= TW; i += 4) x.lineTo(i, y0 - amp * (0.6 * Math.sin(i * f + ph) + 0.4 * Math.sin(i * f * 2.7 + ph * 3))); x.lineTo(TW, TH); x.closePath(); x.fillStyle = rgb(col); x.fill(); };
    const fogK = clamp(1.15 - A.fogScale * 0.9, 0.25, 0.92), green = [0.27, 0.34, 0.16];
    ridge(hy + 3, 4, 0.06, 1.3, groundColour(A, fogK, [0.22, 0.3, 0.16]));
    ridge(hy + 11, 5, 0.045, 4.1, groundColour(A, clamp(fogK * 0.35, 0.05, 0.6), green));
    if (A.grid > 0.01) { x.strokeStyle = 'rgba(255,60,200,.7)'; x.lineWidth = 1; for (let i = -6; i <= 6; i++) { x.beginPath(); x.moveTo(TW / 2 + i * 4, hy + 12); x.lineTo(TW / 2 + i * 22, TH); x.stroke(); } for (let k = 1; k < 5; k++) { const y = hy + 12 + k * k * 2.2; x.beginPath(); x.moveTo(0, y); x.lineTo(TW, y); x.stroke(); } }
  }
  function cssThumb(cv, A) { const x = cv.getContext('2d'), rgb = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`, g = x.createLinearGradient(0, 0, 0, TH); g.addColorStop(0, rgb(A.zen)); g.addColorStop(0.6, rgb(A.fog)); x.fillStyle = g; x.fillRect(0, 0, TW, TH); hills(x, A, 0.18); }
  function placeThumbs() { for (const sp of panel.querySelectorAll('.at-thumb')) { const c = thumbCanvas(sp.dataset.thumb); if (c.parentNode !== sp) sp.append(c); } }
  let thumbsDone = false, thumbT = 0;
  // All in one go between two frames: each is one small pass and a read back, and a frame between each would make them trickle in.
  function thumbsLater() { placeThumbs(); if (thumbsDone) return; thumbsDone = true; setTimeout(() => { for (const s of AM.SKIES) { try { renderThumb(s.id); } catch (e) { console.error(e); } } }, 60); }
  function thumbLater(id) { clearTimeout(thumbT); thumbT = setTimeout(() => { try { renderThumb(id); ribbonSwatches(); } catch (e) { console.error(e); } }, 450); }

  /* ================================================================ the ribbon (studio.js builds it from this) */
  const swatchCss = (id) => {
    const s = AM.byId(id); if (s.engine) return s.engine === 'simple' ? 'linear-gradient(#36617f,#a3bab8 58%,#4c5a35 60%)' : 'linear-gradient(#2f6fb5,#9cc4e6 45%,#f2d9b8 58%,#55643a 60%)';
    const A = AM.compute(id, paramsOf(id), s.hour, {}), rgb = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`, g = groundColour(A, 0.2, [0.27, 0.34, 0.16]);
    const sun = A.mode === 1 ? 'radial-gradient(circle at 62% 38%,#000 0 14%,#fff 16%,transparent 30%),' : A.sunDisk[0] + A.sunDisk[1] > 0.3 && A.elevation > -1 ? `radial-gradient(circle at 68% ${A.elevation > 20 ? 30 : 50}%,${rgb(A.sunDisk.map((v) => v * 1.2))} 0 11%,transparent 15%),` : A.aurora > 0 ? `radial-gradient(ellipse at 50% 35%,${rgb(A.aurA)} 0 18%,transparent 45%),` : A.moonVis > 0.1 ? 'radial-gradient(circle at 66% 32%,#f4f0e2 0 9%,transparent 12%),' : '';
    return `${sun}linear-gradient(${rgb(A.zen)},${rgb(A.hor)} 60%,${rgb(g)} 62%)`;
  };
  function ribbonSwatches() {
    for (const b of doc.querySelectorAll('.stu-group[data-tab="atmosphere"] .stu-rb[data-at-sky]')) { const sw = b.querySelector('.at-rbsw'); if (sw) sw.style.background = swatchCss(b.dataset.atSky); }
  }
  window.AtmosphereRibbon = function ({ fn, rg, nav }) {
    const A = () => window.AtmosphereStudio, tip = (s) => s.name + ': ' + s.blurb;
    const skyBtn = (id, icon) => { const s = AM.byId(id); return fn(s.name, icon, () => A() && A().set(id), () => !!A() && A().state.preset === id, tip(s)); };
    const grp = (label, g, icon) => ({ label, items: AM.SKIES.filter((s) => s.group === g).map((s) => skyBtn(s.id, icon)) });
    return { id: 'atmosphere', label: 'Atmosphere', sec: 'sky', groups: [nav,
      { label: 'Studio', items: [fn('Studio', 'sky', () => A() && A().toggle(), () => !!A() && A().state.open, 'The Atmosphere Studio: every sky with its thumbnail, and its clouds, haze, stars, moon, aurora, lightning and exposure'),
        fn('Animate', 'natural', () => A() && A().animate(), () => !!A() && A().state.animate, 'Animate the sky: drifting clouds and their shadows, moving aurora, twinkling stars, lightning (off when your system asks for reduced motion)'),
        fn('Time-lapse', 'play', () => A() && A().timelapse(), () => !!A() && A().state.timelapse, 'Run the hour on, a day a minute, with the clouds racing; the light on the terrain follows')] },
      grp('Day', 'day', 'sun'), grp('Weather', 'weather', 'sky'), grp('Twilight and night', 'night', 'haze'), grp('Imagined', 'imagined', 'sky'),
      { label: 'Light', items: [rg(['sun', 'sunSlider', 'sunValue', 'Solar hour']), rg(['sun', 'atExposure', 'atExposureValue', 'Exposure']), rg(['dist', 'atHaze', 'atHazeValue', 'Haze density'])] }] };
  };
  // After the shell has built the ribbon: each sky's button shows its sky as a small swatch in place of the shared glyph.
  function upgradeRibbon() {
    const titles = new Map(AM.SKIES.map((s) => [s.name + ': ' + s.blurb, s.id]));
    for (const b of doc.querySelectorAll('.stu-group[data-tab="atmosphere"] .stu-rb')) { const id = titles.get(b.title); if (!id) continue; b.dataset.atSky = id; const g = b.querySelector('svg'); if (g) { const sw = make('span', 'at-rbsw'); sw.setAttribute('aria-hidden', 'true'); g.replaceWith(sw); } }
    ribbonSwatches();
  }

  /* ================================================================ wiring */
  window.AtmosphereStudio = { travelSky, state: AT, set, show, toggle: () => show(!AT.open), animate: (on) => setAnimate(on), volume: (on) => setVolume(on), timelapse: (on) => setTimelapse(on), setParam, params: () => (studioSky() ? paramsOf(AT.preset) : null),
    current: () => AT.cur, skies: () => AM.SKIES.map((s) => ({ id: s.id, name: s.name, group: s.group })), renderThumbs: () => { thumbsDone = false; thumbsLater(); } };
  doc.addEventListener('DOMContentLoaded', () => {
    OS = window.OzoneStudio && window.OzoneStudio.addPane ? window.OzoneStudio : null;
    if (OS) { panel.classList.add('at-docked'); OS.addPane('atmos', 'Atmosphere', panel, () => ({ title: 'Atmosphere Studio', sub: sky().name, icon: 'sky' })); } else panel.classList.add('at-float');
    $('atOpenButton')?.addEventListener('click', () => show(true));
    upgradeRibbon(); restore(); syncSelect(); render();
    reduced.addEventListener?.('change', () => { if (reduced.matches) { AT.animate = false; AT.timelapse = false; } headUI(); paramsUI(); ribbon(); });
  });
})();
