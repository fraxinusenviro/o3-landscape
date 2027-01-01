/* OZONE — the nature kit: how plants, grass, ground photographs and the sun's shadows are drawn, in one place.
 *
 * The planet (planetview.js) and Island Travel with the City Explorer (islandflight.js) have a WebGL context each, and each
 * had its own way of drawing the same country: the planet's plants were grown, lit and photographed, the island's were
 * four models, then lollipops. What they share now lives here, moved out of planetview.js as it was:
 *
 *   GLSL       the plants near (PLANT_*), their pictures far off (IMP_*), the grass (GRASS_*), the sun's shadow (SHADOW)
 *   makers     plants grown in the background, their bark and leaves, the ground's photographs with height and normals,
 *              the far trees' pictures, the grass's rings and templates, the shadow map's frame
 *   flatWorld  the whole of it as one object for a level world (up is always +y): the island's and the city's. It is told
 *              what stands where by functions of the place (islandtravel.js surface: tree, sapling, cover, turf).
 *
 * The shaders are written for a round world. flat() turns one into its level form: up is a constant, the air is the
 * island's own fog, the clouds' shade is left out, and the light is written for the shared post kit (post.js).
 * Everything here takes the context it draws in; nothing is held between two views. Classic script, before planetview.js
 * and islandflight.js; light(), flat() and the tables are pure (tested in test/naturekit.test.js). */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneNature = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  const TRK = root.OzoneTracks || require('./tiretracks.js'), { CROWN_CUT } = root.VegCore || require('./veg/core.js');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const IMP_C = 7, IMP_K = 64; // the far trees' pictures: a grid of IMP_C × IMP_C, for so many of at most IMP_K kinds as are grown here (3.1)

  /* ---------------------------------------------------------------------------------------------------- the shaders */
  const NOISE = `
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  // Where the cloud shell is thick (0..1) at a point on it, and the shade that gives a point below it.
  const CLOUD = `
uniform vec4 uCloud; // cover (0 none), the shell's radius, how far it has drifted (radians), 1 / the size of a cloud
vec3 cloudQ(vec3 p){float c=cos(uCloud.z),s=sin(uCloud.z);return vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c)*uCloud.w;}
// The noise is bent by slower noise first (so the clouds are not one even field of like blobs), and a slower noise still
// gathers them into fields of cloud with clearer sky between.
float cloudN(vec3 q){q+=(vec3(vnoise(q*.43+2.),vnoise(q*.43+17.),vnoise(q*.43+31.))-.5)*1.1;
  return .5*vnoise(q)+.26*vnoise(q*2.17+11.)+.14*vnoise(q*4.63+5.)+.1*vnoise(q*9.7+23.)+(vnoise(q*.19+41.)-.5)*.32;}
float cloudAt(vec3 p){if(uCloud.x<=0.)return 0.;float m=.78-.5*uCloud.x;return smoothstep(m-.07,m+.07,cloudN(cloudQ(p)));}
float cloudShade(vec3 wp,vec3 sd){if(uCloud.x<=0.)return 1.;float t=(uCloud.y-length(wp))/max(dot(normalize(wp),sd),.18);return t<0.?1.:1.-.7*cloudAt(wp+sd*t);}`;
  // The air between the eye and a plant: what of its colour comes through, and the haze's own light in its place.
  const AIRP = `
uniform vec3 uAirExt,uAirCol;vec3 airMix(vec3 c,float d){vec3 T=exp(-uAirExt*d);return c*T+uAirCol*(1.-T);}`;
  // The sun's shadows near the eye (see SHADOWS): how much of the sun reaches a point (rel: from the eye; n: its normal, to
  // look a texel and a half off the surface, so a surface does not shadow itself), and whether the map covers it (0 at its
  // edges, so the shadows fade out rather than stop). Four comparisons, each filtered by the hardware: soft edges.
  const SHADOW = `
uniform highp sampler2DShadow uShT;uniform mat4 uShM;uniform vec4 uShP; // x how strong (0 off), y one texel of the map (uv), z one texel (m)
vec2 shadowAt(vec3 rel,vec3 n){if(uShP.x<=0.)return vec2(1.,0.);float gz=1.-abs(dot(n,uSunDir));vec4 q=uShM*vec4(rel+n*uShP.z*(1.5+3.5*gz*gz),1.);float e=max(abs(q.x),abs(q.y));if(e>=1.||abs(q.z)>=1.)return vec2(1.,0.);
  vec3 s=q.xyz*.5+.5;float d=uShP.y*.75,v=.25*(textureLod(uShT,vec3(s.xy+vec2(-d,-d),s.z),0.)+textureLod(uShT,vec3(s.xy+vec2(d,-d),s.z),0.)+textureLod(uShT,vec3(s.xy+vec2(-d,d),s.z),0.)+textureLod(uShT,vec3(s.xy+vec2(d,d),s.z),0.));
  float k=uShP.x*(1.-smoothstep(.8,1.,e));return vec2(mix(1.,v,k),k);}`;
  // The ground's photographs (see ground()) on a surface that is mostly level, for a level world: shares w of the ten
  // (GROUND_NAMES) at P, n its normal, base its colour from the map (linear), hue how far that rules (0..1). Each is laid twice, turned and at another
  // scale, so that no repeat is seen; where two meet, the one that stands higher wins, stone by stone. The photographs carry
  // the detail and most of the hue, the map the rest. n comes back with their relief, ao with their hollows.
  const GROUND = `
uniform highp sampler2DArray uGT,uGN;uniform vec3 uGAvg[10];uniform vec4 uGM[10];uniform float uTexOn;
vec4 gLay(highp sampler2DArray t,vec2 u,vec2 a,vec2 b,float l,float m){const mat2 R=mat2(.73,.56,-.56,.73);return mix(textureGrad(t,vec3(u,l),a,b),textureGrad(t,vec3(R*u*.83+vec2(.38,.74),l),R*a*.83,R*b*.83),m);}
// Close by, stony ground and gravel are walked through stone by stone (STONES, which goes before this): set gV (to the eye) and gL
// (to the sun) first; gHole is then how much sun gets down between them.
vec3 gV=vec3(0.),gL=vec3(0.,1.,0.);float gHole=1.;
vec3 groundMat(vec3 P,vec2 dx,vec2 dy,float m,float w[10],vec3 base,float hue,float fp,inout vec3 n,out float ao){
  ao=1.;gHole=1.;if(uTexOn<.5)return base;vec4 C[10];float B[10],top=0.,sum=0.;
  {int sl=w[8]>w[4]?8:4;float k=gV.y>0.?(1.-smoothstep(.004,.014,fp))*smoothstep(.25,.6,w[sl]):0.;if(k>0.){float s=uGM[sl].x;vec3 q=stoneWalk(uGT,float(sl),P.xz*s,dx*s,dy*s,s,gV,gL,.035,k);P.xz=q.xy/s;gHole=q.z;}}
  for(int i=0;i<10;i++){B[i]=0.;if(w[i]<.03)continue;float s=uGM[i].x;C[i]=gLay(uGT,P.xz*s,dx*s,dy*s,float(i),m);B[i]=w[i]+.55*C[i].a*smoothstep(0.,.15,w[i]);top=max(top,B[i]);}
  vec3 c=vec3(0.),av=vec3(0.),g=vec3(0.);float o=0.;
  for(int i=0;i<10;i++){if(B[i]<=0.)continue;float b=max(0.,B[i]-top+.22),s=uGM[i].x;if(b<=0.)continue;sum+=b;c+=b*C[i].rgb;av+=b*uGAvg[i];
    if(fp<.4){vec4 t=gLay(uGN,P.xz*s,dx*s,dy*s,float(i),m);vec2 q=(t.xy*2.-1.)*uGM[i].y;g+=b*vec3(q.x,0.,q.y);o+=b*t.w;}else o+=b;}
  c/=sum;av/=sum;float near=1.-smoothstep(.06,.4,fp);n=normalize(n+g/sum*near*.8);ao=mix(1.,o/sum,near*.8);
  return c*pow(clamp(base/max(av,vec3(.004)),vec3(.12),vec3(7.)),vec3(hue));}`;
  // How much of the sky a surface sees, and which part of it: a level one all of it, a wall half; and the sky is brighter on the
  // sun's side (by k, how much of a sun there is), so walls turned from the sun and toward it differ in the shade as well.
  // The figures are those of the photographed sky in app.js SKY_SH: its east–west term is about a third of its even one.
  const SKYSHARE = `
float skyShare(vec3 n,vec3 L,float k){return max(.55+.45*n.y+.24*k*dot(n.xz,normalize(L.xz+vec2(1e-4,0.)))*(1.-abs(n.y)*.6),.1);}
// …and how much sunlit ground it sees: more in front of a wall that faces the sun than in a building's own shade behind it.
float groundShare(vec3 n,vec3 L){return (.5-.5*n.y)*(1.+.6*dot(n.xz,normalize(L.xz+vec2(1e-4,0.)))*(1.-abs(n.y)));}`;
  // STONES THAT STAND UP (2.3): loose gravel close to the eye. The view ray is walked down through the photograph's height, so near
  // stones hide the hollows behind them and slide against them as the eye moves, and a second walk toward the sun finds what they
  // shade. u the picture's place, a and b its gradients, l its layer, s pictures a metre, V to the eye, L to the sun, d how deep
  // (m), k how much (0 far off, where it is skipped). Returns the place to read, and how much sun gets there.
  const STONES = `
vec3 stoneWalk(highp sampler2DArray t,float l,vec2 u,vec2 a,vec2 b,float s,vec3 V,vec3 L,float d,float k){
  if(k<=0.)return vec3(u,1.);
  vec2 st=-V.xz/max(V.y,.22)*d*k*s/9.;float z=1.,h=textureGrad(t,vec3(u,l),a,b).a,zp=z,hp=h;
  for(int i=0;i<9&&h<z;i++){zp=z;hp=h;z-=1./9.;u+=st;h=textureGrad(t,vec3(u,l),a,b).a;}
  float o=h-z,q=zp-hp;u-=st*clamp(o/max(o+q,1e-3),0.,1.);float lit=1.;
  if(L.y>.02){vec2 ls=L.xz/max(L.y,.2)*d*k*s/5.;float h0=textureGrad(t,vec3(u,l),a,b).a;for(int i=1;i<=4;i++){float up=float(i)/5.;lit=min(lit,1.-smoothstep(.02,.22,textureGrad(t,vec3(u+ls*up,l),a,b).a-h0-up*.8));}}
  return vec3(u,mix(1.,lit,k));}`;
  // The light on a colour (linear): the sky's, the sun's as far as sh lets it by, and what the sunlit ground sends up.
  const LIT = SKYSHARE + `
uniform vec3 uSunCol,uAmbC,uNightA,uFogC;
vec3 lit(vec3 n,float diff,float sh,float ao){return (uAmbC*skyShare(n,uSunDir,clamp(dot(uSunCol,vec3(.3,.5,.2))*1.3,0.,1.))+uSunCol*max(uSunDir.y,0.)*groundShare(n,uSunDir)*vec3(.27,.26,.2)*mix(1.,sh,.4))*ao+uNightA+uSunCol*sh*2.6*diff;}`;
  // Plants near: the engine's own (veg/trees.js, trees.js), drawn as veg/preview.js draws them, under this planet's sun.
  const PLANT_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNorm;layout(location=2) in vec2 aUV;layout(location=3) in float aPart;layout(location=4) in float aAO;
layout(location=5) in vec4 iPos;layout(location=6) in vec3 iRot;layout(location=7) in float iId;
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uWind,uCam,uSunDir;uniform vec2 uFade;uniform float uTime,uDry;
out vec3 vP,vLN,vN,vRel;out vec2 vUV,vTint;out float vPart,vAO,vId,vSh,vSc,vHue;
void main(){float c=cos(iRot.x),s=sin(iRot.x);vec3 lp=vec3(aPos.x*c-aPos.z*s,aPos.y,aPos.x*s+aPos.z*c)*iPos.w,ln=vec3(aNorm.x*c-aNorm.z*s,aNorm.y,aNorm.x*s+aNorm.z*c);
  float ph=uTime*uWind.z*.35+iRot.x*3.+dot(iPos.xyz,vec3(.07));vec3 sp=lp;sp.xz+=vec2(sin(ph),cos(ph*.83))*uWind.x*lp.y*aPos.y*4.;if(aPart>1.5)sp+=ln*sin(uTime*uWind.z+dot(lp,vec3(2.3)))*uWind.y*.12;
  vec3 base=iPos.xyz+uOff;float k=1.-smoothstep(uFade.x,uFade.y,length(base));
  vP=lp;vLN=ln;vN=uB*ln;vRel=base+uB*sp*k;vUV=aUV;vPart=aPart;vAO=aAO;float hq=floor(iRot.y*.5);vHue=hq;vTint=vec2(iRot.y-2.*hq,fract(iRot.z)*uDry*(iRot.z>=1.?-1.:1.));vId=iId;vSc=iPos.w;vSh=cloudShade(uCam+base,uSunDir);gl_Position=uVP*vec4(vRel,1.);}`;
  // EPIPHYTES (4.7): what grows on a trunk, a limb, a dead stem and a boulder. Moss as a sock at the foot of the trunk, higher on the side
  // away from the sun (north is -z as a tree stands) and along the top of a leaning limb; grey-green rosettes and pale crusts where the air
  // is clean, the orange lichen of dusty towns where it is not, and beard lichen under the limbs only in the cleanest. uEpi, uEpi2: where
  // the air is worst (x, z, 1 / how far it reaches, how bad): wildlife.js air(), set by a level world's air(); unset, the air is clean.
  // lp: the place on the plant (m), ln: the way the bark faces, uv: around it, at: where it stands, rock: 1 on stone, dd: how far off.
  const EPIPHYTE = `
uniform vec4 uEpi,uEpi2;uniform vec3 uCam;
vec2 epiRose(vec2 q){vec2 i=floor(q),f=fract(q);float a=h(i),b=h(i+17.3);vec2 e=f-(vec2(.3)+.4*vec2(a,b));float t=atan(e.y,e.x),r=.1+.19*h(i+5.1);return vec2(1.-length(e)/(r*(1.+.2*sin(t*5.+a*40.)+.1*sin(t*11.+b*30.))),b);}
vec3 epiBark(vec3 c,vec3 lp,vec3 ln,vec2 uv,vec2 at,float rock,float dd){
  float near=1.-smoothstep(38.,85.,dd);if(near<=0.)return c;
  float air=clamp(max(uEpi.w*(1.-clamp(length(at-uEpi.xy)*uEpi.z,0.,1.)),uEpi2.w*(1.-clamp(length(at-uEpi2.xy)*uEpi2.z,0.,1.))),0.,1.);
  float north=clamp(.5-.5*ln.z/max(length(ln.xz),.25),0.,1.),top=max(ln.y,0.),foot=1.-smoothstep(.05,1.6,lp.y),fine=n3(lp*9.),wide=n3(lp*vec3(1.9,.8,1.9)+3.);
  float moss=clamp((.04+.38*north*(.3+.7*foot)+.42*foot*foot+.4*top*top)*(1.-.4*air)-.12+.15*rock*north,0.,.95),mm=smoothstep(1.-moss,1.04-moss*.75,wide*.7+fine*.3);
  c=mix(c,mix(vec3(.12,.19,.05),vec3(.32,.39,.12),fine)*(.75+.5*n3(lp*31.)),mm*near*.92);
  float fol=clamp(.55*(1.-air)*(1.-air)*(.7+.3*north)+.2*rock,0.,.9),cru=clamp(.32*(1.-.55*air)+.3*rock,0.,.85),xan=clamp((.08+.45*air)*(1.-.55*north),0.,.7),sharp=near*(1.-mm)*(1.-smoothstep(25.,60.,dd));if(sharp<=0.)return c;
  vec2 q=vec2(uv.x*5.,lp.y*4.),a=epiRose(q),b=epiRose(q*1.9+11.),e=epiRose(q*2.7+23.);
  c=mix(c,vec3(.5,.57,.48)*(.8+.3*fine)*(1.-.3*smoothstep(.55,.9,a.x)),smoothstep(0.,.14,a.x)*step(1.-fol,a.y)*.8*sharp);
  c=mix(c,vec3(.76,.76,.7)*(.85+.25*fine),smoothstep(0.,.2,b.x)*step(1.-cru,b.y)*.6*sharp);
  c=mix(c,mix(vec3(.82,.6,.12),vec3(.86,.42,.07),smoothstep(.3,.9,e.x)),smoothstep(0.,.18,e.x)*step(1.-xan,e.y)*.8*sharp);
  c=mix(c,vec3(.58,.66,.5),clamp(-ln.y-.25,0.,1.)*(1.-rock)*(1.-air)*(1.-air)*(1.-air)*smoothstep(.45,.8,n3(vec3(lp.x*14.,lp.y*1.5,lp.z*14.)))*smoothstep(2.,5.,lp.y)*.55*sharp);
  return c;
}`;
  const PLANT_FS = `#version 300 es
precision highp float;precision highp sampler2DArray;
${AIRP}
in vec3 vP,vLN,vN,vRel;in vec2 vUV,vTint;in float vPart,vAO,vId,vSh,vSc,vHue;uniform sampler2DArray uBarkTex;uniform vec4 uBarkT; // the bark's tint, and its layer among the photographs (under 0: none)
uniform vec3 uLeafA,uLeafB,uBark,uDead,uAvg,uSunDir,uSunCol,uUpDir;uniform sampler2D uAtlas;uniform vec4 uProj,uRecolor,uDbg;uniform vec2 uWx;uniform float uProjScale,uBake;out vec4 o;
${SHADOW}${CROWN_CUT}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h(i.xy+i.z*7.1),b=h(i.xy+vec2(1,0)+i.z*7.1),c=h(i.xy+vec2(0,1)+i.z*7.1),d=h(i.xy+vec2(1,1)+i.z*7.1);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
vec3 alien(vec3 b,float h){if(h<.5)return b;vec3 c=h<1.5?vec3(.62,.11,.13):h<2.5?vec3(.47,.24,.66):h<3.5?vec3(.1,.44,.52):vec3(.8,.58,.14);return mix(b,c*(dot(b,vec3(.3,.59,.11))/dot(c,vec3(.3,.59,.11))),.86);} // the colours of strange country (the hue of planet.js)
vec3 recolor(vec3 b){if(uRecolor.a<=0.)return b;float s=uRecolor.a,tn=1.;if(s>1.5){tn=floor(s)*.01;s=fract(s);}float lt=dot(uRecolor.rgb,vec3(.3,.59,.11))+1e-3;return mix(b,uRecolor.rgb*(dot(b,vec3(.3,.59,.11))/lt),s)*tn;}
${EPIPHYTE}
void main(){vec3 n=normalize(vN),ln=normalize(vLN),V=normalize(-vRel);bool leaf=vPart>1.5;vec3 base;
  if(vPart<.5){if(uBarkT.a>=0.){ // the bark photographed (textures/bark_*.jpg), with its plates and furrows catching the light close to
      vec2 uv=vec2(vUV.x*2.,vUV.y/30.*vSc*.7);vec4 t=texture(uBarkTex,vec3(uv,uBarkT.a));float dd=length(vRel);
      if(dd<40.){float e=.006,hu=texture(uBarkTex,vec3(uv+vec2(e,0.),uBarkT.a)).a,hv=texture(uBarkTex,vec3(uv+vec2(0.,e),uBarkT.a)).a;vec3 T=normalize(cross(n,cross(uUpDir,n)+vec3(1e-4,0.,0.))),Bq=cross(n,T);n=normalize(n-(Bq*(hu-t.a)+T*(hv-t.a))*5.*(1.-smoothstep(20.,40.,dd)));}
      base=t.rgb*uBarkT.rgb*(.78+.3*t.a);}
    else{float s=n3(vec3(vUV.x*14.,vUV.y*.35,0.)),f=h(floor(vec2(vUV.x*28.,vUV.y*1.4)));base=uBark*(.62+.38*s+.18*f);}}
  else if(vPart<1.5)base=uDead*(.8+.3*n3(vP*18.));
  else if(vPart<2.5){vec3 wp=vP*uProjScale,an=abs(ln);vec2 pc=an.y>max(an.x,an.z)?wp.xz:(an.x>an.z?wp.zy:wp.xy);vec4 t=textureLod(uAtlas,uProj.xy+fract(pc)*(uProj.zw-uProj.xy),1.5);if(uBake<.5&&crownGap(vP,normalize(cross(dFdx(vRel),dFdy(vRel))),V,t.a,length(vRel)))discard;base=recolor(mix(uAvg*.7,t.rgb,t.a*.85)*mix(.78,1.12,n3(vP*1.6)));}
  else if(vPart<3.5){vec4 t=texture(uAtlas,vUV);vec2 sz=vUV*vec2(textureSize(uAtlas,0));float lod=max(0.,.5*log2(max(dot(dFdx(sz),dFdx(sz)),dot(dFdy(sz),dFdy(sz)))));
    vec3 fn=normalize(cross(dFdx(vRel),dFdy(vRel)));if(t.a*(1.+lod*.28)*smoothstep(.06,.32,abs(dot(fn,V)))<.5)discard;
    base=t.rgb*mix(.8,1.15,n3(vP*1.7));base=mix(base,base*vec3(1.12,1.04,.74),smoothstep(.55,.9,n3(vP*.38+7.3))*.45);base=mix(base*vec3(.74,.84,.88),base,smoothstep(.15,.7,vAO));
    float age=clamp(fract(vPart)/.45,0.,1.);base=recolor(mix(base,base*vec3(1.02,.9,.52),age*.55)*(1.-.18*age));}
  else if(vPart<4.5)base=uAvg*mix(.75,1.15,n3(vP*9.))*(.55+.6*clamp(vAO,0.,1.));
  else base=mix(uLeafA,uLeafB,clamp(vUV.x,0.,1.))*clamp(vUV.y,.5,1.3);
  if(vPart<1.5&&uBake<.5)base=epiBark(base,vP,ln,vUV,vRel.xz+uCam.xz,step(4.5,uBarkT.a)*step(uBarkT.a,5.5),length(vRel)); // what grows on it (4.7)
  if(vPart>1.5){float r=fract(sin(vId*91.7+3.1)*43758.5);base*=mix(.86,1.14,r);base=mix(base,base*vec3(1.08,1.05,.78),step(.68,fract(r*7.3))*.5);base=alien(base,vHue);} // no two crowns quite the same green
  base=(vTint.y<0.?mix(base,base*vec3(1.75,.6,.38)+vec3(.02,0.,0.),-vTint.y):mix(base,base*vec3(1.4,1.12,.55),vTint.y))*vTint.x; // dry: straw; under 0 (cold country's dwarf shrubs): russet
  bool back=leaf&&dot(n,V)<0.&&vPart>2.5;if(back)n=-n; // a card seen from behind faces the eye with its other side
  if(uBake>.5){o=uBake<1.5?vec4(base,1.):vec4(n*.5+.5,clamp(vAO,0.,1.));return;} // for a far tree's pictures: its colour before any light, then which way each part of it faces and how shut in it is
  base=mix(base,vec3(.9,.92,.95),uWx.y*smoothstep(.15,.7,dot(n,uUpDir))*(leaf?.7:.45));
  float ndl=dot(n,uSunDir),diff=leaf?clamp((ndl+.45)/1.45,0.,1.):max(ndl,0.),day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.);if(back)diff=max(diff,.78*clamp((.45-ndl)/1.45,0.,1.)); /* lit through from its other face, as veg/preview.js */vec3 sun=uSunCol*vSh*shadowAt(vRel,n).x;
  vec3 lin=pow(base,vec3(2.2)),amb=(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012))*(.42+.58*vAO);
  amb+=uSunCol*vSh*max(dot(uUpDir,uSunDir),0.)*(.5-.5*dot(n,uUpDir))*vec3(.22,.24,.16)*(.42+.58*vAO); // light thrown up from the sunlit ground
  vec3 c=lin*(amb+sun*diff*2.6*(leaf?mix(.5,1.,smoothstep(.2,.85,vAO)):mix(.55,1.,vAO)));
  if(leaf){c+=lin*sun*vec3(.85,1.,.42)*(max(-ndl,0.)*.45*(.4+.6*vAO)+pow(max(dot(-V,uSunDir),0.),4.)*.9); // the sun through the leaves
    c+=sun*max(ndl,0.)*pow(max(dot(reflect(-V,n),uSunDir),0.),20.)*.1*vec3(.9,1.,.8);} // and its glint off them
  o=vec4(pow(1.-exp(-airMix(c,length(vRel))*1.15),vec3(1./2.2)),1.);
  if(uDbg.a>0.)o.rgb=mix(o.rgb,uDbg.rgb,uDbg.a);else if(uDbg.a<0.)o.rgb=mix(o.rgb,fract(vId*vec3(13.,57.,131.)),.75);}`;
  // A tree far off: pictures of its kind on one quad, standing on the tree's own foot. Three views of each kind are kept:
  // from the side (turned to the eye), from 45° up, and from overhead (laid over the crown, for looking down from the air
  // or from orbit). Which one a tree shows changes at a slightly different angle for each tree, so a forest does not flip
  // at once. Each view is two pictures: the tree's colour before any light, and which way each part of it faces (with how
  // shut in it is) — so a far tree is lit by this planet's sun, at this hour, under this weather, as a near one is.
  // A tree under uPx.y pixels tall on the screen is not drawn at all: the ground's colour stands for it.
  const IMP_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec2 aQ;layout(location=5) in vec4 iPos;layout(location=6) in vec3 iRot;layout(location=7) in float iId;
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uCam,uSunDir;uniform vec4 uTiles[${IMP_K}];uniform float uSpans[${IMP_K}];uniform vec2 uPx;out vec2 vUV;out float vBright,vId,vSh,vD,vHue;out vec3 vX,vY,vZ;
void main(){vec3 base=iPos.xyz+uOff,up=uB[1];float dist=length(base),h=iPos.w;if(h*uPx.x/max(dist,.01)<uPx.y){gl_Position=vec4(2.,2.,2.,1.);return;}
  int a=int(iRot.z);vec4 T=uTiles[a];float span=uSpans[a];vec3 toEye=-base/dist,rel;float over=dot(up,toEye);vY=up;
  if(over>mix(.8,.92,fract(iId*7.31))){float c=cos(iRot.x),s=sin(iRot.x);vec3 ax=uB[0]*c+uB[2]*s,ay=uB[2]*c-uB[0]*s;rel=base+up*h*.62+(ax*aQ.x+ay*(aQ.y*2.-1.))*span*h;vUV=T.xy+vec2(0.,${2 * IMP_C}.*T.w)+vec2(.5+.5*aQ.x,aQ.y)*T.zw;vX=ax;vZ=-ay;}
  else{vec3 right=normalize(cross(up,toEye)),fw=cross(right,up);float flip=fract(iRot.x*.5)>.5?-1.:1.;vX=right*flip;vZ=fw;
    if(over>mix(.3,.46,iId)){rel=base+up*h*.5+right*aQ.x*span*h+(up-fw)*.7071*(aQ.y*2.-1.)*(.37+.7071*span)*h;vUV=T.xy+vec2(0.,${IMP_C}.*T.w)+vec2(.5+.5*aQ.x*flip,aQ.y)*T.zw;}
    else{rel=base+right*aQ.x*span*h+up*aQ.y*1.04*h;vUV=T.xy+vec2(.5+.5*aQ.x*flip,aQ.y)*T.zw;}}
  float hq=floor(iRot.y*.5);vHue=hq;vBright=iRot.y-2.*hq;vId=iId;vD=dist;vSh=cloudShade(uCam+base,uSunDir);gl_Position=uVP*vec4(rel,1.);}`;
  const IMP_FS = `#version 300 es
precision highp float;
uniform sampler2D uImp,uImpN;${AIRP}
uniform vec3 uSunDir,uSunCol,uUpDir;uniform vec2 uWx;uniform vec4 uDbg;in vec2 vUV;in float vBright,vId,vSh,vD,vHue;in vec3 vX,vY,vZ;out vec4 o;
vec3 alien(vec3 b,float h){if(h<.5)return b;vec3 c=h<1.5?vec3(.62,.11,.13):h<2.5?vec3(.47,.24,.66):h<3.5?vec3(.1,.44,.52):vec3(.8,.58,.14);return mix(b,c*(dot(b,vec3(.3,.59,.11))/dot(c,vec3(.3,.59,.11))),.86);} // the colours of strange country (the hue of planet.js)
void main(){vec4 t=texture(uImp,vUV);if(t.a<.42)discard;vec4 m=texture(uImpN,vUV)/max(t.a,.5);vec3 nm=m.rgb*2.-1.,n=normalize(vX*nm.x+vY*nm.y+vZ*nm.z+vY*1e-3);float ao=clamp(m.a,0.,1.);
  vec3 base=alien(t.rgb/max(t.a,.5),vHue)*vBright;base=mix(base,vec3(.9,.92,.95),uWx.y*smoothstep(.15,.7,dot(n,uUpDir))*.7);
  float day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.),diff=clamp((dot(n,uSunDir)+.45)/1.45,0.,1.);vec3 sun=uSunCol*vSh,lin=pow(base,vec3(2.2));
  vec3 amb=(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012))*(.42+.58*ao);
  amb+=sun*max(dot(uUpDir,uSunDir),0.)*(.5-.5*dot(n,uUpDir))*vec3(.22,.24,.16)*(.42+.58*ao);
  vec3 c=lin*(amb+sun*diff*2.6*mix(.5,1.,smoothstep(.2,.85,ao))+sun*vec3(.85,1.,.42)*max(-dot(n,uSunDir),0.)*.45*(.4+.6*ao));o=vec4(pow(1.-exp(-airMix(c,vD)*1.15),vec3(1./2.2)),1.);
  if(uDbg.a>0.)o.rgb=mix(o.rgb,uDbg.rgb,uDbg.a);else if(uDbg.a<0.)o.rgb=mix(o.rgb,fract(vId*vec3(13.,57.,131.)),.75);}`;
  // Into the sun's shadow map: a plant's leaf cards cut out by their pictures' alpha, as they are drawn.
  const SHP_FS = `#version 300 es
precision highp float;in vec2 vUV;in float vPart;uniform sampler2D uAtlas;void main(){if(vPart>2.5&&vPart<3.5&&texture(uAtlas,vUV).a<.5)discard;}`;
  // Grass: blades made in the vertex shader, a clump of them for each instance, as the explorer's painted grass is
  // (grass.js, whose kinds of grass these are). An instance is a clump's foot on the ground, its kind, how thick the grass
  // is there, the ground's slope and how dry it is; everything else — each blade's root, height, lean, curl, colour, seed
  // heads, the wind — comes from a hash of the instance's number.
  const GRASS_VS = `#version 300 es
precision highp float;precision highp int;
${NOISE}${CLOUD}
layout(location=0) in vec3 aBlade;layout(location=1) in vec4 iPos;layout(location=2) in vec3 iSl; // aBlade: which blade of the clump, how far up it 0..1, which side
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uCam,uSunDir;uniform float uTime,uSeed;uniform vec2 uWx;
uniform vec4 uRing; // fade in from x to y, fade out from z to w (m); y <= 0: no fade in
uniform vec4 uLod;  // blades in the clump, widening, which ring, metres to a pixel at 1 m
uniform vec4 uTP[49];
${TRK.FIELD}out vec3 vRel,vNorm,vCol;out float vAO,vSh;
vec3 alien(vec3 b,float h){if(h<.5)return b;vec3 c=h<1.5?vec3(.62,.11,.13):h<2.5?vec3(.47,.24,.66):h<3.5?vec3(.1,.44,.52):vec3(.8,.58,.14);return mix(b,c*(dot(b,vec3(.3,.59,.11))/dot(c,vec3(.3,.59,.11))),.86);} // the colours of strange country (the hue of planet.js)
uint hsh(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float h1(uint s){return float(hsh(s)&0xffffffu)/16777215.;}
void main(){vRel=vec3(0.);vNorm=vec3(0.,1.,0.);vCol=vec3(0.);vAO=1.;vSh=1.;
  vec3 base=iPos.xyz+uOff,wp=uCam+base;float d=length(base),dens=fract(iPos.w)/.99;int ty=clamp(int(iPos.w),0,6);float hq=floor(iSl.z*.5),dryv=iSl.z-2.*hq;
  uint cs=hsh(uint(gl_InstanceID)*2654435761u^uint(uSeed)*40503u^(uint(uLod.z)+1u)*83492791u);
  float keep=(uRing.y>0.?smoothstep(uRing.x,uRing.y,d):1.)*(1.-smoothstep(uRing.z,uRing.w,d));
  vec4 P0=uTP[ty*7],P1=uTP[ty*7+1],P2=uTP[ty*7+2];float nact=max(1.,floor(uLod.x*P0.w+.5)),hfade=1.-smoothstep(P2.w*.7,P2.w,d);
  if(h1(cs+2u)>=keep||aBlade.x>=nact||hfade<=.01){gl_Position=vec4(2.,2.,2.,1.);return;}
  uint bs=hsh(cs^(uint(aBlade.x)+7u)*2654435761u);
  float b0=h1(bs),b1=h1(bs+1u),b2=h1(bs+2u),b3=h1(bs+3u),b4=h1(bs+4u),b5=h1(bs+5u),b6=h1(bs+6u),b7=h1(bs+7u);
  float ra=b0*6.2832,rr=sqrt(b1)*uLod.y*.17;vec2 root=vec2(cos(ra),sin(ra))*rr;vec3 rw=wp+uB[0]*root.x+uB[2]*root.y;
  float patchN=vnoise(rw*.09),fine=vnoise(rw*.7),t=aBlade.y,snow=ty>4?0.:uWx.y;bool sub=ty>4;
  bool head=b3>1.-P2.z&&uLod.z<1.5,flw=!sub&&!head&&uLod.z<1.5&&h1(bs+9u)<.01,dry=b4>1.-min(.95,P2.y*(1.+2.5*dryv));
  float H=mix(P0.x,P0.y,b2*.65+.35*patchN)*mix(.8,1.1,fine)*(.6+.4*min(1.,dens))*hfade*(head?1.12:1.)*(1.-.3*snow);if(ty==6)H=max(P0.x,P0.y*dryv)*mix(.6,1.,b2)*hfade;if(flw)H*=.5; // a flower: a short stem in the grass, its head smallif(sub)dryv=0.;
  float trk=trod(base+uB[0]*root.x+uB[2]*root.y);H*=1.-.8*trk; // where a vehicle has been the grass lies down (tiretracks.js)
  float lean=mix(P1.x,P1.y,b5)+.5*snow+trk,curl=mix(P1.z,P1.w,b6);if(head||flw){lean*=.35;curl*=.25;}
  float az=b7*6.2832;vec2 dir=vec2(cos(az),sin(az)),side=vec2(-dir.y,dir.x);
  vec2 hv=vec2(0.);float th=lean;for(int s=0;s<6;s++){float m=(float(s)+.5)/6.*t;th=lean+curl*m*m;hv+=vec2(sin(th),cos(th))*t/6.;}hv*=H;
  // wind: gusts, waves running across the field, each blade's own flutter; stiffer kinds move less
  vec2 wd=vec2(.8,.6);float ph=dot(rw,vec3(.31,.17,.23)),gust=.62+.38*sin(uTime*.31+ph*.06),wave=.5+.5*sin(ph*1.2-uTime*1.7+fine*1.3),fl=sin(uTime*3.1+b0*40.)*.25;
  vec2 wv=wd*(gust*(.35+.65*wave)+fl)*t*t*H*.3/P2.x;
  float w0=P0.z,w=head?(t<.74?w0*.35:t<.99?w0*1.9:0.):flw?(t<.74?w0*.4:t<.99?w0*3.2:0.):(t<.99?w0*(1.-.8*pow(t,1.5)):0.);w=w>0.?max(w*uLod.y,d*uLod.w*.6*(1.-.6*t)):0.;
  vec3 tang=normalize(vec3(dir.x*sin(th),cos(th),dir.y*sin(th)));
  vec3 sideV=vec3(side.x,0.,side.y);
  float roll=(b3-.5)*1.64*t;
  sideV=cos(roll)*sideV+sin(roll)*cross(tang,sideV);vec2 ho=dir*hv.x+wv,fo=root+ho;
  vec3 p=vec3(fo.x,dot(iSl.xy,root)-.02+hv.y-.5*dot(wv,wv)/max(hv.y,.02),fo.y)+sideV*w*aBlade.z;
  vNorm=uB*normalize(cross(sideV,tang)+.28*sideV*aBlade.z);
  vec3 cb=uTP[ty*7+3].rgb,ct=uTP[ty*7+4].rgb,cd=uTP[ty*7+5].rgb,chd=uTP[ty*7+6].rgb;
  vec3 col=mix(cb,ct,pow(t,.8))*(.76+.48*b6)*mix(.88,1.12,patchN)*mix(1.,1.18,smoothstep(.6,1.,t));col=mix(col,col*vec3(1.25,1.1,.62),smoothstep(.45,.85,vnoise(rw*.021+7.7))*.55); // lighter tips; patches gone goldencol=mix(col,col*vec3(1.12,1.04,.78),smoothstep(.55,.95,vnoise(rw*.05+3.1))*.5);
  if(dry)col=mix(col,cd*(.85+.3*b5),.35+.6*t);if(dryv>0.&&ty!=0)col=mix(col,cd*(.8+.3*b5),min(1.,dryv)*(.3+.6*t));col=alien(col,hq);
  if(head&&t>.7)col=chd*(.8+.4*b5);if(flw&&t>.85)col=b5<.4?vec3(.95,.92,.82):b5<.7?vec3(.95,.78,.22):b5<.88?vec3(.62,.46,.85):vec3(.9,.36,.3); // a few flowerscol=mix(col,vec3(.9,.92,.95),snow*smoothstep(.25,.9,t)*.75);
  col=mix(col,col*vec3(.86,.78,.6),trk);vCol=col;vAO=uLod.z>.5?mix(.55,.95,smoothstep(0.,.9,t)):mix(mix(.42,.55,1.-min(1.,dens)),1.,smoothstep(0.,.9,t));
  vRel=base+uB*p;vSh=cloudShade(wp,uSunDir);gl_Position=uVP*vec4(vRel,1.);}`;
  const GRASS_FS = `#version 300 es
precision highp float;
${AIRP}
in vec3 vRel,vNorm,vCol;in float vAO,vSh;uniform vec3 uSunDir,uSunCol,uUpDir;out vec4 o;
${SHADOW}
void main(){vec3 V=normalize(-vRel),n=normalize(vNorm);if(dot(n,V)<0.)n=-n;n=normalize(n+uUpDir*.8);
  float diff=clamp((dot(n,uSunDir)+.45)/1.45,0.,1.),day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.);vec3 sun=uSunCol*vSh*shadowAt(vRel,uUpDir).x,lin=pow(vCol,vec3(2.2))*vAO;
  vec3 c=lin*(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012)+sun*diff*2.6+uSunCol*vSh*max(dot(uUpDir,uSunDir),0.)*vec3(.11,.12,.08)); // and the light off the sunlit grass round about
  c+=lin*sun*vec3(1.05,1.,.5)*(pow(max(dot(-V,uSunDir),0.),3.)*1.2+(dot(vNorm,V)*dot(vNorm,uSunDir)<0.?abs(dot(normalize(vNorm),uSunDir)):0.)*.3); // light through the blades (the sun on the far side of the blade)
  c+=sun*pow(max(dot(reflect(-V,n),uSunDir),0.),16.)*.06*vAO; // and its sheen off them
  o=vec4(pow(1.-exp(-airMix(c,length(vRel))*1.15),vec3(1./2.2)),1.);}`;

  /** A program and where its uniforms are: { p, u }. The sky's light and the light left at night are uniforms (uAmbC, uNightA). */
  function program(gl, vs, fs) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    if (fs.indexOf('vec3(.004,.006,.012)') >= 0) fs = fs.replace(/vec3\(\.004,\.006,\.012\)/g, 'uNightA').replace('precision highp float;', 'precision highp float;uniform vec3 uNightA;'); // the light that is left at night, with the Night light added (set each frame)
    if (fs.indexOf('vec3(.16,.22,.32)') >= 0) fs = fs.replace(/vec3\(\.16,\.22,\.32\)/g, 'uAmbC').replace('precision highp float;', 'precision highp float;uniform vec3 uAmbC;'); // the sky's light, coloured by the atmosphere (set each frame)
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }

  /* ------------------------------------------------------------------------------------------------- the photographs */
  /* The materials, in the order of the texture arrays: [1 / size of one repeat (m), normal strength, roughness, how bright
   * against its photograph, how much of its colour is kept]. Every size divides 409.6 m (see upload). Grass and gravel
   * small-grained, bedrock broad. The brightness brings each photograph to a plausible albedo (linear: grass about 0.18,
   * soil 0.06, weathered bedrock 0.13, gravel 0.13, sand 0.28, lichen 0.18: the gravel was shot pale, the lichen is reindeer
   * moss, white in the sun, and a whole hillside of either read as snow); the saturation keeps soil and lichen from going
   * orange or mint once brightened. */
  const MATS = [[1 / 1.6, 1.0, 0.85, 0.8, 0.9], [1 / 2.56, 1.2, 0.9, 0.62, 0.85], [1 / 2.048, 1.5, 0.8, 0.95, 0.85], [1 / 2.048, 1.2, 0.85, 0.85, 0.85], [1 / 3.2, 2.2, 0.7, 1.0, 0.8], [1 / 3.2, 0.8, 0.9, 0.95, 0.85], [1 / 2.56, 1.0, 0.9, 0.45, 0.6],
    [1 / 2.56, 1.4, 0.75, 2.2, 0.55], [1 / 1.6, 1.0, 0.65, 0.6, 0.9], [1 / 5.12, 2.8, 0.6, 0.85, 0.85]];
  /** One material's photograph made ready: { albedo (sRGB bytes, height in alpha), normal (normal xy, roughness, occlusion;
   *  linear bytes), avg (its mean colour, linear) }. All filters wrap round, as the texture does. */
  function prepMaterial(px, TS, mat) {
    const N = TS * TS, lum = new Float32Array(N), lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, enc = (v) => { v = Math.max(0, Math.min(1, v)); return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255); };
    const LUT = new Float32Array(256); for (let k = 0; k < 256; k++) LUT[k] = lin(k); for (let k = 0; k < N; k++) lum[k] = LUT[px[k * 4]] * 0.2126 + LUT[px[k * 4 + 1]] * 0.7152 + LUT[px[k * 4 + 2]] * 0.0722;
    // A box blur of radius r over a wrapped image (rows, then columns), by running sums.
    const blur = (src, r) => { const t = new Float32Array(N), o = new Float32Array(N), w = 2 * r + 1;
      for (let y = 0; y < TS; y++) { let a = 0; for (let x = -r; x <= r; x++) a += src[y * TS + ((x + TS) % TS)]; for (let x = 0; x < TS; x++) { t[y * TS + x] = a / w; a += src[y * TS + (x + r + 1) % TS] - src[y * TS + (x - r + TS) % TS]; } }
      for (let x = 0; x < TS; x++) { let a = 0; for (let y = -r; y <= r; y++) a += t[((y + TS) % TS) * TS + x]; for (let y = 0; y < TS; y++) { o[y * TS + x] = a / w; a += t[((y + r + 1) % TS) * TS + x] - t[((y - r + TS) % TS) * TS + x]; } }
      return o; };
    let mean = 0; for (let k = 0; k < N; k++) mean += lum[k]; mean /= N;
    const broad = blur(blur(lum, 24), 24), fine = blur(lum, 1), hp = new Float32Array(N); let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < N; k++) { const h = Math.log((fine[k] + 0.01) / (broad[k] + 0.01)); hp[k] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
    const albedo = new Uint8Array(N * 4), normal = new Uint8Array(N * 4), avg = [0, 0, 0], st = mat[1] * 6, hollow = blur(hp, 4);
    for (let k = 0; k < N; k++) { const f = Math.pow((mean + 0.01) / (broad[k] + 0.01), 0.6) * mat[3], h = (hp[k] - lo) / (hi - lo || 1);
      const sat = mat[4] == null ? 1 : mat[4], Y = (LUT[px[k * 4]] * 0.2126 + LUT[px[k * 4 + 1]] * 0.7152 + LUT[px[k * 4 + 2]] * 0.0722);
      for (let q = 0; q < 3; q++) { const v = (Y + (LUT[px[k * 4 + q]] - Y) * sat) * f; avg[q] += v; albedo[k * 4 + q] = enc(v); } albedo[k * 4 + 3] = Math.round(h * 255);
      const x = k % TS, y = (k / TS) | 0, H = (dx, dy) => hp[((y + dy + TS) % TS) * TS + (x + dx + TS) % TS];
      const gx = (H(1, -1) + 2 * H(1, 0) + H(1, 1) - H(-1, -1) - 2 * H(-1, 0) - H(-1, 1)) / 8, gy = (H(-1, 1) + 2 * H(0, 1) + H(1, 1) - H(-1, -1) - 2 * H(0, -1) - H(1, -1)) / 8;
      let nx = -gx * st, ny = -gy * st; const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l; const cav = Math.max(0, hollow[k] - hp[k]);
      normal[k * 4] = Math.round((nx * 0.5 + 0.5) * 255); normal[k * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255); normal[k * 4 + 2] = Math.round(Math.min(1, mat[2] + cav * 0.3 - (h - 0.5) * 0.08) * 255); normal[k * 4 + 3] = Math.round(Math.max(0, 1 - cav * 1.5) * 255); }
    return { albedo, normal, avg: avg.map((v) => Math.max(0.004, v / N)) };
  }
  /** The materials whose relief was scanned with them (textures/ground_*_n.jpg: the normal's x and y, and the height): it goes in
   *  the place of the one prepMaterial works out from the picture's brightness. px: that picture's pixels. */
  // Each one's number is how strongly it leans in all, the same in every view (a view that also multiplies by its material's
  // strength takes it over that). Lichen has none: its picture was made, not photographed, and its light and dark are its height.
  const SCANS = { gravel: 1.5, grass: 1.5, heath: 1.8, litter: 1.4, needles: 1.8, rock: 2.6, sand: 1.4, mud: 1.7, rockface: 2.6, cobble: 1.3, moss: 1.4, burnt: 2.2 };
  function applyScan(R, px, k) {
    for (let o = 0; o < px.length; o += 4) { const h = px[o + 2] / 255, nx = (px[o] / 127.5 - 1) * k, ny = -(px[o + 1] / 127.5 - 1) * k, l = Math.hypot(nx, ny, 1); // green is up the picture; the ground's v runs down it
      R.normal[o] = Math.round((nx / l * 0.5 + 0.5) * 255); R.normal[o + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); R.normal[o + 3] = Math.round((0.35 + 0.65 * sstep(0, 0.55, h)) * 255); R.albedo[o + 3] = px[o + 2]; }
    return R;
  }
  // The photographs, in MATS' order: the seven of planet.js GROUNDS (less snow), then soil, gravel and bedrock.
  const GROUND_NAMES = ['grass', 'heath', 'litter', 'needles', 'rock', 'sand', 'lichen', 'mud', 'gravel', 'rockface'];
  /** A texture seen at a slant keeps its detail (where the machine can). */
  function sharp(gl, target) { const an = gl.getExtension('EXT_texture_filter_anisotropic'); gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (an) gl.texParameterf(target, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
  /** The ground's materials, one layer each of two texture arrays: GROUND_NAMES' photographs, made ready by prepMaterial (its
   *  broad shading taken out — light baked in from one side would light every slope alike —, its height taken from its
   *  brightness, and from that its normals; roughness from the material and its height). { color, normal, avg (each one's
   *  mean, linear), gm (MATS as the shader reads them), on (1 once every picture has come) }; then() at that moment. */
  function ground(gl, then) {
    const TS = 512, T = gl.TEXTURE_2D_ARRAY, M = { color: gl.createTexture(), normal: gl.createTexture(), avg: new Float32Array(GROUND_NAMES.length * 3).fill(0.2), gm: new Float32Array(MATS.map((m) => m.slice(0, 4)).flat()), on: 0 };
    for (const [t, fmt] of [[M.color, gl.SRGB8_ALPHA8], [M.normal, gl.RGBA8]]) { gl.bindTexture(T, t); gl.texStorage3D(T, 10, fmt, TS, TS, GROUND_NAMES.length); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT); sharp(gl, T); }
    if (typeof Image === 'undefined') return M;
    const scan = (nm) => (SCANS[nm] ? new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = TS; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, TS, TS); res(g.getImageData(0, 0, TS, TS).data); }; im.onerror = () => res(null); im.src = 'textures/ground_' + nm + '_n.jpg'; }) : Promise.resolve(null));
    Promise.all(GROUND_NAMES.map((nm, i) => scan(nm).then((sc) => new Promise((res, rej) => { const im = new Image(); im.onload = () => { try { if (gl.isContextLost()) return; const c = document.createElement('canvas'); c.width = c.height = TS; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, TS, TS); const px = g.getImageData(0, 0, TS, TS).data;
      const R = prepMaterial(px, TS, MATS[i]); if (sc) applyScan(R, sc, SCANS[nm] / MATS[i][1]); for (let q = 0; q < 3; q++) M.avg[i * 3 + q] = R.avg[q];
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.bindTexture(T, M.color); gl.texSubImage3D(T, 0, 0, 0, i, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, R.albedo);
      gl.bindTexture(T, M.normal); gl.texSubImage3D(T, 0, 0, 0, i, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, R.normal); res(); } catch (e) { rej(e); } }; im.onerror = () => rej(new Error('no picture of ' + nm)); im.src = 'textures/ground_' + nm + '.jpg'; }))))
      .then(() => { if (gl.isContextLost()) return; for (const t of [M.color, M.normal]) { gl.bindTexture(T, t); gl.generateMipmap(T); sharp(gl, T); } M.on = 1; if (then) then(); }).catch((e) => console.warn('[ground] drawn without its photographs: ' + (e.message || e)));
    return M;
  }
  /** The barks' photographs (see barkUse), read into this context: { tex, on, has }; then() once they are there. */
  function barks(gl, then) {
    // The barks' photographs, as the explorer has them: colour, and height in the fourth channel. The two birches are painted (app.js).
    // After those seven, the baked tiles (VegAtlas.BARK_TILES, textures/bark/): a tile that cannot be read is a copy of its stand-in layer.
    const TS = 512, L = ['bark_spruce', 'bark_maple', 'bark_dead', 0, 'bark_smooth', 'ground_rock', 1], VAB = typeof VegAtlas !== 'undefined' && VegAtlas.BARK_TILES ? VegAtlas : null, LN = L.length + (VAB ? VAB.BARK_TILES.length : 0), px = new Uint8Array(TS * TS * 4 * LN), cvs = document.createElement('canvas'); cvs.width = cvs.height = TS; const cx = cvs.getContext('2d', { willReadFrequently: true });
    const img = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }), pix = (im) => { cx.drawImage(im, 0, 0, TS, TS); return cx.getImageData(0, 0, TS, TS).data; };
    const B = { tex: gl.createTexture(), on: false, has: [] }; gl.bindTexture(gl.TEXTURE_2D_ARRAY, B.tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, TS, TS, LN);
    Promise.all(L.map((nm, l) => { const o = l * TS * TS * 4; if (typeof nm === 'number') { try { const f = nm ? paintYBirch : paintBirch; f(px.subarray(o, o + TS * TS * 4), TS); return true; } catch (e) { return false; } }
      return Promise.all([img('textures/' + nm + '.jpg'), img('textures/' + nm + '_h.jpg')]).then(([a, hh]) => { if (!a) return false; px.set(pix(a), o); if (hh) { const q = pix(hh); for (let k = 0; k < TS * TS; k++) px[o + k * 4 + 3] = q[k * 4]; } else for (let k = 0; k < TS * TS; k++) px[o + k * 4 + 3] = (px[o + k * 4] + px[o + k * 4 + 1] + px[o + k * 4 + 2]) / 3; return true; }); }))
      .then((ok) => (VAB ? VAB.loadBarkTiles((src) => img(src).then((im) => im || Promise.reject(new Error(src)))).catch(() => null) : Promise.resolve(null)).then((tiles) => {
        // a tile stands on its own picture, or on its stand-in layer's when that one was read
        if (VAB) { const own = VAB.fillBarkTiles(px, TS, cx, tiles); VAB.BARK_TILES.forEach((t, i) => { ok[t.layer] = own[i] || !!ok[t.fallback]; }); } return ok; }))
      .then((ok) => { if (gl.isContextLost()) return; B.has = ok; gl.bindTexture(gl.TEXTURE_2D_ARRAY, B.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, TS, TS, LN, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT); sharp(gl, gl.TEXTURE_2D_ARRAY); B.on = ok.some(Boolean); if (then) then(); })
      .catch((e) => console.warn('[plants] bark is drawn without its photographs: ' + (e.message || e)));
    return B;
  }
  /** The foliage atlas (veg/atlas.js, painted by the engine as it starts, repainted when its leaf scans arrive) in a context;
   *  hold keeps it: { atlas (the texture), atlasPx (whose pixels) }. True once there is one. */
  function syncAtlas(gl, hold) {
    let A = null; try { A = treeAtlas; } catch (e) { /* the engine is not up */ } if (!A || !A.pixels) return false; if (hold.atlasPx === A.pixels) return true;
    if (!hold.atlas) hold.atlas = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hold.atlas); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, A.width, A.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, A.pixels); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    sharp(gl, gl.TEXTURE_2D); hold.atlasPx = A.pixels; return true;
  }

  /* ------------------------------------------------------------------------------------------------------ the plants
   * A kind of plant is a row [weight, species, stage, form, size ×]; a species and its stage are the engine's (veg/trees.js). */
  let STUDIO_V = null; // the Studio's own variants of each species and stage (app.js VEG_FOREST): their seeds and forms
  function studioVars() { if (STUDIO_V) return STUDIO_V; STUDIO_V = {}; try { if (typeof VEG_FOREST !== 'undefined') for (const k in VEG_FOREST) { const F = VEG_FOREST[k]; if (!F || !F.v) continue; for (const q of F.v) { const sp = q[2] || F.veg, st = q[3] || 'mature'; if (st === 'sapling' || q[1] === 'young') continue; (STUDIO_V[sp + ':' + st] = STUDIO_V[sp + ':' + st] || []).push([q[0], q[1] || '']); } } } catch (err) { /* no Studio forest: seeds of our own */ } return STUDIO_V; }
  function variantDesc(e, v) {
    const st = e[2] || 'mature', list = studioVars()[e[1] + ':' + st] || [], own = 7 + v * 7919 + [...e[1]].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 0) % 10007;
    if (e[3]) return { seed: list[v] ? list[v][0] : own, form: e[3] };
    const order = [], forms = new Set(); for (const q of list) if (!forms.has(q[1])) { forms.add(q[1]); order.push(q); } for (const q of list) if (!order.includes(q)) order.push(q);
    return order[v] ? { seed: order[v][0], form: order[v][1] } : { seed: own, form: '' };
  }
  /** What the engine is asked for to grow variant v of a kind. */
  function plantDesc(e, v) { const d = variantDesc(e, v), desc = { species: e[1], stage: e[2] || 'mature', seed: d.seed }; if (d.form) desc.form = d.form; return desc; }
  /** Grow one plant, off the page where a worker can be had (veg/worker.js), else here with VT: then done(plant, error). */
  const VW = { w: null, none: false, cb: new Map(), id: 0 };
  function grow(VT, desc, done) {
    const local = () => { let T = null, err; try { T = VT.generateTree(desc.species, { seed: desc.seed, stage: desc.stage, form: desc.form, detail: desc.detail }); } catch (x) { err = x.message || x; } done(T, err); };
    if (!VW.w && !VW.none) { try { VW.w = new Worker('veg/worker.js'); VW.w.onmessage = (m) => { const f = VW.cb.get(m.data.id); VW.cb.delete(m.data.id); if (f) f(m.data.error ? null : m.data.plant, m.data.error); };
      VW.w.onerror = (ev) => { console.warn('[plants] the plant worker failed; plants are grown on the page: ' + (ev.message || ev)); VW.none = true; try { VW.w.terminate(); } catch (x) { /* gone */ } VW.w = null; const l = [...VW.cb.values()]; VW.cb.clear(); for (const f of l) f(null, 'worker'); }; } catch (x) { VW.none = true; } }
    if (!VW.w) { local(); return; }
    const id = ++VW.id; VW.cb.set(id, (T, err) => { if (!T && err === 'worker') local(); else done(T, err); }); VW.w.postMessage({ id, desc });
  }
  const plantMesh = (gl, arr) => { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24], [1, 32], [1, 36]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); }); gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1); gl.enableVertexAttribArray(6); gl.vertexAttribDivisor(6, 1); gl.enableVertexAttribArray(7); gl.vertexAttribDivisor(7, 1); gl.bindVertexArray(null); return { vao, b, n: arr.length / 10 }; };
  /** A plant's bark: its photograph where there is one for it and the photographs have come, else the drawn bark. */
  function barkUse(gl, u, M, B) { const on = B.on && M.barkLayer != null && M.barkLayer >= 0 && B.has[M.barkLayer], t = M.barkTint || [1, 1, 1]; gl.uniform4f(u.uBarkT, t[0], t[1], t[2], on ? M.barkLayer : -1); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, B.tex); gl.uniform1i(u.uBarkTex, 3); gl.activeTexture(gl.TEXTURE1); }
  /** A grown plant (the engine's levels of detail) as meshes, its size across (of a height of 1) and its material. */
  function plantProto(gl, T, VT, species) {
    const m = VT.treeMaterial(species), avg = (treeAtlas.avg || {})[m.atlas], a = T.lods[T.lods.length - 1]; let r = 0; for (let q = 0; q < a.length; q += 10) r = Math.max(r, Math.hypot(a[q], a[q + 2]));
    return { lods: T.lods.map((l) => plantMesh(gl, l)), span: clamp(r * 1.03, 0.12, 1.3), mat: { leafA: m.leafA, leafB: m.leafB, bark: m.bark, barkLayer: m.barkLayer, barkTint: m.barkTint, dead: m.dead, avg: avg || [0, 1, 2].map((q) => (m.leafA[q] + m.leafB[q]) / 2), proj: m.proj, projScale: m.projScale, recolor: m.recolor, wind: m.wind } };
  }
  /* What grows between the trees: models of trees.js and veg/ferns.js. [the atlas's region, its green, its wind] */
  const COVER_MAT = { fern: ['fern', [0.23, 0.39, 0.12], [0.025, 0.018, 2.6]], grass: ['fern', [0.40, 0.43, 0.20], [0.12, 0.02, 3.6]], sedge: ['fern', [0.33, 0.40, 0.19], [0.10, 0.02, 3.3]], forb: ['forb', [0.32, 0.42, 0.24], [0, 0.01, 3]], heath: ['shrub', [0.26, 0.36, 0.18], [0.02, 0.01, 3]], shrub: ['shrub', [0.25, 0.38, 0.17], [0.03, 0.012, 3]], alder: ['shrub', [0.24, 0.36, 0.16], [0.03, 0.012, 3]], rock: ['fern', [0.45, 0.45, 0.43], [0, 0, 0]] };
  /** One kind of ground plant (COVER_MAT) as its models: [{ lods, mat }] — the finest of each close to, and for the bushy ones the next beyond. */
  function coverProtos(gl, nm, VA, models) {
    const M = COVER_MAT[nm], R = VA.regionsFor(M[0])[0], F = root.VegFerns, vs = nm === 'fern' && F ? ['nyfern', 'sensitive'].map((id) => ({ lods: F.generateFern(id, { seed: 4211, quality: 0.35 }).lods.slice(1) })) : models[nm] || [];
    return vs.map((m) => ({ lods: m.lods.slice(0, nm === 'rock' ? 1 : 2).map((l) => plantMesh(gl, l)), mat: { leafA: M[1], leafB: nm === 'fern' ? [0.42, 0.54, 0.17] : M[1], bark: nm === 'rock' ? [0.5, 0.49, 0.47] : [0.3, 0.28, 0.2], dead: [0.42, 0.4, 0.37], avg: M[1], proj: [R.u0, R.v0, R.u1, R.v1], projScale: 1, recolor: [0, 0, 0, 0], wind: M[2] } }));
  }
  /** A plant's material, set on a program made from PLANT_FS. */
  function plantUse(gl, u, M, bark) { gl.uniform3fv(u.uLeafA, M.leafA); gl.uniform3fv(u.uLeafB, M.leafB); gl.uniform3fv(u.uBark, M.bark); gl.uniform3fv(u.uDead, M.dead); gl.uniform3fv(u.uAvg, M.avg); gl.uniform4fv(u.uProj, M.proj); gl.uniform4fv(u.uRecolor, M.recolor); gl.uniform1f(u.uProjScale, M.projScale); barkUse(gl, u, M, bark); }
  /** The pictures of each kind of tree (kinds: { lods, span, mat }, or null for none), drawn from its light model with prog
   *  (PLANT_*): three views (side, 45° up, overhead), each as colour and as facing (see IMP_VS). tex: { atlas, bark }. */
  function bakeImpostors(gl, prog, kinds, tex) {
    const N = 192, C = IMP_C, fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), one = gl.createBuffer(), tiles = new Float32Array(IMP_K * 4), spans = new Float32Array(IMP_K).fill(0.5), W = N * C, Hh = N * C * 3, q = Math.SQRT1_2;
    const texs = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA8, W, Hh); return t; }); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, Hh); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.bindBuffer(gl.ARRAY_BUFFER, one); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 0, 1, 0, 0]), gl.STATIC_DRAW); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 0);
    const u = prog.u; gl.useProgram(prog.p); gl.uniformMatrix3fv(u.uB, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])); gl.uniform3f(u.uSunDir, 0, 1, 0); gl.uniform3f(u.uSunCol, 1, 1, 1); gl.uniform3f(u.uUpDir, 0, 1, 0);
    gl.uniform3f(u.uCam, 0, 0, 0); gl.uniform4f(u.uCloud, 0, 1, 0, 1); gl.uniform3f(u.uAirExt, 0, 0, 0); gl.uniform3f(u.uAirCol, 0, 0, 0); gl.uniform2f(u.uWx, 0, 0); // no light and no weather in the pictures: those are put on when they are drawn
    gl.uniform1f(u.uTime, 0); gl.uniform3f(u.uWind, 0, 0, 0); gl.uniform2f(u.uFade, 1e6, 2e6); gl.uniform1f(u.uDry, 0); gl.uniform4f(u.uDbg, 0, 0, 0, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.atlas); gl.uniform1i(u.uAtlas, 1);
    for (let pass = 0; pass < 2; pass++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texs[pass], 0); gl.viewport(0, 0, W, Hh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform1f(u.uBake, pass + 1);
      let slot = -1; kinds.forEach((P, k) => { if (!P || k >= IMP_K || ++slot >= C * C) return; const i = slot, span = P.span || 0.5, M = P.mat, mesh = P.lods[Math.min(1, P.lods.length - 1)], zs = 0.5 / Math.max(span, 0.5), E = 0.37 + q * span, x0 = (i % C) * N, y0 = ((i / C) | 0) * N;
        gl.uniform3fv(u.uLeafA, M.leafA); gl.uniform3fv(u.uLeafB, M.leafB); gl.uniform3fv(u.uBark, M.bark); gl.uniform3fv(u.uDead, M.dead); gl.uniform3fv(u.uAvg, M.avg); gl.uniform4fv(u.uProj, M.proj); gl.uniform4fv(u.uRecolor, M.recolor); gl.uniform1f(u.uProjScale, M.projScale); barkUse(gl, u, M, tex.bark);
        gl.bindVertexArray(mesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, one); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 32, 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 32, 28);
        // From the side: the eye far off to the south. From 45° up: the same eye, raised. From above: the eye far overhead.
        gl.viewport(x0, y0, N, N); gl.uniform3f(u.uOff, 0, 0, -60); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / span, 0, 0, 0, 0, 2 / 1.04, 0, 0, 0, 0, -zs, 0, 0, -1, -60 * zs, 1])); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, 1);
        gl.viewport(x0, y0 + C * N, N, N); gl.uniform3f(u.uOff, 0, -60 * q, -60 * q); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / span, 0, 0, 0, 0, q / E, -q * zs, 0, 0, -q / E, -q * zs, 0, 0, -0.5 * q / E, -60 * zs, 1])); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, 1);
        gl.viewport(x0, y0 + 2 * C * N, N, N); gl.uniform3f(u.uOff, 0, -60, 0); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / span, 0, 0, 0, 0, 0, -1.8, 0, 0, -1 / span, 0, 0, 0, 0, -107, 1])); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, 1);
        tiles.set([(i % C) / C, ((i / C) | 0) / (C * 3), 1 / C, 1 / (C * 3)], k * 4); spans[k] = span; }); }
    gl.uniform1f(u.uBake, 0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteBuffer(one); gl.activeTexture(gl.TEXTURE0);
    for (const t of texs) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    return { tex: texs[0], texN: texs[1], tiles, spans };
  }
  /** The quad the pictures stand on; its instances are set as each batch is drawn. */
  function impostorQuad(gl) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 0, 1, 1, -1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const a of [5, 6, 7]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); } gl.bindVertexArray(null); return vao;
  }

  /* ------------------------------------------------------------------------------------------------------- the grass */
  /* Under the sea, two more kinds, drawn as grass is: eelgrass, long ribbons in meadows on sheltered sand a few metres
   * down, and kelp, olive-brown fronds rising from rock toward the light, as tall as the water is deep (to 15 m), swaying
   * in the swell. (A kelp's height is handed over where a grass's dryness is.) */
  const SUB_GRASS = [
    { key: 'eelgrass', h: [0.45, 1.1], w: 0.004, blades: 1, lean: [0.1, 0.5], curl: [0.3, 1.1], stiff: 0.7, dry: 0, heads: 0, far: 45, base: [0.06, 0.15, 0.06], tip: [0.24, 0.38, 0.12], dryC: [0.3, 0.32, 0.14], head: [0.2, 0.3, 0.1] },
    { key: 'kelp', h: [2, 15], w: 0.08, blades: 0.4, lean: [0.02, 0.2], curl: [0.1, 0.45], stiff: 1.4, dry: 0, heads: 0, far: 64, base: [0.16, 0.12, 0.04], tip: [0.42, 0.36, 0.12], dryC: [0.4, 0.34, 0.12], head: [0.3, 0.24, 0.08] }];
  // [cell (m), fade in from, to, fade out from, to (m), blades in a clump, rows up a blade, widening, a tile's edge (m), heights along a tile's edge]
  const GRASS_RINGS = [[0.2, 0, 0, 8, 11.5, 10, [0, 0.3, 0.55, 0.76, 0.9, 1], 1, 6, 4], [0.5, 8, 11.5, 22, 30, 6, [0, 0.4, 0.76, 0.9, 1], 1.9, 12, 6], [1.1, 22, 30, 50, 64, 5, [0, 0.55, 1], 3.4, 24, 8]];
  /** The kinds of grass (grass.js TYPES: the first five) and the two under the sea, as GRASS_VS reads them (uTP). */
  function grassTable(TYPES) { const tp = []; for (const t of [...TYPES.slice(0, 5), ...SUB_GRASS]) tp.push(t.h[0], t.h[1], t.w, t.blades, t.lean[0], t.lean[1], t.curl[0], t.curl[1], t.stiff, t.dry, t.heads, t.far, ...t.base, 0, ...t.tip, 0, ...t.dryC, 0, ...t.head, 0); return new Float32Array(tp); }
  /** A clump of blades for each ring: which blade, how far up it, which side; { vb, ib, count }. */
  function grassTemplates(gl) {
    return GRASS_RINGS.map((r) => { const v = [], ix = []; for (let b = 0; b < r[5]; b++) { const base = v.length / 3; for (const t of r[6]) v.push(b, t, -1, b, t, 1); for (let q = 0; q < r[6].length - 1; q++) { const a = base + q * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); return { vb, ib, count: ix.length }; });
  }

  /* ------------------------------------------------------------------------------------------------- the sun's shadows
   * A depth map of `range` metres either side of a point ahead of the eye, on the ground, seen straight along the sun's
   * light. It moves with the eye in whole texels (so its edges do not crawl), and fades with height (above `top` metres the
   * shadows are too small to see, and the map is not drawn) and at sunrise and sunset. M and P are SHADOW's uShM and uShP. */
  function shadowMap(range, top) {
    const SH = { size: 0, fbo: null, tex: null, range, top, M: new Float32Array(16), P: [0, 0, 0, 0], k: 0 }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    function make(gl, n) {
      if (SH.size === n) return; if (SH.tex) { gl.deleteTexture(SH.tex); gl.deleteFramebuffer(SH.fbo); } SH.size = n; SH.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, SH.tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      SH.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, SH.tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    }
    /** How strong the shadows are at a height over the ground with the sun at sin(elevation) el: 0, none (and no map). */
    SH.strength = (agl, el) => (1 - sstep(SH.top * 0.6, SH.top, agl)) * sstep(0.02, 0.08, el);
    /** Begin the map, n texels across, for an eye at pos (from the world's middle) looking along fwd, agl over the ground:
     *  the depth buffer is bound and cleared, and the function returned says whether a sphere (its middle from the eye, its
     *  radius) is in the map. Null: no shadows now (P[0] is 0). */
    SH.open = (gl, n, pos, up, fwd, sd, agl) => {
      SH.P = [0, 0, 0, 0]; const k = SH.k = SH.strength(agl, dot(sd, up)); if (k <= 0) return null; make(gl, n);
      const rg = SH.range, D = rg * 1.5 + 200, tx = 2 * rg / n;
      // The light's frame: lz toward the sun, lx and ly across it.
      const lz = sd, ax = Math.abs(lz[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let lx = [ax[1] * lz[2] - ax[2] * lz[1], ax[2] * lz[0] - ax[0] * lz[2], ax[0] * lz[1] - ax[1] * lz[0]]; const ll = Math.hypot(...lx); lx = lx.map((v) => v / ll); const ly = [lz[1] * lx[2] - lz[2] * lx[1], lz[2] * lx[0] - lz[0] * lx[2], lz[0] * lx[1] - lz[1] * lx[0]];
      // Its centre: ahead of the eye, on the ground, moved to a whole texel (measured from the world's middle).
      const fu = dot(fwd, up), fh = [fwd[0] - up[0] * fu, fwd[1] - up[1] * fu, fwd[2] - up[2] * fu], fl = Math.hypot(...fh) || 1, c = [0, 1, 2].map((i) => fh[i] / fl * rg * 0.45 - up[i] * agl);
      const ab = [pos[0] + c[0], pos[1] + c[1], pos[2] + c[2]], ex = dot(ab, lx), ey = dot(ab, ly), sx = Math.round(ex / tx) * tx - ex, sy = Math.round(ey / tx) * tx - ey; for (let i = 0; i < 3; i++) c[i] += lx[i] * sx + ly[i] * sy;
      const M = SH.M; for (let i = 0; i < 3; i++) { M[i * 4] = lx[i] / rg; M[i * 4 + 1] = ly[i] / rg; M[i * 4 + 2] = -lz[i] / D; M[i * 4 + 3] = 0; } M[12] = -dot(c, lx) / rg; M[13] = -dot(c, ly) / rg; M[14] = dot(c, lz) / D; M[15] = 1;
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); // not read while it is drawn into
      gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fbo); gl.viewport(0, 0, n, n); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      return (o, r) => { const q = [o[0] - c[0], o[1] - c[1], o[2] - c[2]]; return Math.abs(dot(q, lx)) < rg + r && Math.abs(dot(q, ly)) < rg + r; };
    };
    /** The map is drawn: it is put on texture unit 5, for the shaders. */
    SH.close = (gl) => { gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, SH.tex); gl.activeTexture(gl.TEXTURE0); SH.P = [SH.k, 1 / SH.size, 2 * SH.range / SH.size, 0]; };
    return SH;
  }

  /* ================================================================================================== THE LEVEL WORLD */
  /* The end of every level shader: light (linear) as post.js expects it, display-referred and kept above white (uExpo > 0), or
   * rolled off here where there is no post kit (uExpo < 0). */
  const ENC = `
uniform float uExpo;vec3 enc(vec3 c){c=max(c,0.);vec3 d=pow(c*abs(uExpo),vec3(1./2.2));return uExpo>0.?d:mix(d,1.-.25*exp(-(d-.75)/.25),step(.75,d));}`;
  // The island's air: a thin haze that thickens with distance, and the horizon's colour (linear) coming up to the edge of
  // what is drawn, edge metres off.
  const HAZE = `
float hazeAt(float d,float edge){return 1.-exp(-d/6500.)*(1.-smoothstep(.05,1.,d/edge));}`;
  const AIRF = HAZE + `
uniform vec4 uFog;vec3 airMix(vec3 c,float d){return mix(c,uFog.rgb,hazeAt(d,uFog.w));}`;
  /** A shader of this file as a level world draws it. */
  function flat(src) {
    return src.replace(AIRP, AIRF + (src.includes('out vec4 o;') ? ENC : '')).replace(/normalize\(uCam\+base\)/g, 'vec3(0.,1.,0.)')
      .replace(/cloudShade\([^;]*?uSunDir\)/g, '1.').replace(/clamp\(dot\(uSunCol,vec3\(\.3,\.5,\.2\)\)\*1\.4,0\.,1\.\)/g, '1.') // the sky's own light is given for the hour already
      .replace(/pow\(1\.-exp\(-(airMix\(c,(?:length\(vRel\)|vD)\))\*1\.15\),vec3\(1\.\/2\.2\)\)/g, 'enc($1)')
      // A tree changes from its model to its picture, or back, at one distance, a little different for each: uSwap.x (0: no change); y 1 keeps the nearer, -1 the farther.
      .replace('uniform vec2 uFade;', 'uniform vec2 uFade,uSwap;').replace('float k=1.-smoothstep(uFade.x,uFade.y,length(base));', 'float k=1.-smoothstep(uFade.x,uFade.y,length(base));if(uSwap.x>0.&&length(base)>uSwap.x*(.88+.24*fract(iId*13.7))){gl_Position=vec4(2.,2.,2.,1.);return;}')
      .replace('uniform vec2 uPx;', 'uniform vec2 uPx,uSwap;').replace('dist=length(base),h=iPos.w;if(', 'dist=length(base),h=iPos.w;if(dist<=uSwap.x*(.88+.24*fract(iId*13.7))||');
  }
  const enc = (v) => Math.pow(Math.max(0, v), 2.2);
  /** The light of a sky (atmosphere.js compute, through AtmosphereStudio.current(); null: a clear noon) for the level
   *  shaders, in the planet's units: { dir (to the sun or the moon), sun, amb, night, fog — linear —, expo }. A covered sky
   *  takes the sun's direct light away and gives some of it back from all round. The fog comes out of ENC as the sky drew it. */
  function light(sky) {
    const A = sky || { keyDir: [-0.5, 0.8, 0.33], sunTint: [1.03, 1, 0.95], power: 1, amb: [1, 1, 1], fog: [0.66, 0.76, 0.84], cover: 0.3 };
    const veil = 0.8 * sstep(0.55, 1, A.cover || 0) * (A.cloudOpacity == null ? 1 : A.cloudOpacity), sun = [0, 1, 2].map((i) => A.sunTint[i] * A.power * (1 - veil)), expo = 0.62;
    return { dir: A.keyDir, sun, amb: [0.2, 0.245, 0.31].map((v, i) => v * A.amb[i] * (1 + 0.8 * veil)), night: [0.004, 0.006, 0.012], fog: A.fog.map((v) => enc(v) / expo), expo };
  }

  const PV = 3, REACH = 1750, COVER_R = 42, BLOCK = 96, SMALL = 8;
  const fr = (v) => v - Math.floor(v);
  /** Everything that grows in a level world, drawn as the planet draws it. O:
   *   kinds       the kinds of tree and shrub: [[species, stage, form, tall (true: pictured far off), …, models (of PV)], …]
   *   wanted      which of them grow here (a Set of indexes; without it, all): the others are never grown
   *   trees(i,j)  what stands in a 96 m block, as numbers, eight a plant: x, y, z, height, turn, tint, kind, a draw 0..1
   *   cover(i,j)  what grows low in an 8 m block, the same but kind is an index into coverKinds, and in its
   *               fraction half how dry it is (see PLANT_VS: from 1 russet)
   *   coverKinds  names of COVER_MAT
   *   turf(x,z,o) the grass at a place: o.kind (grass.js, -1 none), o.den, o.dry, o.y, o.clear (metres to what must be kept clear)
   *   bare(x,z)   whether a wall stands within a hand's breadth (asked only where o.wall)
   *   low         a phone or a slow machine: a smaller shadow map and a nearer forest
   *   heroes      { n, range, cap } (herotrees.js budget): the few trees nearest the eye drawn leaf by leaf (veg/trees.js THE HERO LEVEL)
   *  Null where the plants' engine or the grass is not loaded. */
  function flatWorld(gl, O) {
    let N = null; try { N = typeof VegTrees !== 'undefined' && typeof VegAtlas !== 'undefined' && treeAtlas && treeModelData && root.HRDEMGrass ? { VT: VegTrees, VA: VegAtlas, models: treeModelData } : null; } catch (e) { /* not up */ }
    if (!N) return null;
    const P = { plant: program(gl, flat(PLANT_VS), flat(PLANT_FS)), shP: program(gl, flat(PLANT_VS), SHP_FS), imp: program(gl, flat(IMP_VS), flat(IMP_FS)), grass: program(gl, flat(GRASS_VS), flat(GRASS_FS)) };
    for (const k in P) if (P[k].u.uShT) { gl.useProgram(P[k].p); gl.uniform1i(P[k].u.uShT, 5); }
    gl.useProgram(P.grass.p); gl.uniform4fv(P.grass.u['uTP[0]'], grassTable(root.HRDEMGrass.TYPES));
    const I3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), hold = {}, bark = barks(gl, () => { stale = true; }), tpl = grassTemplates(gl), quad = impostorQuad(gl), SH = shadowMap(O.low ? 90 : 125, 250);
    const reach = O.low ? 1100 : REACH, SWAP = O.low ? 80 : 122, // how far trees are drawn at all, and how far as models
      // …and how many of a plant's finest levels are left out
      COARSE = O.low ? 1 : 0, K = { ready: false, stats: {}, shadow: SH };
    let imp = null, stale = true, dead = false, F = null;

    // The kinds: the first model of each is grown at once, the others (each kind has PV) as the first ones are in use.
    const protos = O.kinds.map((k) => ({ e: [1, k[0], k[1], k[2]], tall: k[3] !== false, n: Math.min(PV, k[5] ? O.low ? 1 : k[5] : PV), v: [] })), queue = [], here = (i) => !O.wanted || O.wanted.has(i); let first = protos.filter((p, i) => here(i)).length;
    for (let v = 0; v < PV; v++) protos.forEach((p, i) => { if (v < p.n && here(i)) queue.push([i, v]); });
    const covers = O.coverKinds.map((nm) => coverProtos(gl, nm, N.VA, N.models)); gl.bindVertexArray(null);
    function next() {
      if (dead || !queue.length) return; const [i, v] = queue.shift(), p = protos[i];
      grow(N.VT, plantDesc(p.e, v), (T, err) => {
        if (dead || gl.isContextLost()) return; try { if (!T) throw new Error(err); p.v[v] = plantProto(gl, { lods: T.lods.slice(COARSE) }, N.VT, p.e[1]); p.v[v].desc = plantDesc(p.e, v); } catch (x) { console.warn('[plants] ' + p.e[1] + ' could not be grown: ' + (x.message || x)); }
        if (v === 0 && !--first) K.ready = true; // the first of every kind has come: the forest can stand
        setTimeout(next, K.ready ? 30 : 0);
      });
    }
    next();
    const modelOf = (k, r) => { const v = protos[k] && protos[k].v; return v && (v[Math.floor(fr(r * 131.7) * protos[k].n)] || v[0]); };

    /* The blocks of forest, and the small blocks of what grows low: made nearest first, a few milliseconds a frame. */
    const blocks = new Map(), small = new Map(), tiles = new Map(); let shown = [], moved = '', near = [], nearAt = [1e9, 0, 1e9];
    const budget = () => clamp(F.dt * 0.3, 5, 60);
    function plan(ms) {
      const t0 = performance.now(), x = F.eye[0], z = F.eye[2], cx = Math.floor(x / BLOCK), cz = Math.floor(z / BLOCK), n = Math.ceil(reach / BLOCK), want = []; let changed = false; shown = [];
      for (let i = cx - n; i <= cx + n; i++) for (let j = cz - n; j <= cz + n; j++) {
        const bx = (i + 0.5) * BLOCK, bz = (j + 0.5) * BLOCK, d = Math.hypot(bx - x, bz - z); if (d > reach) continue; const b = blocks.get(i + ',' + j); if (b) { b.used = F.n; b.d = d; if (b.n) shown.push(b); } else want.push([d, i, j, bx, bz]); }
      want.sort((a, b) => a[0] - b[0]);
      let w = 0; while (w < want.length && (w < 1 || performance.now() - t0 < ms)) { const [d, i, j, bx, bz] = want[w++], data = O.trees(i, j), b = { d, n: data.length / 8, data, used: F.n, x: bx, z: bz, y: 0, r: 80 }; blocks.set(i + ',' + j, b);
        if (b.n) { let lo = Infinity, hi = -Infinity; const far = new Float32Array(data.length); let m = 0; for (let q = 0; q < data.length; q += 8) { lo = Math.min(lo, data[q + 1]); hi = Math.max(hi, data[q + 1] + data[q + 3]); if (protos[data[q + 6]].tall) { far.set(data.subarray(q, q + 8), m); m += 8; } }
          b.y = (lo + hi) / 2; b.r = Math.hypot(BLOCK * 0.72, (hi - lo) / 2) + 6; b.far = m / 8; b.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, far.subarray(0, m), gl.STATIC_DRAW); shown.push(b); }
        if (d < SWAP * 1.12 + 75) changed = true; }
      K.stats.waiting = want.length - w;
      if (blocks.size > 1400 || F.n % 240 === 0) for (const [k, b] of blocks) if (F.n - b.used > 200) { if (b.buf) gl.deleteBuffer(b.buf); blocks.delete(k); }
      // What stands near the eye, one list: remade when the eye has gone three metres, or something new has come.
      if (F.agl < 150) { const sx = Math.floor(x / SMALL), sz = Math.floor(z / SMALL), m = Math.ceil(COVER_R / SMALL), q = [];
        if (F.agl < 40) for (let i = sx - m; i <= sx + m; i++) for (let j = sz - m; j <= sz + m; j++) { const d = Math.hypot((i + 0.5) * SMALL - x, (j + 0.5) * SMALL - z); if (d < COVER_R + 6) { const c = small.get(i + ',' + j); if (c) c.used = F.n; else q.push([d, i, j]); } }
        q.sort((a, b) => a[0] - b[0]); let c = 0; const t1 = performance.now(); while (c < q.length && (c < 1 || performance.now() - t1 < ms * 0.5)) { const [, i, j] = q[c++]; small.set(i + ',' + j, { used: F.n, data: O.cover(i, j) }); changed = true; }
        K.stats.waiting += q.length - c; if (F.n % 120 === 0) for (const [k, b] of small) if (F.n - b.used > 200) small.delete(k); }
      if (changed || Math.hypot(x - nearAt[0], F.eye[1] - nearAt[1], z - nearAt[2]) > 3 || !K.nearOk) { nearAt = F.eye.slice(); K.nearOk = true; near = [];
        const R = SWAP * 1.12 + 4; for (const b of shown) if (b.d < R + 75) for (let q = 0; q < b.data.length; q += 8) { const D = b.data; if (Math.hypot(D[q] - x, D[q + 1] - F.eye[1], D[q + 2] - z) < R) near.push(D, q, 0); }
        if (F.agl < 40) for (const b of small.values()) if (b.used === F.n) for (let q = 0; q < b.data.length; q += 8) if (Math.hypot(b.data[q] - x, b.data[q + 2] - z) < COVER_R + 4) near.push(b.data, q, 1); }
    }
    /* HERO TREES (2.8): the few trees nearest the eye and in the picture, leaf by leaf, as Studio draws its placed trees. A model's hero is grown
     * off the page when one of its trees is first chosen, one at a time and not while the eye is going fast; those not used for a
     * while make room for it under the cap. Until it has come, and in the shadows, the tree is drawn as before. */
    const HT = root.OzoneHero, HERO = HT && O.heroes && O.heroes.n ? O.heroes : null, grown = new Set(); let heroes = new Set(), asking = false, heroBytes = 0, gone = null, pace = 0;
    const heroKey = (x, z) => Math.round(x * 4) + ',' + Math.round(z * 4);
    function pickHeroes() {
      if (!HERO) return; const now = performance.now(), e = F.eye; if (gone) pace += (Math.hypot(e[0] - gone[0], e[2] - gone[2]) / Math.max(0.004, F.dt / 1000) - pace) * 0.15; gone = e.slice();
      const cands = [], of = new Map();
      if (K.ready && (HERO.canopy || F.agl < 15)) for (let k = 0; k < near.length; k += 3) {
        if (near[k + 2]) continue;
        const D = near[k], q = near[k + 1], kind = Math.floor(D[q + 6]);
        if (!protos[kind].tall) continue;
        const x = D[q] - e[0], z = D[q + 2] - e[2], h = D[q + 3], y = D[q + 1] - e[1];
        // A pigeon can be beside the upper branches even high above street level.
        // Measure to the tree's vertical extent so distant trees below fall away.
        const dist = HERO.canopy ? HT.treeDistance(x, y, z, h) : Math.hypot(x, z);
        if (dist > HERO.range + HT.MARGIN) continue;
        const key = heroKey(D[q], D[q + 2]);
        of.set(key, modelOf(kind, D[q + 7]));
        cands.push({ key, dist, inView: F.see(x, y + h * 0.5, z, h * 0.75 + 0.5) });
      }
      heroes = HT.select(cands, heroes, { n: HERO.n, range: HERO.range });
      for (const key of heroes) { const M = of.get(key); if (!M) continue; M.used = now; if (M.hero || asking || pace > 9 || M.heroNot > now) continue; asking = true;
        grow(N.VT, { ...M.desc, detail: 'hero' }, (T, err) => { asking = false; if (dead || gl.isContextLost()) return; if (!T || !T.hero) { M.heroNot = Infinity; console.warn('[plants] no hero ' + M.desc.species + ': ' + err); return; }
          const need = T.hero.byteLength, old = [...grown].filter((m) => performance.now() - m.used > 4000).sort((a, b) => a.used - b.used); while (heroBytes + need > HERO.cap && old.length) { const m = old.shift(); gl.deleteVertexArray(m.hero.vao); gl.deleteBuffer(m.hero.b); heroBytes -= m.hero.n * 40; m.hero = null; grown.delete(m); }
          if (heroBytes + need > HERO.cap) { M.heroNot = performance.now() + 15000; return; } M.hero = plantMesh(gl, T.hero); heroBytes += need; grown.add(M); K.stats.heroModels = grown.size; }); }
    }
    /** What stands near, as batches: [model, level, the instances' buffer, how many, whether it is low]. see(x, y, z, r): whether it is in the picture. */
    const pool = [[], []]; let pooled = 0;
    function gather(see, coarse, sort) {
      const by = new Map(), e = F.eye, best = sort && heroes.size; pooled = 0;
      for (let k = 0; k < near.length; k += 3) { const D = near[k], q = near[k + 1], low = near[k + 2]; if (!low && !K.ready) continue; const h = D[q + 3], x = D[q] - e[0], y = D[q + 1] - e[1], z = D[q + 2] - e[2]; if (!see(x, y + h * 0.5, z, h * 0.75 + 0.5)) continue;
        const kind = Math.floor(D[q + 6]), r = D[q + 7], M = low ? covers[kind][Math.floor(fr(r * 57.3) * covers[kind].length)] : modelOf(kind, r); if (!M) continue;
        const street = HERO && HERO.canopy && !O.low && !low && protos[kind].tall;
        const d = street ? HT.treeDistance(x, y, z, h) : Math.hypot(x, y, z);
        const lod = Math.min(M.lods.length - 1, low ? Math.max(coarse, d < 24 ? 0 : 1) : Math.max(0, Math.max(coarse, d < (street ? 34 : 20) ? 0 : d < (street ? 68 : 44) ? 1 : 2) - COARSE));
        let g = by.get(M); if (!g) by.set(M, g = [[], [], [], []]); g = g[best && !low && M.hero && heroes.has(heroKey(D[q], D[q + 2])) ? 3 : lod]; g.push(D[q], D[q + 1], D[q + 2], h, D[q + 4], D[q + 5], 2 * fr(D[q + 6]), r); }
      const out = []; for (const [M, L] of by) L.forEach((a, lod) => { if (!a.length) return; const p = pool[sort]; let buf = p[pooled]; if (!buf) buf = p[pooled] = gl.createBuffer(); pooled++; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW); out.push([M, lod, buf, a.length / 8, covers.some((c) => c.includes(M)), lod === 3 ? M.hero : M.lods[lod]]); });
      return out;
    }
    const inst = (buf, off) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, off); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 32, off + 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 32, off + 28); };
    /** The uniforms every level program takes, from this frame. */
    function lit(q, VP) { const u = q.u, L = F.light; gl.useProgram(q.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, L.dir); gl.uniform3fv(u.uSunCol, L.sun); gl.uniform3f(u.uUpDir, 0, 1, 0); gl.uniform3fv(u.uAmbC, L.amb); gl.uniform3fv(u.uNightA, L.night); gl.uniform4f(u.uFog, L.fog[0], L.fog[1], L.fog[2], F.far); gl.uniform1f(u.uExpo, F.expo);
      gl.uniform1f(u.uTime, F.time % 1000); gl.uniform3fv(u.uCam, F.eye); gl.uniform3f(u.uOff, -F.eye[0], -F.eye[1], -F.eye[2]); gl.uniformMatrix3fv(u.uB, false, I3); gl.uniform2f(u.uWx, 0, 0); gl.uniform4fv(u.uShP, SH.P); gl.uniformMatrix4fv(u.uShM, false, SH.M); return u; }
    function plants(q, VP, batches) {
      if (!batches.length) return; const u = lit(q, VP); gl.uniform1f(u.uDry, 1); gl.uniform4f(u.uDbg, 0, 0, 0, 0); gl.uniform1f(u.uBake, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hold.atlas); gl.uniform1i(u.uAtlas, 1);
      for (const [M, , buf, n, low, m] of batches) { if (q === P.plant) plantUse(gl, u, M.mat, bark); gl.uniform3fv(u.uWind, M.mat.wind); if (low) { gl.uniform2f(u.uFade, COVER_R * 0.78, COVER_R); gl.uniform2f(u.uSwap, 0, 0); } else { gl.uniform2f(u.uFade, 1e6, 2e6); gl.uniform2f(u.uSwap, SWAP, 1); }
        gl.bindVertexArray(m.vao); inst(buf, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, n); }
      gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
    }

    /* The grass: the planet's three rings (GRASS_RINGS) as square tiles on the ground. */
    function makeTile(ri, ix, iz) {
      const RG = GRASS_RINGS[ri], edge = RG[8], n = Math.round(edge / RG[0]), m = RG[9], M1 = m + 1, X = ix * edge, Z = iz * edge, st = edge / m, Q = [], t = { n: 0, used: F.n, x: X + edge / 2, z: Z + edge / 2, y: 0, r: edge * 0.72 + 2, ri }; let any = false, lo = Infinity, hi = -Infinity;
      for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const o = { kind: -1, den: 0, dry: 0, y: 0, clear: 0, wall: false }; O.turf(X + i * st, Z + j * st, o); Q.push(o); if (o.kind >= 0) any = true; lo = Math.min(lo, o.y); hi = Math.max(hi, o.y); }
      if (!any) return t; t.y = (lo + hi) / 2; t.r += (hi - lo) / 2;
      let s = (ix * 19349663) ^ (iz * 83492791) ^ (ri * 40503 + 11); const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }, out = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const gx = (i + rnd()) / n * m, gz = (j + rnd()) / n * m, pk = rnd(), ci = Math.min(m - 1, Math.floor(gx)), cj = Math.min(m - 1, Math.floor(gz)), fx = gx - ci, fz = gz - cj, a = Q[cj * M1 + ci], b = Q[cj * M1 + ci + 1], c = Q[(cj + 1) * M1 + ci], e = Q[(cj + 1) * M1 + ci + 1];
        const of = Q[clamp(Math.round(gz + (rnd() - 0.5) * 0.6), 0, m) * M1 + clamp(Math.round(gx + (rnd() - 0.5) * 0.6), 0, m)]; if (of.kind < 0) continue;
        const w0 = (1 - fx) * (1 - fz), w1 = fx * (1 - fz), w2 = (1 - fx) * fz, w3 = fx * fz, sx = (b.y - a.y) * (1 - fz) / st + (e.y - c.y) * fz / st, sz = (c.y - a.y) * (1 - fx) / st + (e.y - b.y) * fx / st, dens = (a.den * w0 + b.den * w1 + c.den * w2 + e.den * w3) * clamp((0.95 - Math.hypot(sx, sz)) / 0.3, 0, 1); if (pk >= dens) continue;
        if (a.clear * w0 + b.clear * w1 + c.clear * w2 + e.clear * w3 <= 0) continue; const x = X + gx * st, z = Z + gz * st; if ((a.wall || b.wall || c.wall || e.wall) && O.bare(x, z)) continue;
        out.push(x, a.y * w0 + b.y * w1 + c.y * w2 + e.y * w3, z, of.kind + 0.99 * Math.min(1, dens), sx, sz, of.dry); }
      if (!out.length) return t; const T = tpl[ri];
      t.vao = gl.createVertexArray(); t.buf = gl.createBuffer(); gl.bindVertexArray(t.vao); gl.bindBuffer(gl.ARRAY_BUFFER, T.vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, T.ib);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(1, 1); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 16); gl.vertexAttribDivisor(2, 1); gl.bindVertexArray(null);
      t.n = out.length / 7; t.seed = (s >>> 8) & 0xffff; return t;
    }
    let grass = [];
    function grassPlan(ms) {
      grass = []; if (F.agl > 45) return; const x = F.eye[0], z = F.eye[2], want = [];
      GRASS_RINGS.forEach((RG, ri) => { const edge = RG[8], rad = RG[4], a = Math.floor((x - rad) / edge), b = Math.floor((x + rad) / edge), c = Math.floor((z - rad) / edge), d = Math.floor((z + rad) / edge);
        if (F.agl > RG[4]) return; // from up here the whole ring has faded out
        for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const dd = Math.hypot(Math.max(0, Math.abs((i + 0.5) * edge - x) - edge / 2), Math.max(0, Math.abs((j + 0.5) * edge - z) - edge / 2)); if (dd > rad) continue; const k = ri + '/' + i + '/' + j, t = tiles.get(k); if (t) { t.used = F.n; if (t.n) grass.push(t); } else want.push([dd + ri * 4, k, ri, i, j]); } });
      want.sort((a, b) => a[0] - b[0]); const t0 = performance.now(); let w = 0; while (w < want.length && (w < 1 || performance.now() - t0 < ms)) { const q = want[w++], t = makeTile(q[2], q[3], q[4]); tiles.set(q[1], t); if (t.n) grass.push(t); } K.stats.waiting += want.length - w;
      if (F.n % 120 === 0) for (const [k, t] of tiles) if (F.n - t.used > 240) { if (t.vao) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.buf); } tiles.delete(k); }
    }

    /** Begin a frame: { eye, fwd (where it looks), agl, VP (to the screen, from the eye), see(x,y,z,r) (from the eye: in the
     *  picture?), far (the fog's end), light (light(sky)), time (s), px (pixels a metre is tall, one metre off) }. */
    K.frame = (f) => {
      const now = performance.now(), dt = K.last ? now - K.last : 16; K.last = now; F = Object.assign(f, { n: (F ? F.n : 0) + 1, dt, expo: f.light.expo }); K.stats.waiting = 0;
      if (gl.isContextLost()) return; if (!syncAtlas(gl, hold)) return;
      if (K.ready && (stale || imp.px !== hold.atlasPx)) { stale = false; if (imp) { gl.deleteTexture(imp.tex); gl.deleteTexture(imp.texN); } gl.useProgram(P.plant.p); gl.uniform2f(P.plant.u.uSwap, 0, 0); imp = Object.assign(bakeImpostors(gl, P.plant, protos.map((p) => (p.tall && p.v[0]) || null), { atlas: hold.atlas, bark }), { px: hold.atlasPx }); }
      const ms = K.rush || budget(); plan(ms); grassPlan(ms * 0.6);
    };
    /** Whether the picture goes through the post kit (its exposure and tone curve): else the light is rolled off here. */
    K.exposure = (hdr) => { F.expo = hdr ? F.light.expo : -F.light.expo; };
    /** The sun's shadows for this frame: others(M, near) draws what is not a plant into the map (M: from the eye to the map). */
    K.shadows = (others) => {
      const near = SH.open(gl, O.low ? 1024 : 2048, F.eye, [0, 1, 0], F.fwd, F.light.dir, F.agl); if (!near) return;
      others(SH.M, near); plants(P.shP, SH.M, gather((x, y, z, r) => near([x, y, z], r), 1, 0)); SH.close(gl);
    };
    /** The plants themselves, into whatever is being drawn to. */
    K.draw = () => {
      let u, tris = 0; const S = K.stats; gl.disable(gl.CULL_FACE);
      pickHeroes(); const l = gather(F.see, 0, 1); plants(P.plant, F.VP, l); S.near = l.reduce((a, b) => a + b[3], 0); S.heroes = 0; for (const b of l) { tris += b[5].n / 3 * b[3]; if (b[1] === 3) S.heroes += b[3]; }
      if (grass.length) { u = lit(P.grass, F.VP); TRK.setField(gl, u, K.trail, F.eye, 8); S.grass = 0;
        for (const t of grass) { if (!F.see(t.x - F.eye[0], t.y - F.eye[1], t.z - F.eye[2], t.r)) continue; const RG = GRASS_RINGS[t.ri], T = tpl[t.ri]; gl.uniform1f(u.uSeed, t.seed); gl.uniform4f(u.uRing, RG[1], RG[2], RG[3], RG[4]); gl.uniform4f(u.uLod, RG[5], RG[7], t.ri, 1 / F.px); gl.bindVertexArray(t.vao); gl.drawElementsInstanced(gl.TRIANGLES, T.count, gl.UNSIGNED_SHORT, 0, t.n); S.grass += t.n; tris += T.count / 3 * t.n; } }
      if (K.ready && imp) { u = lit(P.imp, F.VP); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, imp.tex); gl.uniform1i(u.uImp, 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, imp.texN); gl.uniform1i(u.uImpN, 2); gl.uniform4fv(u['uTiles[0]'], imp.tiles); gl.uniform1fv(u['uSpans[0]'], imp.spans); gl.uniform2f(u.uPx, F.px, 2.5); gl.uniform2f(u.uSwap, SWAP, -1); gl.uniform4f(u.uDbg, 0, 0, 0, 0);
        gl.bindVertexArray(quad); S.far = 0; for (const b of shown) if (b.far && (b.d > SWAP * 0.88 - 75 || F.agl > 60) && F.see(b.x - F.eye[0], b.y - F.eye[1], b.z - F.eye[2], b.r)) { inst(b.buf, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, b.far); S.far += b.far; tris += 2 * b.far; }
        gl.activeTexture(gl.TEXTURE0); }
      gl.bindVertexArray(null); S.triangles = Math.round(tris);
    };
    /** One tree that has come loose (a vehicle snapped it): as trees() gave it [turn, tint, kind, draw], h tall, its foot at `at`, turned by the 3 × 3 R (columns). False: its model has not come. */
    K.one = ([turn, tint, kind, r], h, at, R) => { const M = K.ready && modelOf(kind, r); if (!M) return false; const u = lit(P.plant, F.VP); if (!K.oneBuf) K.oneBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, K.oneBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, h, turn, tint, 0, r]), gl.DYNAMIC_DRAW);
      gl.uniform3f(u.uOff, at[0] - F.eye[0], at[1] - F.eye[1], at[2] - F.eye[2]); gl.uniformMatrix3fv(u.uB, false, R); gl.uniform2f(u.uFade, 1e6, 2e6); gl.uniform2f(u.uSwap, 0, 0); gl.uniform1f(u.uDry, 0); gl.uniform4f(u.uDbg, 0, 0, 0, 0); gl.uniform1f(u.uBake, 0); gl.uniform3fv(u.uWind, M.mat.wind); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hold.atlas); gl.uniform1i(u.uAtlas, 1); plantUse(gl, u, M.mat, bark);
      const m = M.lods[Math.min(1, M.lods.length - 1)]; gl.bindVertexArray(m.vao); inst(K.oneBuf, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, 1); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); return true; };
    /** The block of forest a place is in is made again (a tree there has gone). */
    /** The ground within [x0, z0, x1, z1] is other than it was: what grows there is asked again. */
    K.renew = (q) => { const gone = (map, side, end) => { for (const [k, b] of map) { const [i, j] = k.split(',').map(Number); if (i * side < q[2] + 6 && (i + 1) * side > q[0] - 6 && j * side < q[3] + 6 && (j + 1) * side > q[1] - 6) { end && end(b); map.delete(k); } } }; gone(blocks, BLOCK, (b) => b.buf && gl.deleteBuffer(b.buf)); gone(small, SMALL); for (const [k, t] of tiles) { if (t.vao) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.buf); } tiles.delete(k); } K.nearOk = false; };
    /** Where the air is worst (wildlife.js air(): its two uniforms): the lichens on the bark thin out toward it (4.7). */
    K.air = (a, b) => { const u = P.plant.u; gl.useProgram(P.plant.p); if (u.uEpi) gl.uniform4fv(u.uEpi, a); if (u.uEpi2) gl.uniform4fv(u.uEpi2, b); };
    K.changed = (x, z) => { const k = Math.floor(x / BLOCK) + ',' + Math.floor(z / BLOCK), b = blocks.get(k); if (b) { if (b.buf) gl.deleteBuffer(b.buf); blocks.delete(k); K.nearOk = false; } };
    /** For the checks in a browser: make everything that is waiting at the next frame, however long it takes. */
    K.finish = () => { K.rush = 1e9; };
    K.stop = () => { dead = true; };
    return K;
  }

  return { IMP_C, IMP_K, NOISE, CLOUD, AIRP, SHADOW, GROUND, STONES, SCANS, applyScan, SKYSHARE, LIT, HAZE, ENC, PLANT_VS, PLANT_FS, SHP_FS, IMP_VS, IMP_FS, GRASS_VS, GRASS_FS, EPIPHYTE, flat, light, program, MATS, GROUND_NAMES, prepMaterial, sharp, ground, barks, barkUse, syncAtlas, plantDesc, grow, plantMesh, plantProto, COVER_MAT, coverProtos, bakeImpostors, impostorQuad, SUB_GRASS, GRASS_RINGS, grassTable, grassTemplates, shadowMap, flatWorld };
});
