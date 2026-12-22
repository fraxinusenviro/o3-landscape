/* HRDEM World Explorer — dependency-free WebGL2 landscape prototype.
 * Elevation source is synthetic until a user imports a DEM. No artificial elevation
 * is ever labelled as measured LiDAR. The demo stream is disabled for real DEMs.
 */
'use strict';

const $ = (id) => document.getElementById(id);
const canvas = $('world');
const gl = canvas.getContext('webgl2', {antialias:true, alpha:false, preserveDrawingBuffer:true, powerPreference:'high-performance'});
/* 1.88.1: the browser can take the view's graphics context back (an iPad does when memory runs short, or when too many 3D
 * views are open — the planet, an island, the Lab, the asset pictures). Nothing here can be made again in place, so the view
 * said so by showing nothing at all: the page's background where the ground should be. Now it says what happened and offers
 * to reload, the project saved first; a scene open in the Scene Editor is opened there again after the reload. */
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(document.getElementById('ozGlLost'))return;
  const box=document.createElement('div');box.id='ozGlLost';box.className='oz-gl-lost';box.setAttribute('role','alertdialog');
  box.innerHTML='<b>The 3D view lost its graphics</b><p>The browser took the view’s graphics memory back (it does when memory runs short or many 3D views are open). Your work is saved; reloading brings the view back.</p><button type="button">Reload the view</button>';
  box.querySelector('button').onclick=async()=>{const P=window.Project||null;try{if(P&&P.flush)await P.flush();}catch(er){/* saved as it changed */}
    try{if(window.OzoneSceneEditor&&OzoneSceneEditor.active())sessionStorage.setItem('ozone.glResume','scene');}catch(er){/* no storage */}location.reload();};
  document.body.append(box);});
canvas.addEventListener('webglcontextrestored',()=>{const b=document.querySelector('#ozGlLost p');if(b)b.textContent='The graphics are back, but the view has to be made again: reload to see it. Your work is saved.';});
if (!gl) {
  $('loading').innerHTML = '<div class="loading-title">WebGL 2 unavailable</div><div class="loading-sub">Try an up-to-date Chrome, Safari or Firefox browser.</div>';
  throw new Error('WebGL 2 required');
}
const N = 257;
const S = { width:520, depth:520, heights:new Float32Array(N*N), min:0, max:100, rawMin:0, rawMax:100,
  seed:437, source:'demo', sourceLabel:'Synthetic · Wentworth-inspired', origin:[45.607,-63.548],
  avatar:false, cruise:false, tobler:false, air:0, vy:0, stride:0, gait:{phase:0,amp:0,run:0,idleT:0}, facing:0, nav:{jx:0,jy:0,hold:null}, tour:{pts:[],look:'path',speed:8,loop:false,playing:false,s:0,adding:false,agl:25,samples:null,rec:null},
  placed:[], placing:false, rocks:100, cloud:null, coverGround:true, ve:1, bare:false, shadows:true, photoGround:true, green:.7, xray:false, xrayKeep:.22, texScale:2.6, texContrast:1, hollowShade:1, detail:null, surf:null, smoothM:0, relief:2.5, deadwood:true, density:70, groundDensity:100, haze:true, deciduous:45, understorey:true, showWater:true, speed:4, hour:16, fog:750,
  mode:'walk', camera:{x:-80,y:40,z:170,yaw:-0.12,pitch:-0.12}, orbit:{x:0,z:0,y:60,dist:120},
  hydro:null, hgrid:null, mapped:null, chm:null, tops:null, canopy:'chm',
  chan:{on:true,incision:1,stage:null,undercut:1,meander:1,substrate:0,minHa:2,bed:true,banks:true,water:true},hyd:{mapped:true,model:true,wet:true,boundary:true,channelHa:1,thr:.45,style:'natural',ramp:'blues',continuous:false,alpha:.82},
  contours:{show:false,interval:1,index:5,color:[.13,.10,.06],width:.55,idxScale:1.6,alpha:.7},
  keys:new Set(), trees:0, frame:0, fps:60, lastTime:0, lastMini:0, dragging:false, orientDrag:null, clicked:false};
const TAU = Math.PI*2;
// The Orbit view's navigation (see GRAB NAVIGATION below): its style, the drag in hand, the zoom's glide and any flight.
const NAVG={style:(()=>{try{return localStorage.getItem('ozone.orbitStyle')==='classic'?'classic':'grab';}catch(e){return 'grab';}})(),g:null,zoom:{wheel:0,delta:[0,0,0],at:[0,0]},tween:null,tapUsed:0,lastTap:null,marker:null,cursor:'',keyMove:false};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
const rad=d=>d*Math.PI/180;
function randomSeed(seed){let s=seed|0;return ()=>{s+=0x6D2B79F5;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;}}
function hash(x,z){let t=Math.sin(x*127.1+z*311.7)*43758.5453123;return t-Math.floor(t);}
function valueNoise(x,z){let i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)*2-1;}
function fbm(x,z){return .55*valueNoise(x,z)+.28*valueNoise(x*2.13,z*2.13)+.17*valueNoise(x*4.31,z*4.31);}
function riverZ(x){return -46+30*Math.sin(x*.009+1.5)+13*Math.sin(x*.023+.2);}
function trailZ(x){return 116+34*Math.sin(x*.012-.7);}
function syntheticBase(x,z){
  const ridge=34*Math.sin(x*.006+1.4)+29*Math.cos(z*.009-.6)+16*Math.sin((x+z)*.011);
  const hill=37*Math.exp(-((x-105)**2+(z+110)**2)/(2*135**2));
  const stream=-18*Math.exp(-Math.pow((z-riverZ(x))/20,2));
  const micro=6.5*fbm(x*.016,z*.016)+1.5*fbm(x*.07,z*.07);
  return 92+ridge+hill+stream+micro;
}
// The valley floor the demonstration stream runs on falls steadily downstream (east, ~2.2 %), as a stream's must; the hillsides
// keep their shape and are blended onto it over ~30 m either side.
let DEMO_FLOOR=null;
function demoFloor(x){if(!DEMO_FLOOR){let s=0,n=0;for(let t=-260;t<=260;t+=4){s+=syntheticBase(t,riverZ(t));n++;}DEMO_FLOOR=s/n;}return DEMO_FLOOR+3-.022*x+1.2*Math.sin(x*.021+.4);}
function syntheticHeight(x,z){const b=syntheticBase(x,z),w=Math.exp(-Math.pow((z-riverZ(x))/30,2));
  return b+(demoFloor(x)+(b-syntheticBase(x,riverZ(x)))*.35-b)*w*.92;}
function buildDemo(){S.source='demo';S.proc=null;S.cloud=null;if(window.LidarGroundUI)LidarGroundUI.newTerrain();CLOUD.count=0;COVER.on=false;if(S.canopy==='cloud')S.canopy='chm';if($('cloudStats'))$('cloudStats').textContent='';S.detail=null;S.surf=null;S.chm=null;S.hgrid=null;S.mapped=null;S.hydro=null;if($('canopySelect'))updateCanopyPanel();updateHydroPanel();S.width=520;S.depth=520;S.origin=[45.607,-63.548];S.georef=false;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){let x=(i/(N-1)-.5)*S.width,z=(j/(N-1)-.5)*S.depth;S.heights[j*N+i]=syntheticHeight(x,z);}
  // The drawn surface at 1 m, as an HRDEM square is, so the demonstration stream's channel has a bed to cut into.
  {const w=Math.round(S.width)+1,dv=new Float32Array(w*w);for(let j=0;j<w;j++)for(let i=0;i<w;i++)dv[j*w+i]=syntheticHeight((i/(w-1)-.5)*S.width,(j/(w-1)-.5)*S.depth);S.detail={values:dv,w,h:w};S.surf=S.detail;}
  computeStats();S.showWater=$('waterToggle').checked=true;S.camera.x=-65;S.camera.z=164;S.camera.y=heightAt(S.camera.x,S.camera.z)+2.05;S.camera.yaw=-.17;S.camera.pitch=-.075;
  S.orbit={x:0,z:0,y:heightAt(0,0)+25,dist:190};
  $('sourceName').textContent='Synthetic · Wentworth-inspired';$('sourceDetails').textContent='520 × 520 m illustrative terrain. NOT surveyed elevations.';
  $('locationName').textContent='WENTWORTH VALLEY';$('locationSub').textContent='COBEQUID HILLS · NOVA SCOTIA';$('dataBadge').innerHTML='<span class="tiny-dot"></span><span>PROCEDURAL DEMO</span>';
  $('dataBadge').style.borderColor='#c9ee9d5a';$('mapSize').textContent='520 × 520 M';
  $('waterToggle').disabled=false;$('waterToggle').parentElement.style.opacity='1';rebuildWorld();}
function computeStats(){let min=Infinity,max=-Infinity;for(const h of S.heights){if(Number.isFinite(h)){min=Math.min(min,h);max=Math.max(max,h);}}
  if(!Number.isFinite(min))throw new Error('Elevation array has no valid samples');S.min=min;S.max=max;S.rawMin=min;S.rawMax=max;}
// The terrain SURFACE. `S.detail` is the elevation grid at the resolution it was delivered (1 m cells for a
// 500 m HRDEM square) and `S.surf` is that grid after the chosen smoothing; both are absent for the demo and
// for sources with nothing finer than the N×N analysis grid, where the surface is `S.heights`.
function surfaceGrid(){if(S.viewSource)return sourceGrid();return S.ponded||S.carved||S.design||S.surf||{values:S.heights,w:N,h:N};} // ponded: painted water dug in (water.js) // carved: the watercourse channels cut into it (channel.js) // design: the earthworks design surface (earthworks.js); S.surf, the source, is never written
// TRUE elevation (m). `heightAt` below is the DISPLAY height: the true one stretched about the lowest point by the vertical exaggeration.
function rawHeightAt(x,z){const g=surfaceGrid(),w=g.w,v=g.values;let sx=clamp((x/S.width+.5)*(w-1),0,w-1.00001),sz=clamp((z/S.depth+.5)*(g.h-1),0,g.h-1.00001);let i=Math.floor(sx),j=Math.floor(sz),u=sx-i,t=sz-j,k=j*w+i;return lerp(lerp(v[k],v[k+1],u),lerp(v[k+w],v[k+w+1],u),t);}
function heightAt(x,z){return S.ve===1?rawHeightAt(x,z):S.min+(rawHeightAt(x,z)-S.min)*S.ve;}
// The TRUE surface normal (placement rules read real slopes, whatever the exaggeration).
function normalAt(x,z){const g=surfaceGrid(),dx=Math.min(2.2,S.width/(g.w-1)*1.2),dz=Math.min(2.2,S.depth/(g.h-1)*1.2);const nx=(rawHeightAt(x-dx,z)-rawHeightAt(x+dx,z))/(2*dx);const nz=(rawHeightAt(x,z-dz)-rawHeightAt(x,z+dz))/(2*dz);let inv=1/Math.hypot(nx,1,nz);return [nx*inv,inv,nz*inv];}
// Gaussian smoothing of the detail grid, σ in METRES (so the same setting means the same ground at any cell size). σ = 0 is the LiDAR surface as delivered.
// Separable box blur, three passes (≈ Gaussian), radius in cells.
function blurGrid(src,w,h,rx,rz){let a=src;const one=(src,horizontal,r)=>{r=Math.max(1,Math.round(r));const out=new Float32Array(w*h),n=horizontal?w:h,m=horizontal?h:w;
    for(let l=0;l<m;l++){let sum=0;const at=q=>horizontal?src[l*w+clamp(q,0,w-1)]:src[clamp(q,0,h-1)*w+l];for(let q=-r;q<=r;q++)sum+=at(q);
      for(let q=0;q<n;q++){out[horizontal?l*w+q:q*w+l]=sum/(2*r+1);sum+=at(q+r+1)-at(q-r);}}return out;};
  for(let p=0;p<3;p++){a=one(a,true,rx/1.7);a=one(a,false,rz/1.7);}return a;}
function smoothSurface(){const d=S.detail;if(!d){S.surf=null;return;}const sig=S.smoothM;if(!(sig>0)){S.surf=d;return;}
  const pass=(src,w,h,cell,horizontal)=>{const sc=sig/cell,r=Math.max(1,Math.ceil(sc*3)),k=new Float32Array(2*r+1);let sum=0;for(let i=-r;i<=r;i++){k[i+r]=Math.exp(-.5*i*i/(sc*sc));sum+=k[i+r];}
    const out=new Float32Array(w*h);for(let j=0;j<h;j++)for(let i=0;i<w;i++){let a=0;for(let q=-r;q<=r;q++){const ii=horizontal?clamp(i+q,0,w-1):i,jj=horizontal?j:clamp(j+q,0,h-1);a+=src[jj*w+ii]*k[q+r];}out[j*w+i]=a/sum;}return out;};
  S.surf={values:pass(pass(d.values,d.w,d.h,S.width/(d.w-1),true),d.w,d.h,S.depth/(d.h-1),false),w:d.w,h:d.h};}
function makeShader(type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){let e=gl.getShaderInfoLog(sh);console.error(e,source);throw new Error('Shader compilation failed: '+e);}return sh;}
function makeProgram(v,f){const p=gl.createProgram();gl.attachShader(p,makeShader(gl.VERTEX_SHADER,v));gl.attachShader(p,makeShader(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error('Shader link failed: '+gl.getProgramInfoLog(p));return p;}
/* THE ATMOSPHERE'S SHARED GLSL (atmosphere-studio.js draws the sky with it; every lit surface reads it through commonFrag).
 * All of it is inert at its defaults (uniforms left at zero), so a program the atmosphere never touches draws as it always did.
 *  uClouds  x cover 0..1 (0 = none), y the cloud base (world y, m), zw the wind's drift (m)
 *  uCloudB  x cloud feature size (m), y how much of the sun a full cloud stops, z 1 = caustics instead of clouds, w time (s)
 * The same cloud field is drawn in the sky and cast on the ground along the sun's direction, so a shadow lies under its cloud. */
const ATMOS_GLSL=`
uniform vec4 uClouds;uniform vec4 uCloudB;
float atHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float atNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(atHash(i),atHash(i+vec2(1,0)),f.x),mix(atHash(i+vec2(0,1)),atHash(i+vec2(1)),f.x),f.y);}
float atFbm(vec2 p,int oct){float s=0.,a=.5,t=0.;for(int i=0;i<6;i++){if(i>=oct)break;s+=a*atNoise(p);t+=a;p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,1.7);a*=.5;}return s/t;}
// The same bent, clustered field drives both the visible bases and moving shadows.
float atMass(vec2 q,int oct){
 q=mat2(.932,.362,-.362,.932)*q+vec2(7.14,19.97);
 vec2 bend=vec2(atNoise(q*.74),atNoise(q*.74+11.))-.5;
 vec2 p=q+bend*.87;
 return atFbm(p,oct)+.24*(atNoise(p*.29+15.)-.5);}
float atCloud(vec2 xz,int oct){float n=atMass((xz+uClouds.zw)/uCloudB.x,oct),t=mix(.75,.17,uClouds.x);
 return mix(smoothstep(t,t+.14,n),1.,smoothstep(.88,.98,uClouds.x));}
float atRidge(vec2 p){return pow(1.-abs(atNoise(p)*2.-1.),6.);}
float atCaustic(vec2 p,float t){p+=vec2(atNoise(p*.6+t*.19),atNoise(p*.6-t*.15+5.2))*1.7;return atRidge(p+vec2(t*.31,0.))*.7+atRidge(p*1.41+vec2(-1.3,t*.23))*.6;}
// Sunlight reaching a world point through the clouds (1 = clear); under water, the caustic light instead.
float atSky(vec3 wp,vec3 L){if(uClouds.x<=0.)return 1.;
 if(uCloudB.z>.5)return .42+1.15*atCaustic(wp.xz/2.6,uCloudB.w);
 if(uClouds.x>.97)return 1.-uCloudB.y;
 // a broken sky's shade drifts over the ground lightly: City and Planet have none or little, and it was most of why Studio looked darker
 return 1.-uCloudB.y*mix(.38,1.,smoothstep(.6,.97,uClouds.x))*atCloud(wp.xz+L.xz/max(L.y,.1)*max(uClouds.y-wp.y,0.),3);}
// The haze colour along a direction: its base, brightened toward the sun and along the horizon on the sun's side. The sky uses
// the same term at the horizon, so the ground's haze and the sky meet without a seam.
vec3 atHaze(vec3 dir,vec3 base,vec3 glow,vec3 sun){if(dot(glow,glow)<=0.)return base;vec3 s=normalize(sun);vec2 a=normalize(dir.xz+1e-5),b=normalize(s.xz+1e-5);
 return base+glow*(pow(max(dot(dir,s),0.),6.)+.6*pow(max(dot(a,b),0.),3.)*(1.-smoothstep(0.,.35,max(dir.y,0.))));}
`;
const commonFrag=`
precision highp float;precision highp sampler2DArrayShadow;
in vec3 vWorld;
in vec3 vNorm;
uniform vec3 uCamera;
uniform vec3 uSunDir;
uniform float uFog;
uniform vec3 uFogColor;
uniform float uHour;uniform float uSunPower;
// The atmosphere's light (atmosphere-studio.js): the sun's and the sky's colour as offsets from white, so 0 is the classic light,
// and the haze's glow toward the sun.
uniform vec3 uSunTint;uniform vec3 uAmbTint;uniform vec3 uFogSun;
uniform highp sampler2DArrayShadow uShadow;uniform mat4 uShadowMat[4];uniform vec4 uShadowBias;uniform float uShadowOn;
// ONE LIGHT (2.3). The Studio lights its surfaces with the same linear light as City and Planet (naturekit.js light() and LIT):
// uKSun the sun's, uKAmb the sky's, uKNight what is left at night. Studio colours are display colours, and a display colour under
// a linear light l comes out as colour × (l × exposure)^(1/2.2), so one factor (ozUnder) does it, without converting the colour.
uniform vec3 uKSun;uniform vec3 uKAmb;uniform vec3 uKNight;
${OzoneNature.SKYSHARE}
vec3 ozUnder(vec3 l){return pow(max(l,0.)*.62,vec3(1./2.2));}
// The light on a surface: n its normal, diff how squarely the sun meets it, sh how much of the sun arrives (shadow × cloud), ao.
vec3 ozLight(vec3 n,float diff,float sh,float ao){vec3 L=normalize(uSunDir);
 return ozUnder((uKAmb*skyShare(n,L,clamp(dot(uKSun,vec3(.3,.5,.2))*1.3,0.,1.))+uKSun*max(L.y,0.)*groundShare(n,L)*vec3(.27,.26,.2)*mix(1.,sh,.4))*ao+uKNight+uKSun*sh*2.6*diff);}
// 1 while the frame is drawn into the high dynamic range target (post.js): what is brighter than white may be written so.
uniform float uHdr;
out vec4 frag;
${ATMOS_GLSL}
// Fraction of sunlight reaching a world point (1 = lit), from the sun's depth maps. They are CASCADES: layers 0-2 follow the
// viewer (a few tens of metres, then wider), layer 3 is the whole square. The finest layer holding the point answers, and
// fades into the next toward its edge. uShadowBias[i] scales the caller's bias to that layer's depth range; 0 = no such layer.
float sunShadow(vec3 wp,float bias){if(uShadowOn<.5)return 1.;float acc=0.,rem=1.,t=1./float(textureSize(uShadow,0).x);
 for(int i=0;i<4;i++){float k=uShadowBias[i];if(k<=0.)continue;vec4 s=uShadowMat[i]*vec4(wp,1.);vec3 c=s.xyz*.5+.5;vec2 e=min(c.xy,1.-c.xy);float edge=min(e.x,e.y);
  if(edge<=0.||c.z>=1.||c.z<=0.)continue;float w=i==3?1.:smoothstep(0.,.07,edge),z=c.z-bias*k,sum=0.,l=float(i);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)sum+=texture(uShadow,vec4(c.xy+vec2(float(x),float(y))*t,l,z));
  acc+=rem*w*sum/9.;rem*=1.-w;if(rem<.01)break;}
 return acc+rem;}
float rand2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float groundNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rand2(i),rand2(i+vec2(1,0)),f.x),mix(rand2(i+vec2(0,1)),rand2(i+vec2(1)),f.x),f.y);}
vec3 sunlight(vec3 base){vec3 n=normalize(vNorm),L=normalize(uSunDir);return base*ozLight(n,max(dot(n,L),0.),atSky(vWorld,L),1.);}
vec3 addFog(vec3 c){vec3 r=vWorld-uCamera;float dist=length(r);float a=1.-exp(-pow(dist/max(uFog,1.),1.8));return mix(c,atHaze(r/max(dist,1e-3),uFogColor,uFogSun,uSunDir),clamp(a,0.,.93));}
`;
const terrainV=`#version 300 es
in vec3 aPos;in vec3 aNorm;in vec2 aBiome;
uniform mat4 uProjection;uniform mat4 uView;
out vec3 vWorld;out vec3 vNorm;out vec2 vBiome;
void main(){vWorld=aPos;vNorm=aNorm;vBiome=aBiome;gl_Position=uProjection*uView*vec4(aPos,1.);}`;
const terrainF=`#version 300 es
${commonFrag}
in vec2 vBiome;
uniform float uTime;uniform int uKind;uniform int uHydro;uniform float uWeiThr;uniform vec3 uSky;uniform float uAlpha;
uniform vec3 uGridOnly; // the Scene Editor's "Grid only" ground (sceneeditor.js): on, minor and major spacing (m): a neutral surface ruled in a grid
uniform float uGridLines; // the Scene Editor's "Show grid" (sceneeditor.js): the same lines ruled over whatever surface the ground has
uniform vec4 uAtGrid; // the atmosphere's neon ground grid (atmosphere-studio.js, Synthwave): rgb colour × strength, w spacing (m)
uniform float uContour;uniform float uCIndex;uniform float uCWidth;uniform float uCIdxScale;uniform float uCAlpha;uniform vec3 uCColor;
uniform vec3 uWeiCol[4];uniform float uWeiCont;uniform float uWeiAlpha;
uniform highp sampler2DArray uGround;uniform float uGroundTex;uniform float uBare;uniform sampler2D uCover;uniform float uCoverOn;uniform vec2 uExtent;uniform float uVE;uniform float uZRef;uniform float uGreen;uniform vec4 uAvatar;
uniform float uTexScale;uniform float uTexContrast;uniform sampler2D uLand;uniform sampler2D uLandB;uniform sampler2D uLandC;uniform sampler2D uLandD;uniform sampler2D uLandE;uniform float uLandOn;uniform sampler2D uStand;uniform float uStandOn;uniform vec4 uCar;uniform vec4 uCarAxes;uniform vec4 uBrush;uniform vec2 uBrushShape;uniform vec3 uBrushCol;uniform sampler2D uEarth;uniform vec4 uEarthOn;uniform sampler2D uGrassMap;uniform vec4 uGrassOn;uniform sampler2D uFloorA;uniform sampler2D uFloorB;uniform vec4 uFloorOn;uniform vec4 uLineCol;uniform vec4 uElev;uniform vec3 uElevCol[5];uniform sampler2D uDtw;uniform vec4 uDtwOn;uniform vec3 uDtwCol[5];uniform vec4 uHill;uniform vec3 uHillDir;uniform vec4 uFarCan;
${OzoneMidground.GLSL}
vec3 ramp5(vec3 r[5],float t){float x=clamp(t,0.,1.)*4.,i=floor(min(x,3.));float f=x-i;int k=int(i);return mix(r[k],r[k+1],f);}
// THE GROUND'S PHOTOGRAPHS (2.3). main() says what lies on the ground from the top down: each soil() takes its share of what is
// still uncovered (gR) and hands the rest on to what is beneath, so nothing hidden is ever looked up. soilMix() then reads the
// photographs that do show — two or three as a rule, where every candidate used to be read — each laid on in two directions so no
// repeat is seen, and where two meet the one that stands higher wins, stone by stone, as in City and Planet (naturekit.js GROUND).
uniform highp sampler2DArray uGroundN;uniform float uReliefOn;uniform vec3 uGroundAvg[16];
const vec3 LUMA=vec3(.3,.59,.11);
vec3 gT[16];vec3 gD[16];float gW[16];vec3 gK;float gKW,gR,gA; // per photograph: tint, tint on its brightness alone, share; flat colours; what is left; a group's share
void soilStart(){for(int i=0;i<16;i++){gT[i]=vec3(0.);gD[i]=vec3(0.);gW[i]=0.;}gK=vec3(0.);gKW=0.;gR=1.;gA=0.;}
void part(int l,vec3 tint,float sat,float share){float a=gA*clamp(share,0.,1.);if(a<.002)return;gT[l]+=tint*(a*sat);gD[l]+=tint*(a*(1.-sat));gW[l]+=a;}
void partK(vec3 col,float share){float a=gA*clamp(share,0.,1.);gK+=col*a;gKW+=a;}
void group(float a){gA=gR*clamp(a,0.,1.);gR-=gA;}
void soil(int l,vec3 tint,float sat,float a){group(a);part(l,tint,sat,1.);}
void soilK(vec3 col,float a){group(a);partK(col,1.);}
// …and under the green cover (uGreen): the photograph's own detail, its colour drawn toward living green by g.
void partG(int l,vec3 tint,float sat,float share,vec3 lush,float g){float a=gA*clamp(share,0.,1.);if(a<.002)return;gT[l]+=tint*(a*sat*(1.-g));
  gD[l]+=tint*(a*(1.-sat)*(1.-g))+lush*(a*g*dot(tint,LUMA)*(.768+.189/max(dot(uGroundAvg[l],LUMA),.05)));gW[l]+=a;}
vec4 gPic(highp sampler2DArray t,vec2 u,vec2 dx,vec2 dy,float l,float m){const mat2 R=mat2(.73,.56,-.56,.73);
  return mix(textureGrad(t,vec3(u,l),dx,dy),textureGrad(t,vec3(R*u*.83+vec2(.38,.74),l),R*dx*.83,R*dy*.83),m);}
// rel: the relief's lean (x, z), ao its hollows; both 0/1 where there is none. sunHole: the sun that gets down between the stones.
float sunHole=1.;
${OzoneNature.STONES}
vec3 soilMix(vec2 p,float farT,float m,float grainN,out vec2 rel,out float ao){
  vec2 uv=p/uTexScale,dx=dFdx(uv),dy=dFdy(uv);float fp=length(max(abs(dx),abs(dy)))*uTexScale,near=1.-smoothstep(.06,.34,fp),ct=uTexContrast*(1.-.7*farT);
  vec3 C[16];float B[16];float top=gKW*.5+.2,sum=0.;rel=vec2(0.);ao=1.;
  // Gravel close by is walked through, stone by stone (naturekit.js STONES).
  float stony=uReliefOn>.5&&gW[6]>.25?(1.-smoothstep(.004,.014,fp))*smoothstep(.25,.6,gW[6]):0.;sunHole=1.;
  if(stony>0.){vec3 q=stoneWalk(uGround,6.,uv,dx,dy,1./uTexScale,normalize(uCamera-vWorld),normalize(uSunDir),.035,stony);uv=q.xy;sunHole=q.z;}
  for(int i=0;i<16;i++){B[i]=-9.;if(gW[i]<.03)continue;vec3 av=uGroundAvg[i],c=av*mix(.8,1.2,grainN);
    if(uGroundTex>.5){c=gPic(uGround,uv,dx,dy,float(i),m).rgb;c=max(av+(c-av)*ct,0.);}
    float y=dot(c,LUMA);C[i]=(c*gT[i]+y*gD[i])/gW[i];B[i]=gW[i]+.5*clamp(.5+.8*(y/max(dot(av,LUMA),.02)-1.),0.,1.)*smoothstep(0.,.15,gW[i])*near;top=max(top,B[i]);}
  vec3 c=vec3(0.);float o=0.;
  for(int i=0;i<16;i++){if(B[i]<0.)continue;float b=mix(gW[i],max(0.,B[i]-top+.24),near);if(b<=0.)continue;sum+=b;c+=b*C[i];
    if(near>0.&&uReliefOn>.5){vec4 t=gPic(uGroundN,uv,dx,dy,float(i),m);rel+=b*(t.xy*2.-1.);o+=b*t.w;}else o+=b;}
  if(gKW>.002){float b=mix(gKW,max(0.,gKW*1.5+.24-top+.2),near);sum+=b;c+=b*gK/gKW;o+=b;}
  sum=max(sum,1e-4);rel*=near/sum;ao=mix(1.,o/sum,near);return c/sum;}
vec3 facePic(vec2 u,vec2 dx,vec2 dy,float farT){vec3 av=uGroundAvg[15];if(uGroundTex<.5)return av;float k=1./uTexScale;return av+(textureGrad(uGround,vec3(u*k,15.),dx*k,dy*k).rgb-av)*uTexContrast*(1.-.7*farT);}
float fbm3(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*groundNoise(p);p=p*2.07+vec2(17.3,9.1);a*=.5;}return s/.875;}
vec3 lit(vec3 base,vec3 n,float ao){vec3 L=normalize(uSunDir);return base*ozLight(n,max(dot(n,L),0.),sunShadow(vWorld,.0012)*atSky(vWorld,L)*sunHole,ao);}
vec3 lit(vec3 base,vec3 n){return lit(base,n,1.);}
float ripple(vec2 p,float t){float far=smoothstep(30.,160.,length(vWorld-uCamera));return groundNoise(p*.55+vec2(t*.21,t*.13))*.55+mix(groundNoise(p*1.9-vec2(t*.33,-t*.27)),.5,far)*.3+mix(groundNoise(p*5.1+vec2(-t*.5,t*.4)),.5,smoothstep(12.,60.,length(vWorld-uCamera)))*.15;}
void main(){
  vec3 c;vec3 V=normalize(uCamera-vWorld),L=normalize(uSunDir);float dist=length(vWorld-uCamera);
  if(uKind==1){
    // Water: animated ripple normals, a depth-toned body colour, sky reflection by Fresnel and a sun glint.
    float o=vBiome.x,ty=vBiome.y; // ty: 0 modelled channel (o = Strahler order), 1 mapped waterbody, 2 mapped watercourse, 3 detected open water
    vec2 p=vWorld.xz;float e=.3,r0=ripple(p,uTime),rx=ripple(p+vec2(e,0.),uTime),rz=ripple(p+vec2(0.,e),uTime);
    float chop=(ty<.5||(ty>1.5&&ty<2.5)?1.5:.8)*(1.-.85*smoothstep(40.,260.,dist));vec3 n=normalize(vec3((r0-rx)*chop,1.,(r0-rz)*chop));
    if(uHydro==1){c=ty>2.5?vec3(.45,.72,.86):ty>1.5?vec3(.04,.13,.42):ty>.5?vec3(.09,.30,.66):o<1.5?vec3(.55,.90,.93):o<2.5?vec3(.25,.76,.86):o<3.5?vec3(.10,.58,.76):vec3(.04,.42,.62);c=lit(c*mix(.9,1.1,r0),n);}
    else{vec3 deep=vec3(.03,.105,.13),shallow=vec3(.10,.27,.26);
      if(uHydro==0){if(ty>1.5&&ty<2.5)deep*=vec3(.8,.9,1.25);else if(ty<.5){deep=mix(deep,vec3(.16,.22,.17),.55);shallow=vec3(.25,.36,.30);}}
      c=lit(mix(deep,shallow,smoothstep(.3,.75,mix(r0,.5,smoothstep(60.,300.,dist)))),n)*1.15;
      float fres=.05+.95*pow(1.-max(dot(V,n),0.),4.);c=mix(c,uSky,clamp(fres,0.,.85));
      c+=vec3(1.,.93,.78)*pow(max(dot(reflect(-L,n),V),0.),160.)*1.1+vec3(1.,.95,.85)*pow(max(dot(reflect(-L,n),V),0.),18.)*.06;}}
  else if(uKind==3){c=uLineCol.a>.5?uLineCol.rgb:uHydro==1?vec3(1.,.25,.55):vec3(1.,.88,.42);}
  else if(uKind==2){float n=groundNoise(vWorld.xz*.6);c=lit(mix(vec3(.23,.21,.14),vec3(.35,.29,.19),n),normalize(vNorm));}
  else{
    // Ground: leaf litter, moss and grass in patches at three scales, bedrock on steep ground, peat and sphagnum
    // where wet, and a fine bump for near-field relief.
    vec2 p=vWorld.xz;float wet=vBiome.x,rock=vBiome.y,near=1.-smoothstep(10.,75.,dist);
    float mid=1.-smoothstep(45.,240.,dist);float nL=fbm3(p*.04),nM=mix(.5,fbm3(p*.31+11.3),.35+.65*mid),nF=mix(.5,fbm3(p*2.6),mid);
    float farT=smoothstep(30.,160.,dist);bool ph=uGroundTex>.5,plain=uBare>.5||uGridOnly.x>.5;float w=0.,relAO=1.;vec2 rel=vec2(0.);c=vec3(.5);
    if(!plain){soilStart();vec2 lu=p/uExtent+.5;const vec3 ONE=vec3(1.);
    vec4 cov=vec4(.6,.2,0.,.43);float canopy=.6;if(uCoverOn>.5){cov=texture(uCover,lu);canopy=cov.r;}
    // ---- wet ground
    float rockA=smoothstep(.34,.8,rock)*.82;
    if(uHydro<0)soilK(vec3(.15,.24,.19),wet*.47);
    else if(uHydro==0){w=smoothstep(uWeiThr-.12,uWeiThr+.15,wet);
      if(w>.003){float pool=smoothstep(.58,.78,nM*.55+nF*.5)*smoothstep(.6,.9,wet),sw=uCoverOn>.5?smoothstep(.35,.8,canopy):0.;
        // Wet AND open is bog or fen (sphagnum, pools); wet under canopy is swamp floor — dark, mucky litter rather than moss lawn.
        group(w*.9);part(4,ONE*1.05,1.,sw*(.5-.5*nM));part(0,vec3(.47,.5,.5),.62,sw*(.5+.5*nM));part(4,ONE*.68,1.,(1.-sw)*pool);
        part(1,vec3(1.12,.92,.62),1.,(1.-sw)*(1.-pool)*.65);partK(mix(mix(vec3(.33,.31,.12),vec3(.47,.25,.15),nM),vec3(.25,.35,.13),nF*.75),(1.-sw)*(1.-pool)*.35);w*=.35+.65*pool;}}
    float under=gR; // what the wet leaves: the rock is under it
    // ---- rock, and the stony brown about it
    group(rockA);{float li=smoothstep(.55,.8,nL)*.35;part(3,ONE,1.,1.-li);partK(vec3(.36,.42,.26),li);}
    soilK(vec3(.31,.26,.19),rock*.45);
    // ---- painted grass (grass.js): the ground under it takes the grass's colour — darker near, where it is the shade between blades
    if(uGrassOn.x>.5){vec4 gm=texture(uGrassMap,lu);float ga=gm.a*uGrassOn.y;
      if(ga>.004){vec3 gc=gm.rgb/max(gm.a,.004);float grain=mix(1.,mix(.68,1.25,groundNoise(p*11.)*.6+groundNoise(p*29.)*.4),near*(1.-smoothstep(.02,.08,length(fwidth(p)))));
        soilK(gc*mix(1.,.78,1.-smoothstep(4.,40.,dist))*mix(.86,1.12,nM)*grain,clamp(ga*1.15,0.,.95));}}
    // ---- the forest floor (groundcover.js): what the trees, the wood and the water above and around a point make of its floor —
    // needle litter, leaf litter, damp fern ground, moss — and grit where it wears at a trail or road edge. A: the four shares;
    // B: how much this is forest floor, the shoulder (0 on a trail's bed), wood, wetness. Cells it cannot be floor are all zero.
    vec4 fa=vec4(0.),fb=vec4(0.);float fs=0.;
    if(uFloorOn.x>.5||uFloorOn.y>.5){fa=texture(uFloorA,lu);fb=texture(uFloorB,lu);fs=fa.r+fa.g+fa.b+fa.a;
      if(uFloorOn.x>.5&&fs>.25){soil(6,vec3(.80,.74,.64)*mix(.85,1.1,nF),1.,(1.-smoothstep(.12,.86,fb.g))*.8);
        vec3 lt=vec3(.88,.82,.72)*mix(ONE,vec3(1.12,.9,.62),uFloorOn.w*.5);group(fb.r*uFloorOn.z);
        part(5,vec3(.62,.50,.40),.62,fa.r/fs);part(0,lt,.5,fa.g/fs);part(0,lt*.62,.5,fa.b/fs*.55);part(1,vec3(.6,.72,.5),1.,fa.b/fs*.45);part(1,vec3(.74,.94,.6)*mix(.86,1.18,nM),1.,fa.a/fs);}}
    // THE MID-GROUND (midground.js, shared with the planet's ground): what grows here, as shares [herb, shrub, lichen, forest
    // floor]. Without a land model: open ground is herb, ground under canopy is forest floor. With one: by its classes.
    float mgCan=smoothstep(.15,.7,canopy);vec4 mgSh=vec4((1.-mgCan)*.9,0.,0.,mgCan*.6);
    if(uLandOn>.5){
      // GIS land model (layers.js, gis.js): each land class has its own ground. Forest floors are needle litter under conifers
      // (dark, red-brown, mossy where damp) and leaf litter under hardwoods, split by the stand's conifer share; fields and
      // meadows are grass; blueberry barrens red-brown heath over rock; harvests slash; bogs peat and sphagnum; urban land grey
      // hardstanding with lawn; unpaved roads, shores and beaches gravel; paved roads asphalt.
      vec4 A=texture(uLand,lu),B=texture(uLandB,lu),C=texture(uLandC,lu),Dl=texture(uLandD,lu),El=texture(uLandE,lu);float fl=B.b+B.a;
      vec3 lawn=mix(ONE,vec3(.95,1.08,.82),uGreen*.6);
      // The far canopy. Where the vegetation is streamed round the viewer (vegapp.js), no tree stands beyond its reach: there the
      // forest's ground is drawn as its canopy seen from far off — crowns as mottled greens, darker where it is conifer — coming
      // in over the last part of the reach, so the forest does not end at a line. uFarCan: centre x, z, from, to (m).
      if(uFarCan.w>0.&&fl>.02){float k=smoothstep(uFarCan.z,uFarCan.w,length(p-uFarCan.xy))*clamp(fl*1.6,0.,1.);
        if(k>0.){float cr=groundNoise(p*.21),cl=groundNoise(p*.047+9.),gap=smoothstep(.2,.42,groundNoise(p*.09+31.));
          soilK(mix(vec3(.17,.27,.08),vec3(.075,.14,.08),B.b/fl)*(.62+.6*cr)*(.82+.36*cl),k*(.55+.4*gap));}}
      // Farmland (paint.js, 1.88): C.a green crop drills (under .7 close rows 76 cm apart, over it wide rows 2.6 m apart, as vines),
      // E.a tilled soil in furrows. Both run north–south, as grass.js's crop grasses do; finer than a pixel they fade to their mean.
      if(C.a>.02){float wide=step(.7,C.a),sp=mix(.76,2.6,wide),hw=mix(.2,.45,wide),fx=abs(fract(p.x/sp)-.5)*sp,fpx=fwidth(p.x)*1.2;
        float row=1.-smoothstep(hw-fpx,hw+fpx,fx),aa=1.-smoothstep(.15,.5,fwidth(p.x/sp)),cv=mix(hw*2./sp,row,aa);
        soil(2,mix(vec3(.62,.95,.46),vec3(.52,.78,.42),wide)*mix(.85,1.12,nF),1.,cv*clamp(C.a*2.5,0.,1.)*.92);}
      if(El.a>.02){float rid=.5+.5*cos(fract(p.x/.76)*6.2832),aa=1.-smoothstep(.25,.6,fwidth(p.x/.76));
        soil(4,vec3(1.08,.86,.64)*mix(ONE,vec3(.8,.76,.72),smoothstep(.45,.8,nM)*.5)*mix(1.,.7+.44*rid,aa),1.,El.a*.95);}
      // Painted biomes' own surfaces (paint.js): D = sand · cobble · lichen · burnt; E = mud · wildflowers · salt-marsh grass.
      if(El.g>.02&&near>0.){vec2 q=p*7.,cq=floor(q);float hs=rand2(cq+.7),pick=rand2(cq+3.3);vec2 o=vec2(rand2(cq+5.1),rand2(cq+9.2))*.6+.2;
        soilK(pick<.3?vec3(.95,.86,.18):pick<.55?vec3(.92,.92,.96):pick<.8?vec3(.62,.36,.78):vec3(.9,.42,.58),step(.55,hs)*(1.-smoothstep(.07,.16,length(fract(q)-o)))*near*El.g);}
      soil(13,ONE*.86,1.,Dl.a*.95);soil(14,mix(vec3(.9,.92,.86),ONE,smoothstep(.3,.7,nM)),1.,Dl.b*.94);soil(12,ONE,1.,Dl.g*.95);
      soil(11,mix(ONE,vec3(.86,.84,.82),smoothstep(.45,.75,nM)*.5),1.,Dl.r*.95);
      group(El.b*.9);{float k=.25+.3*nF;part(8,lawn*vec3(1.05,.95,.72),1.,1.-k);part(4,ONE*.86,1.,k);}
      soil(4,vec3(.82,.84,.86)*mix(ONE,vec3(1.1,1.1,1.15),smoothstep(.5,.8,nM)*.4),1.,El.r*.92);
      soil(7,ONE,1.,B.r*.96);soil(6,ONE*.94,1.,B.g*.94);
      group(C.b*.93);{float k=smoothstep(.46,.62,nM)*.7;part(10,vec3(.97,.99,1.04),.35,1.-k);part(8,lawn,1.,k);}
      group(A.a*.8);{float k=.25+.3*nF;part(0,vec3(.80,.70,.58),1.,1.-k);part(4,ONE*.82,1.,k);}
      group(A.r*.82);{float k=.35+.35*nM;part(1,vec3(1.12,.95,.66),1.,1.-k);part(4,ONE*.78,1.,k);}
      soil(3,vec3(1.04,1.,.94),1.,A.g*.85);soil(9,vec3(.92,.70,.60)*mix(ONE,vec3(1.06,.74,.68),smoothstep(.4,.8,nM)*.55),1.,C.r*.92);
      group(C.g*.88);{float k=.42+.3*nF;part(8,lawn*.82,1.,1.-k);part(0,ONE*.84,1.,k);}
      group(A.b*.9);{float k=.22+.3*nM;part(8,lawn,1.,1.-k);part(2,ONE,1.,k);}
      // Litter is dull: the photos' oranges are held back (the warm sun adds its own), and both floors carry moss in patches.
      if(fl>.02){group(clamp(fl,0.,1.)*.9);float cn=B.b/fl,m1=smoothstep(.55,.8,nM)*.42,m2=smoothstep(.62,.85,nM)*.22;
        part(5,vec3(.62,.50,.40),.62,cn*(1.-m1));part(0,vec3(.88,.82,.72),.5,(1.-cn)*(1.-m2));part(1,vec3(.74,.94,.6),1.,cn*m1+(1.-cn)*m2);}
      {float known=clamp(A.r+A.g+A.b+A.a+B.r+B.g+B.b+B.a+C.r+C.g+C.b+C.a+Dl.r+Dl.g+Dl.b+Dl.a+El.r+El.g+El.b+El.a,0.,1.); // fields, brush, wildflowers and salt marsh are herb; barrens, brush and bog are shrub; lichen; the forest floors
        mgSh=mix(mgSh,vec4(A.b+.5*C.g+El.b+El.g+.3*A.a+.4*C.a,C.r+.5*C.g+.5*A.r,Dl.b,fl*.6),known);}}
    // ---- and beneath it all, where no layer says otherwise: leaf litter and moss under tree canopy, grass and low growth in the
    // open, stony soil where the ground returns are bright and nothing grows, a plain hard surface under building footprints. How
    // green the open ground is (and, less so, the forest floor) is uGreen: living cover rather than litter and soil.
    if(gR>.004){float openG=uCoverOn>.5?1.-.6*smoothstep(.15,.7,canopy):.8,g=clamp(uGreen*openG*(.82+.3*(nL-.5)),0.,1.);
      vec3 lush=mix(vec3(.50,.98,.26),vec3(.66,1.,.34),nM);float ms=smoothstep(.34,.58,nL*.55+nM*.5),open=smoothstep(.52,.72,fbm3(p*.017+40.))*.65;
      const vec3 LT=vec3(.86,.9,.9),MT=vec3(.85,1.,.8);
      if(uCoverOn>.5){float bareG=(1.-smoothstep(.05,.35,canopy))*(1.-smoothstep(.05,.4,cov.g))*smoothstep(.5,.78,cov.a);
        soilK(mix(vec3(.40,.39,.39)*mix(.85,1.1,nM),lush*.37,g),smoothstep(.25,.6,cov.b));group(bareG*.85);partG(3,vec3(1.05,1.,.94)*mix(.9,1.25,cov.a),1.,1.,lush,g);
        open=1.-smoothstep(.15,.7,canopy);group(open);partG(2,mix(ONE,vec3(.92,1.,.85),cov.g),1.,1.-.35*cov.g,lush,g);partG(1,MT*vec3(.92,1.,.85),1.,.35*cov.g,lush,g);}
      else{group(open);partG(2,ONE,1.,1.,lush,g);}
      group(1.);partG(0,LT,.62,1.-ms,lush,g);partG(1,MT,1.,ms,lush,g);}
    c=soilMix(p,farT,smoothstep(.35,.65,groundNoise(p*.23+5.)),nF,rel,relAO);
    if(uFloorOn.y>.5){float open=step(.25,fs); // the substrate field shown: amber needle litter, tan leaf litter, blue damp fern ground, green moss; wood dark green
      vec3 ov=(vec3(.92,.58,.12)*fa.r+vec3(.80,.70,.48)*fa.g+vec3(.22,.48,.92)*fa.b+vec3(.24,.74,.24)*fa.a)/max(fs,.01);
      c=mix(c,ov,open*(.25+.6*fb.r));c=mix(c,vec3(.10,.30,.10),open*fb.b*.6);}
    {vec3 wx=dFdx(vWorld),wy=dFdy(vWorld);float fpM=max(length(wx),length(wy)),det=1.;
      if(ph&&dist>8.){vec2 u8=p/(uTexScale*8.),u20=p/(uTexScale*20.); // the grain of real growth: the grass and heath photographs laid on many times their size
        det=mix(1.,dot(textureGrad(uGround,vec3(u8,2.),wx.xz/(uTexScale*8.),wy.xz/(uTexScale*8.)).rgb,LUMA)/max(dot(uGroundAvg[2],LUMA),1e-3),.85*(.5+.5*farT))*mix(1.,dot(textureGrad(uGround,vec3(u20,9.),wx.xz/(uTexScale*20.),wy.xz/(uTexScale*20.)).rgb,LUMA)/max(dot(uGroundAvg[9],LUMA),1e-3),.7);det=mix(1.,clamp(det,.35,2.),smoothstep(8.,20.,dist));}
      c=mgCover(c,vec3(p.x,0.,p.y),fpM,mgSh*(1.-.7*smoothstep(.34,.8,rock)),1.,1.-farT,det); // drifts, shrub clumps, heath and lichen over tussocks, beyond the blades and the photographs
      vec3 fn=normalize(vNorm);
      // a rock FACE: ground steep enough that a picture laid flat would smear down it takes a photograph of a face,
      // laid on from the two sides (weighted by which way the face looks) so its cracks and ledges keep their shape
      float face=rockA*under*smoothstep(.3,.6,rock)*smoothstep(.9,.72,fn.y);
      if(face>.01){vec2 fw=abs(fn.xz)/max(abs(fn.x)+abs(fn.z),1e-4);c=mix(c,(facePic(vWorld.zy,wx.zy,wy.zy,farT)*fw.x+facePic(vWorld.xy,wx.xy,wy.xy,farT)*fw.y)*mix(.82,1.12,nM),face);}
      float st=mgSteep(1.-fn.y);if(st>0.){float gy=1.-mgGully(vec3(p.x,0.,p.y),fpM)*1.1*st;c*=mix(1.,gy,mix(.3,1.,rockA*under));}} // gullies down steep ground: darker beds, lighter ribs (midground.js, as on the planet)
    }
    c*=mix(.86,1.14,nL);
    if(uStandOn>.5){vec4 sc=texture(uStand,p/uExtent+.5);c=mix(c,sc.rgb,sc.a);} // Stands view (layers.js): the forest inventory draped on the ground
    if(uHydro==1&&wet>=.25){vec3 cls;
      if(uWeiCont>.5){float t=clamp((wet-.25)/.75,0.,1.)*3.;int i=int(min(floor(t),2.));cls=mix(uWeiCol[i],uWeiCol[i+1],t-float(i));}
      else cls=wet>=.85?uWeiCol[3]:wet>=.65?uWeiCol[2]:wet>=.45?uWeiCol[1]:uWeiCol[0];
      c=mix(c,cls,uWeiAlpha);}
    float ao=mix(1.,length(vNorm),uBare>.5?1.:.55);vec3 n=normalize(vNorm);
    if(uBare>.5||uGridOnly.x>.5){
      // Bare earth (and the grid-only ground): no ground cover, a neutral surface lit from the sun plus two fill directions, so relief reads from every side.
      c=vec3(.74,.72,.67);if(uHydro==1&&wet>=.25){vec3 cls=wet>=.85?uWeiCol[3]:wet>=.65?uWeiCol[2]:wet>=.45?uWeiCol[1]:uWeiCol[0];c=mix(c,cls,uWeiAlpha);}
      float f1=max(dot(n,normalize(vec3(-.6,.55,-.6))),0.),f2=max(dot(n,normalize(vec3(.7,.5,.5))),0.);c=lit(c,n)*.8+c*(.16*f1+.10*f2);c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),.7);w=0.;}
    else{
    // Relief: the photographs' own (soilMix); without them a 0.4 m noise, faded by the ground's size on screen, since finer than a pixel it aliases.
    float bumpK=ph&&uReliefOn>.5?0.:near*(1.-smoothstep(.12,.45,length(fwidth(p))*2.6));
    if(bumpK>0.){float e=.22,h0=fbm3(p*2.6),hx=fbm3((p+vec2(e,0.))*2.6),hz=fbm3((p+vec2(0.,e))*2.6);n=normalize(n+vec3(h0-hx,0.,h0-hz)*1.6*bumpK*(1.-.7*w));}
    n=normalize(n+vec3(rel.x,0.,rel.y)*1.15*(1.-.7*w));
    c=lit(c,n,relAO*ao);ao=mix(1.,ao,.35);}
    c*=ao;
    if(uAvatar.w>.5){ // the walking figure's shadow: a soft streak away from the sun and a darker patch under the feet
      vec2 q=p-uAvatar.xz,sd=-L.xz/max(L.y,.12)*1.75;float t=clamp(dot(q,sd)/max(dot(sd,sd),1e-4),0.,1.),dl=length(q-sd*t);
      float streak=(1.-smoothstep(.10,.34+.25*t,dl))*uSunPower*.5*(1.-.4*t),contact=(1.-smoothstep(.08,.45,length(q)))*.35;
      c*=1.-max(streak,contact)*(1.-smoothstep(.3,1.5,abs(vWorld.y-uAvatar.y)));}
    if(uCar.w>.5){ // the vehicle's shadow (drive.js): dark under the body, and its outline thrown along the ground away from the sun
      vec2 q=p-uCar.xz,cf=uCarAxes.xy,cr=vec2(-cf.y,cf.x),sd=-L.xz/max(L.y,.16)*1.45;float thrown=0.;
      for(int i=0;i<5;i++){float t=float(i)/4.;vec2 qq=q-sd*t,a=abs(vec2(dot(qq,cr),dot(qq,cf)))-uCarAxes.zw*(1.-.14*t);float dd=length(max(a,0.))+min(max(a.x,a.y),0.);thrown=max(thrown,(1.-smoothstep(-.05,.28+.35*t,dd))*(1.-.3*t));}
      vec2 a0=abs(vec2(dot(q,cr),dot(q,cf)))-uCarAxes.zw;float under=1.-smoothstep(-.55,.2,length(max(a0,0.))+min(max(a0.x,a0.y),0.));
      c*=1.-max(thrown*.52*uSunPower*mix(.2,1.,sunShadow(vWorld,.0012)),under*.5)*(1.-smoothstep(.6,2.6,abs(vWorld.y-uCar.y)));}
    c+=vec3(.75,.8,.72)*pow(max(dot(reflect(-L,n),V),0.),50.)*.45*w;                             // wet sheen
    if(uElev.x>0.){ // display.js: the elevation surface in a colour ramp (true elevation, whatever the exaggeration), lit by the sun
      float et=((uZRef+(vWorld.y-uZRef)/uVE)-uElev.y)/max(uElev.z-uElev.y,.01);if(uElev.w>1.5)et=(floor(clamp(et,0.,.9999)*uElev.w)+.5)/uElev.w;
      c=mix(c,ramp5(uElevCol,et)*(.48+.62*max(dot(n,L),0.)),uElev.x);}
    if(uDtwOn.x>0.){ // display.js: modelled depth to water from the first hydrology run on the source (m; < 0 = none)
      float dd=texture(uDtw,p/uExtent+.5).r;
      if(dd>=0.&&dd<uDtwOn.y){float dt=dd/uDtwOn.y;if(uDtwOn.z>1.5)dt=(floor(min(dt,.9999)*uDtwOn.z)+.5)/uDtwOn.z;
        vec3 dc=ramp5(uDtwCol,dt);float edge=uDtwOn.z>1.5?1.:1.-smoothstep(.8,1.,dt);
        if(uDtwOn.z>1.5){float df=dd/uDtwOn.y*uDtwOn.z,dw=fwidth(df);dc=mix(dc,vec3(.03,.05,.08),(1.-smoothstep(.5,1.5,abs(fract(df-.5)-.5)/max(dw,1e-5)))*.55*(1.-smoothstep(.3,.6,dw)));}
        c=mix(c,dc*(.7+.3*max(dot(n,L),0.)),uDtwOn.x*edge);}}
    if(uEarthOn.x>.5){ // earthworks (earthworks.js): design minus source, metres — cut warm, fill cool, deeper is darker; a line every lift
      float ez=texture(uEarth,p/uExtent+.5).r,ea=abs(ez);
      if(ea>.02){vec3 ec=ez<0.?mix(vec3(.98,.62,.36),vec3(.55,.09,.08),clamp(ea/uEarthOn.w,0.,1.)):mix(vec3(.50,.80,.96),vec3(.08,.20,.62),clamp(ea/uEarthOn.w,0.,1.));
        if(uEarthOn.y>0.){float ef=ea/uEarthOn.y,ew=fwidth(ef);ec=mix(ec,vec3(.04,.05,.06),(1.-smoothstep(.6,1.6,abs(fract(ef-.5)-.5)/max(ew,1e-5)))*.7*(1.-smoothstep(.3,.6,ew)));}
        c=mix(c,ec*(.55+.45*max(dot(n,L),0.)),uEarthOn.z*smoothstep(.02,.07,ea));}}
    if(uBrush.w>.5){ // the brush (paint.js): its outline on the ground in its own shape (round, square, diamond), a faint wash inside it, and a thin line round its hard core
      vec2 bq=abs(p-uBrush.xy);float bd=uBrushShape.x<.5?length(bq):uBrushShape.x<1.5?max(bq.x,bq.y):bq.x+bq.y,bw=max(fwidth(bd)*1.6,.06);c=mix(c,uBrushCol,(1.-smoothstep(0.,bw,abs(bd-uBrush.z)))*.95+(1.-smoothstep(uBrush.z-bw,uBrush.z,bd))*.16);
      if(uBrushShape.y<.97)c=mix(c,uBrushCol,(1.-smoothstep(0.,bw*.7,abs(bd-uBrush.z*uBrushShape.y)))*.45);
      c=mix(c,vec3(1.),(1.-smoothstep(0.,bw,abs(bd-uBrush.z-bw*1.6)))*.5);}
    if(uContour>0.){float f=(uZRef+(vWorld.y-uZRef)/uVE)/uContour,fw=fwidth(f),d=abs(fract(f-.5)-.5)/max(fw,1e-5);
      float line=(1.-smoothstep(uCWidth-.5,uCWidth+.5,d))*(1.-smoothstep(.25,.5,fw));
      if(uCIndex>0.){float fi=f/uCIndex,wi=fwidth(fi),di=abs(fract(fi-.5)-.5)/max(wi,1e-5),hw=uCWidth*uCIdxScale;line=max(line,(1.-smoothstep(hw-.5,hw+.5,di))*(1.-smoothstep(.3,.6,wi)));}
      c=mix(c,uCColor,line*uCAlpha);}
  }
  if(uKind==0&&(uGridOnly.x>.5||uGridLines>.5)){ // grid only (or Show grid over any surface): thin lines every minor spacing, stronger every major, each fading where it is finer than a pixel
    vec2 gm=vWorld.xz/uGridOnly.y,wm=fwidth(gm),am=abs(fract(gm-.5)-.5)/max(wm,vec2(1e-4));float lm=(1.-min(min(am.x,am.y),1.))*(1.-smoothstep(.12,.4,max(wm.x,wm.y)));
    vec2 gM=vWorld.xz/uGridOnly.z,wM=fwidth(gM),aM=abs(fract(gM-.5)-.5)/max(wM,vec2(1e-4));float lM=(1.-min(min(aM.x,aM.y)/1.6,1.))*(1.-smoothstep(.15,.5,max(wM.x,wM.y)));
    c=mix(c,vec3(.20,.24,.23),max(lm*.38,lM*.75));}
  if(uKind==0&&uAtGrid.w>0.){vec2 g=vWorld.xz/uAtGrid.w,gw=fwidth(g),ga=abs(fract(g-.5)-.5)/max(gw,1e-4);c+=uAtGrid.rgb*(1.-min(min(ga.x,ga.y),1.))*(1.-smoothstep(.15,.5,max(gw.x,gw.y)));}
  if(uKind==0&&uHill.x>.5){ // display.js: a crisp analytical hillshade — the facet's own normal (no smoothing, no texture), one light, no haze
    vec3 fn=normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(fn.y<0.)fn=-fn;fn=normalize(vec3(fn.x*uHill.y,fn.y,fn.z*uHill.y));
    float hs=max(dot(fn,uHillDir),0.);c=vec3(pow(hs,uHill.z))*mix(vec3(1.),c/max(max(c.r,max(c.g,c.b)),.001),uHill.w);}
  else c=addFog(c);
  frag=vec4(c,uKind==3?uAlpha:1.);
}`;
const vegetationV=`#version 300 es
in vec3 aPos;in vec3 aNorm;in vec2 aUV;in float aPart;in float aAO;
in vec4 iLocation;in vec4 iExtra;
uniform mat4 uProjection;uniform mat4 uView;uniform float uTime;uniform vec3 uCamera;
uniform vec3 uWind;uniform float uFade;uniform float uGirth;uniform vec3 uTintA;uniform vec3 uTintB;
out vec3 vWorld;out vec3 vNorm;out vec2 vUV;out float vPart;out float vAO;out vec3 vTint;out float vSc;
void main(){
 float r=iExtra.x,co=cos(r),si=sin(r),sc=iLocation.w;
 // No two crowns the same width, and none perfectly round: each instance is stretched a little differently along its two horizontal axes.
 vec2 w=vec2(.82+.36*fract(iExtra.z*5.3+.13),.82+.36*fract(iExtra.z*9.7+.61));
 if(uFade>0.)sc*=1.-smoothstep(uFade*.72,uFade,length(iLocation.xyz-uCamera));
 // Stem girth: bark close to the stem axis is scaled radially, so trees of one model and height differ in diameter.
 vec3 ap=aPos;if(aPart<1.5&&uGirth>0.){float g=mix(1.-.3*uGirth,1.+.55*uGirth,fract(iExtra.y*7.31+iExtra.z*3.7));ap.xz*=mix(g,1.,smoothstep(.012,.06,length(aPos.xz)));}
 vec3 lp=ap*vec3(w.x,1.,w.y)*sc;
 // Lean and sweep: the whole tree shears off vertical in its own direction, a little straight and a little curved.
 {float la=iExtra.x*5.7+1.3,hh=aPos.y;lp.xz+=vec2(cos(la),sin(la))*iExtra.w*sc*(hh*.65+hh*hh*.35);}
 float ph=iExtra.x*3.1+iExtra.z*6.283,h=aPos.y;
 float gust=.62+.38*sin(uTime*.31+iLocation.x*.021+iLocation.z*.017);
 lp.xz+=vec2(sin(uTime*.83+ph)+.35*sin(uTime*2.3+ph*1.7),.6*cos(uTime*.71+ph))*h*h*sc*uWind.x*gust;
 if(aPart>1.5){float f=sin(uTime*uWind.z+dot(aPos,vec3(41.,29.,37.))*sc*.06+ph);lp+=aNorm*f*h*uWind.y*gust;}
 vWorld=iLocation.xyz+vec3(lp.x*co-lp.z*si,lp.y,lp.x*si+lp.z*co);
 vNorm=vec3(aNorm.x*co-aNorm.z*si,aNorm.y,aNorm.x*si+aNorm.z*co);
 vUV=aUV;vPart=aPart;vAO=aAO;vTint=mix(uTintA,uTintB,iExtra.y);vSc=iLocation.w;
 gl_Position=uProjection*uView*vec4(vWorld,1.);}`;
const vegetationF=`#version 300 es
${commonFrag}
in vec2 vUV;in float vPart;in float vAO;in vec3 vTint;in float vSc;
uniform highp sampler2DArray uBark;uniform float uBarkLayer;uniform float uMoss;uniform float uBarkPhoto;uniform vec3 uBarkTint;
uniform sampler2D uAtlas;uniform sampler2D uRelief;uniform sampler2D uOwn;uniform sampler2D uOwnN;uniform float uOwnNOn;uniform highp sampler2DArray uBarkN;uniform float uBarkNOn;uniform vec2 uAtlasSize;uniform float uA2C;
uniform vec3 uAvg;uniform vec4 uProj;uniform float uProjScale;uniform vec3 uBarkA;uniform vec3 uBarkB;uniform float uBarkStyle;uniform float uTrans;
uniform vec3 uLeafA;uniform vec3 uLeafB;uniform vec4 uRecolor;uniform float uXray;uniform vec3 uXCol;uniform float uXKeep;
// X-ray: foliage is thinned by a 4×4 ordered dither (screen-door transparency, so nothing needs sorting) and every plant is
// drawn in its species' colour; stems stay solid, so the stand's structure and the ground beneath read through the crowns.
const float BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
float hash3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
// A surface normal bent by a tangent-space lean (x along the texture's u, y along its v), with no tangents stored: the
// texture's axes on the surface are recovered from how position and UV change across the pixel.
vec3 bendNormal(vec3 n,vec2 lean,float k){vec3 dp1=dFdx(vWorld),dp2=dFdy(vWorld),fn=cross(dp1,dp2);vec2 d1=dFdx(vUV),d2=dFdy(vUV);
 vec3 c1=cross(dp2,fn),c2=cross(fn,dp1),T=c1*d1.x+c2*d2.x,B=c1*d1.y+c2*d2.y;float iv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));return normalize(n+(T*lean.x+B*lean.y)*iv*k);}
// SKY LIGHT from a photographed sky: the irradiance of a Poly Haven HDRI (kloofendal_48d_partly_cloudy, CC0) as nine spherical-
// harmonic terms (tools/build-sky-sh.py; its sun clamped out, the scene has its own). A surface is lit by the part of the sky
// and ground it faces: blue from above, brighter toward the sun's side of the sky, warm and dim from the ground below. The
// panorama's sun stands at +x, so the normal is turned to put the scene's sun there. A surface facing up receives 1.
// basis: 1, y, z, x, xy, yz, 3y²−1, xz, x²−z²
const vec3 SKY_SH[9]=vec3[9](vec3(0.598,0.616,0.798),vec3(0.197,0.350,0.658),vec3(0.016,0.004,-0.011),vec3(0.118,0.189,0.321),vec3(0.206,0.227,0.308),vec3(-0.025,-0.023,-0.029),vec3(0.024,0.015,0.014),vec3(0.008,0.012,0.008),vec3(0.042,0.048,0.067));
vec3 skyLight(vec3 n,vec3 L){vec2 s=normalize(L.xz+vec2(1e-4,0.));float x=dot(n.xz,s),z=dot(n.xz,vec2(-s.y,s.x)),y=n.y;
 vec3 e=SKY_SH[0]+SKY_SH[1]*y+SKY_SH[2]*z+SKY_SH[3]*x+SKY_SH[4]*x*y+SKY_SH[5]*y*z+SKY_SH[6]*(3.*y*y-1.)+SKY_SH[7]*x*z+SKY_SH[8]*(x*x-z*z);
 e=max(e,vec3(.05));return mix(vec3(dot(e,vec3(.2126,.7152,.0722))),e,.7);}
float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
uniform float uSeaLevel;
${OzoneRockGen.finishGLSL('noise3')}
uniform float uCut;
${VegCore.CROWN_CUT}
void main(){
 vec3 n=normalize(vNorm),L=normalize(uSunDir),V=normalize(uCamera-vWorld);
 vec3 base;float alpha=1.;bool leaf=vPart>1.5&&vPart<6.5||vPart>7.5;
 if(vPart<1.5){
  // Bark and bare wood: a tiling bark texture wrapped round the stem (u) and repeated up it in metres (v),
  // with a bump from the texture's height channel. Layers: 0 red spruce (scaly plates), 1 sugar maple
  // (long furrows), 2 weathered deadwood. uBarkLayer < 0 keeps a flat two-tone colour (cattail spikes).
  float layer=vPart>.5?2.:uBarkLayer;
  if(abs(layer-5.)<.1){
   // Project the stone photograph on the three axes to avoid polar pinching.
   vec3 w=pow(abs(n),vec3(4.));w/=max(.001,w.x+w.y+w.z);
   vec3 q=vWorld*.74;
   base=(texture(uBark,vec3(q.yz,layer)).rgb*w.x+texture(uBark,vec3(q.xz,layer)).rgb*w.y+texture(uBark,vec3(q.xy,layer)).rgb*w.z)*vTint;
   float moss=uMoss*smoothstep(.32,.74,n.y*.42+noise3(vWorld*2.4)*.62);
   base=mix(base,vec3(.18,.25,.10),moss);
  }else if(layer<0.){base=mix(uBarkA,uBarkB,noise3(vec3(vUV*vec2(24.,3.),1.7)));}
  else{vec2 uv=vec2(vUV.x*2.,vUV.y/30.*vSc*.7);vec4 t=texture(uBark,vec3(uv,layer));
   float near=1.-smoothstep(25.,90.,length(vWorld-uCamera));
   if(near>0.){vec3 T=normalize(cross(n,cross(vec3(0.,1.,0.),n)+vec3(1e-4,0.,0.))),B=cross(n,T);vec3 nm=uBarkNOn>.5?texture(uBarkN,vec3(uv,layer)).rgb:vec3(.5,.5,1.);
    // The bark's own scanned normal map (a layer without one is flat blue and falls back to the slope of its height).
    // The normal map carries the surface's broad modelling; the height's slope keeps the crisp edges of plates and furrows.
    bool mapped=abs(nm.x-.5)+abs(nm.y-.5)>.012||nm.z<.9;float e=.006,hu=texture(uBark,vec3(uv+vec2(e,0.),layer)).a,hv=texture(uBark,vec3(uv+vec2(0.,e),layer)).a;
    n=normalize(n-(B*(hu-t.a)+T*(hv-t.a))*(mapped?3.6:5.)*near+(mapped?(B*(nm.x*2.-1.)-T*(nm.y*2.-1.))*1.8*near:vec3(0.)));}
   base=t.rgb*(vPart>.5?vec3(1.):uBarkTint*mix(vec3(.86),vec3(1.1),fract(vTint.g*7.3)))*(uBarkPhoto>.5?.78+.3*t.a:.55+.6*t.a);
   if(uMoss>0.){float m=uMoss*smoothstep(.25,.75,vNorm.y*.55+noise3(vWorld*2.3)*.7);base=mix(base,mix(vec3(.13,.20,.08),vec3(.24,.30,.13),noise3(vWorld*9.)),m*.85);}}
 }
 else if(vPart<2.5){
  // crown mass: project the foliage atlas so it reads as needles/leaves, fading to the average colour with distance
  vec3 an=abs(n);vec2 pc=an.y>max(an.x,an.z)?vWorld.xz:(an.x>an.z?vWorld.zy:vWorld.xy);
  pc*=uProjScale;vec2 rs=uProj.zw-uProj.xy;
  vec4 t=textureGrad(uAtlas,uProj.xy+fract(pc)*rs,dFdx(pc)*rs,dFdy(pc)*rs);
  if(uCut>.5&&crownGap(vWorld,normalize(cross(dFdx(vWorld),dFdy(vWorld))),V,t.a,length(vWorld-uCamera)))discard; // seen into, not a solid lump (veg/core.js)
  float near=1.-smoothstep(45.,160.,length(vWorld-uCamera));
  base=mix(uAvg*.82,mix(uAvg*.7,t.rgb,t.a),.85*near)*vTint;
  base*=mix(.78,1.15,noise3(vWorld*1.6));
  // Veg species: the atlas crown mass takes the species' (and season's) own leaf colour, keeping the atlas's texture.
  if(uRecolor.a>0.){float s=uRecolor.a,tn=1.;if(s>1.5){tn=floor(s)*.01;s=fract(s);}float lt=dot(uRecolor.rgb,vec3(.3,.59,.11))+1e-3;base=mix(base,uRecolor.rgb*(dot(base,vec3(.3,.59,.11))/lt),s)*tn;}
 }else if(vPart<3.5){
  vec4 t=texture(uAtlas,vUV);
  vec2 sz=vUV*uAtlasSize;float lod=max(0.,.5*log2(max(dot(dFdx(sz),dFdx(sz)),dot(dFdy(sz),dFdy(sz)))));
  // A card seen nearly edge-on is a streak, not foliage: it fades out as it turns away (crossed cards cover that view).
  float a=t.a*(1.+lod*.28)*smoothstep(.06,.32,abs(dot(normalize(cross(dFdx(vWorld),dFdy(vWorld))),V)));
  if(uA2C>.5){a=(a-.45)/max(fwidth(a),1e-4)+.5;if(a<.01)discard;alpha=clamp(a,0.,1.);}else if(a<.5)discard;
  base=t.rgb*vTint;
  // RELIEF: a card is flat, the spray painted on it is not. The atlas's relief texture gives every leaf and needle its own lean
  // off the card (bent into the card's plane by the screen-space tangent frame) and its depth in the spray, so one card catches
  // the sun leaf by leaf, shows a sheen on the leaves facing it and is darker toward its inside. Near and middle distance only.
  float nk=1.-smoothstep(40.,115.,length(vWorld-uCamera));
  if(nk>0.){vec4 rl=texture(uRelief,vUV);vec2 tl=(rl.rg-.502)*2.;
   n=bendNormal(n,tl,1.15*nk);base*=mix(1.,.72+.4*rl.b,nk*.55);}
  // Foliage is never one colour: sprays differ in brightness, patches run yellower (sun leaves, new growth) or duller, and the
  // inside of the crown is darker and bluer than its sunlit surface.
  float v1=noise3(vWorld*1.7),v2=noise3(vWorld*.38+7.3);
  base*=mix(.74,1.2,v1);base=mix(base,base*vec3(1.16,1.05,.70),smoothstep(.55,.9,v2)*.55);base=mix(base,base*vec3(.80,.9,.92),smoothstep(.62,.9,1.-v2)*.5);
  base=mix(base*vec3(.72,.82,.86),base,smoothstep(.15,.7,vAO));
  // Each card's age and vigour (veg/trees.js stores it in the fraction of its part): old, weak or shaded shoots run duller and yellower.
  {float age=clamp(fract(vPart)/.45,0.,1.);base=mix(base,base*vec3(1.02,.9,.52),age*.55)*(1.-.18*age);}
  // Veg species: the painted foliage takes the species' and the season's colour, keeping the painting's light and dark.
  if(uRecolor.a>0.){float s=uRecolor.a,tn=1.;if(s>1.5){tn=floor(s)*.01;s=fract(s);}float lt=dot(uRecolor.rgb,vec3(.3,.59,.11))+1e-3;base=mix(base,uRecolor.rgb*(dot(base,vec3(.3,.59,.11))/lt)*vTint,s)*tn;}
 }else if(vPart<4.5){base=uAvg*vTint*mix(.75,1.15,noise3(vWorld*9.));}
 else if(vPart>7.5){
  // Vertex-coloured library plants (library.js, e.g. the bog plants): the colour modelled into the plant itself, red and green
  // in its uv and blue in the fraction of its part; a little mottling, and darker toward its base and inside.
  base=vec3(vUV,clamp((fract(vPart)-.05)/.9,0.,1.))*vTint*mix(.86,1.1,noise3(vWorld*11.));base=mix(base*vec3(.62,.7,.74),base,smoothstep(.1,.75,vAO));}
 else if(vPart>6.5){
  // Scanned stones (library.js): their own photograph, opaque, with its normal map near; mossed on top like the generated rocks.
  base=texture(uOwn,vUV).rgb*vTint;
  float nk=uOwnNOn*(1.-smoothstep(30.,80.,length(vWorld-uCamera)));if(nk>0.){vec2 nm=texture(uOwnN,vUV).rg*2.-1.;n=bendNormal(n,vec2(nm.x,-nm.y),1.6*nk);}
  if(uMoss>0.){float m=uMoss*smoothstep(.25,.75,vNorm.y*.55+noise3(vWorld*2.3)*.7);base=mix(base,mix(vec3(.13,.20,.08),vec3(.24,.30,.13),noise3(vWorld*9.)),m*.85);}}
 else if(vPart>5.5){
  // Library plants (library.js): a scanned model with its own photograph, cut out by its alpha.
  vec4 t=texture(uOwn,vUV);float a=t.a;if(uA2C>.5){a=(a-.45)/max(fwidth(a),1e-4)+.5;if(a<.01)discard;alpha=clamp(a,0.,1.);}else if(a<.5)discard;
  base=t.rgb*vTint;base=mix(base*vec3(.6,.7,.72),base,smoothstep(.1,.75,vAO));
  // its scanned normal map (glTF convention: green points up the image, against v), near and middle distance
  float nk=uOwnNOn*(1.-smoothstep(30.,80.,length(vWorld-uCamera)));if(nk>0.){vec2 nm=texture(uOwnN,vUV).rg*2.-1.;n=bendNormal(n,vec2(nm.x,-nm.y),2.2*nk);}}
 else{
  // Procedural plants (veg/): vertex-coloured leaves, needles and fronds. uv.x blends the material's colour A to B
  // (sun leaves, new growth, fertile fronds), uv.y is a brightness factor.
  base=mix(uLeafA,uLeafB,clamp(vUV.x,0.,1.))*clamp(vUV.y,.5,1.4)*vTint;
  float v1=noise3(vWorld*2.1),v2=noise3(vWorld*.41+3.7);base*=mix(.82,1.14,v1);base=mix(base,base*vec3(1.1,1.04,.8),smoothstep(.6,.9,v2)*.4);
  base=mix(base*vec3(.74,.84,.88),base,smoothstep(.15,.7,vAO));}
 float wetRock=0.;
 if(!leaf&&((vPart<.5&&abs(uBarkLayer-5.)<.1)||vPart>6.5)){
  float h=vWorld.y-uSeaLevel;
  wetRock=1.-smoothstep(.02,.84,h+.21*(noise3(vWorld*2.6)-.5));
  base=stoneFinish(base,vWorld,h,wetRock)*(1.-.45*wetRock);
 }
 if(leaf)base=mix(vec3(dot(base,vec3(.3,.59,.11))),base,.86);
 // A leaf or needle card seen from behind faces the eye with its other side (as veg/preview.js): with the sun on the far side
 // it is lit through, not black.
 bool back=leaf&&vPart>2.5&&vPart<5.5&&dot(n,V)<0.;if(back)n=-n;
 float ao=vAO,ndl=dot(n,L);
 float diff=leaf?clamp((ndl+.45)/1.45,0.,1.):max(ndl,0.);
 if(back)diff=max(diff,.78*clamp((.45-ndl)/1.45,0.,1.));
 float sunVis=leaf?mix(.30,1.,smoothstep(.2,.85,ao)):mix(.55,1.,ao);
 float sh=sunShadow(vWorld+n*(leaf?.35:.12),.002),cs=atSky(vWorld,L);vec3 sunC=ozUnder(uKSun*2.6*cs);
 // The planet's and the city's plants are lit so too (naturekit.js PLANT_FS): the photographed sky on the side a leaf faces, the
 // light thrown up from the sunlit ground, and the sun; summed in linear light.
 vec3 skyC=dot(skyLight(n,L),vec3(.2126,.7152,.0722))*uKAmb*(leaf?.52+.48*ao:.42+.58*ao)*mix(leaf?.86:.78,1.,min(sh*cs,1.)),upC=uKSun*cs*mix(1.,sh,.4)*max(L.y,0.)*(.5-.5*n.y)*vec3(.22,.24,.16)*(.42+.58*ao);
 vec3 c=base*ozUnder(skyC+upC+uKNight+uKSun*cs*2.6*diff*sunVis*sh);
 if(wetRock>0.)c+=sunC*wetRock*.38*sh*pow(max(0.,dot(reflect(-L,n),V)),44.);
 if(leaf){c+=base*vec3(1.05,1.,.45)*sunC*.8*(pow(max(dot(-V,L),0.),3.)+.35*max(-ndl,0.))*uTrans*ao*sh;
  bool card=(vPart>2.5&&vPart<3.5)||vPart>5.5;c+=vec3(.9,.95,.8)*pow(max(dot(reflect(-L,n),V),0.),card?26.:18.)*(card?.17*sh*uSunPower:.04)*ao;}
 if(uXray>.5){if(leaf){ivec2 q=ivec2(gl_FragCoord.xy)&3;if((BAYER[q.y*4+q.x]+.5)/16.>uXKeep)discard;alpha=1.;}
  c=uXCol*(.42+.58*max(dot(n,L),0.))*(leaf?1.:.78)*mix(.9,1.06,vAO);}
 c=addFog(c);frag=vec4(c,alpha);
}`;
const skyV=`#version 300 es
out vec2 vUV;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const skyF=`#version 300 es
precision highp float;
in vec2 vUV;uniform float uHour;uniform float uPitch;uniform float uYaw;uniform float uTime;uniform vec3 uFogColor;uniform float uHdr;out vec4 frag;
uniform samplerCube uCube;uniform float uUseCube;uniform vec3 uRight;uniform vec3 uUp;uniform vec3 uFwd;uniform vec2 uTan;
float noise(vec2 p){return fract(sin(dot(p,vec2(123.23,71.97)))*43758.5453);}
void main(){
 if(uUseCube>.5){
  // Simulated sky: a cubemap baked from the atmosphere model, looked up along this pixel's view ray. The model's axes are
  // x east, y up, z north; the scene's z runs south. Below the horizon the haze colour takes over, so no dark ground shows.
  vec3 d=normalize(uFwd+uRight*(vUV.x*2.-1.)*uTan.x+uUp*(vUV.y*2.-1.)*uTan.y);
  vec3 c=texture(uCube,vec3(d.x,max(d.y,0.),-d.z)).rgb;
  frag=vec4(mix(c,uFogColor,smoothstep(.0,-.06,d.y)),1.);return;}
 float horizon=clamp(.39-uPitch*.56,.02,.98);
 float h=clamp((vUV.y-horizon)/max(.01,1.-horizon),0.,1.);
 vec3 zenith=mix(vec3(.11,.21,.29),vec3(.21,.38,.51),clamp((uHour-6.)/8.,0.,1.));
 vec3 sky=mix(uFogColor,zenith,pow(h,.67));
 float sunset=1.-smoothstep(7.,10.,uHour)+smoothstep(17.,21.,uHour);
 sky+=vec3(.38,.15,.055)*sunset*(1.-smoothstep(0.,.52,h))*.40;
 vec2 sun=vec2(.65+uYaw*.035,horizon+.38*max(.1,sin((uHour-6.)/14.*3.14159)));
 float glow=exp(-length((vUV-sun)*vec2(1.3,1.0))*10.);
 float disk=1.-smoothstep(.019,.026,length((vUV-sun)*vec2(1.5,1.)));
 sky+=vec3(.72,.49,.27)*glow*.2+vec3(1.,.86,.57)*disk*(.71+6.*uHdr);
 float c=sin(vUV.x*22.+uTime*.005)*sin(vUV.y*17.)*.5+.5;
 float cloud=smoothstep(.65,.85,c)*smoothstep(.11,.33,h)*(1.-smoothstep(.56,.87,h));
 sky=mix(sky,vec3(.73,.81,.78),cloud*.11);
 frag=vec4(sky,1.);
}`;
const cloudV=`#version 300 es
in vec3 aPos;in vec3 aAttr; // aAttr = (height above ground m, class, intensity 0..1)
uniform mat4 uProjection;uniform mat4 uView;uniform float uSize;uniform float uPx;uniform vec4 uShow; // uShow = (vegetation, ground, buildings, other)
out vec3 vWorld;out vec3 vAttr;
void main(){vWorld=aPos;vAttr=aAttr;vec4 v=uView*vec4(aPos,1.);gl_Position=uProjection*v;
 float c=aAttr.y,hag=aAttr.x;bool ground=c>1.5&&c<2.5,water=c>8.5&&c<9.5,bld=c>5.5&&c<6.5||c>16.5;
 float on=ground||water?uShow.y:bld?uShow.z:hag<.3?uShow.y:uShow.x;
 gl_PointSize=on>.5?clamp(uSize*uPx/max(-v.z,.5),1.,14.):0.;if(on<.5)gl_Position=vec4(2.,2.,2.,1.);}`;
const cloudF=`#version 300 es
precision highp float;
in vec3 vWorld;in vec3 vAttr;uniform int uMode;uniform vec3 uCamera;uniform float uFog;uniform vec3 uFogColor;uniform float uTop;uniform float uSunPower;out vec4 frag;
vec3 ramp(float t){t=clamp(t,0.,1.);return t<.25?mix(vec3(.19,.07,.38),vec3(.13,.36,.70),t*4.):t<.5?mix(vec3(.13,.36,.70),vec3(.16,.66,.50),(t-.25)*4.):t<.75?mix(vec3(.16,.66,.50),vec3(.80,.82,.22),(t-.5)*4.):mix(vec3(.80,.82,.22),vec3(.95,.30,.16),(t-.75)*4.);}
void main(){vec2 d=gl_PointCoord-.5;if(dot(d,d)>.25)discard;float hag=vAttr.x,c=vAttr.y,it=vAttr.z;vec3 col;
 bool ground=c>1.5&&c<2.5,water=c>8.5&&c<9.5,bld=c>5.5&&c<6.5||c>16.5;
 if(uMode==1&&c>10.5&&c<11.5)col=vec3(.25,.25,.28);else if(uMode==1)col=ground?vec3(.62,.47,.30):water?vec3(.20,.45,.85):bld?vec3(.86,.30,.25):c>4.5&&c<5.5?vec3(.10,.50,.16):c>3.5&&c<4.5?vec3(.35,.68,.25):c>2.5&&c<3.5?vec3(.66,.80,.35):vec3(.70,.70,.72);
 else if(uMode==2)col=ramp(hag/max(uTop,1.));
 else if(uMode==3)col=vec3(it);
 // Natural: foliage greens darkening toward the crown interior and lightening with height, by return strength; ground earth; roofs grey.
 else col=ground?mix(vec3(.30,.25,.18),vec3(.52,.46,.34),it):water?vec3(.10,.26,.36):bld?mix(vec3(.42,.40,.40),vec3(.70,.66,.62),it)
   :hag<.3?mix(vec3(.28,.30,.16),vec3(.48,.50,.26),it):mix(mix(vec3(.07,.20,.07),vec3(.20,.40,.12),clamp(hag/max(uTop,1.),0.,1.)),vec3(.46,.62,.24),it*.75);
 col*=uMode==0?mix(.5,1.,uSunPower)*(.72+.5*(1.-d.y*1.2-.3)):1.;
 float dist=length(vWorld-uCamera),a=1.-exp(-pow(dist/max(uFog,1.),1.8));frag=vec4(mix(col,uFogColor,clamp(a,0.,.93)),1.);}`;
const cloudProgram=makeProgram(cloudV,cloudF);
const terrainProgram=makeProgram(terrainV,terrainF),treeProgram=makeProgram(vegetationV,vegetationF),skyProgram=makeProgram(skyV,skyF);
function uniform3(p,name,v){const loc=gl.getUniformLocation(p,name);if(loc)gl.uniform3fv(loc,v);}
function uniform1(p,name,v){const loc=gl.getUniformLocation(p,name);if(loc)gl.uniform1f(loc,v);}
/* Sun shadows, in CASCADES. The scene (terrain, vegetation, models, buildings) is drawn from the sun's direction into the
 * layers of one depth texture array. The last layer covers the whole square, as the single map always did. The others are
 * squares that follow the viewer — about 30 m, 130 m and (on a large terrain) 500 m in radius, centred a little ahead of the
 * eye — so a shadow near you is drawn at a few centimetres a texel where the whole square gives decimetres.
 * A layer is redrawn only when it has to be: something that casts changed, the sun moved, or the viewer left the middle of
 * it — and one layer a frame at most, the stalest first, so a moving sun or a walk costs one depth pass a frame, not four.
 * Swaying leaves therefore keep still shadows, as before. */
const SHADOW=(()=>{const NL=4,size=2048;
  const mk=n=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.DEPTH_COMPONENT24,n,n,NL,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);return t;};
  const tex=mk(size),dummy=mk(1),fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,tex,0,NL-1);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D_ARRAY,null);
  const L=[];for(let i=0;i<NL;i++)L.push({valid:false,dirty:true,r:0,c:[0,0,0],sun:[0,0,0],at:-1,k:0});
  return{NL,size,tex,dummy,fbo,ok,dirty:true,L,mats:new Float32Array(16*NL),bias:new Float32Array(NL),pass:false,tick:0};})();
function ortho(l,r,b,t,n,f){const o=new Float32Array(16);o[0]=2/(r-l);o[5]=2/(t-b);o[10]=-2/(f-n);o[12]=-(r+l)/(r-l);o[13]=-(t+b)/(t-b);o[14]=-(f+n)/(f-n);o[15]=1;return o;}
function mul4(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;}
function shadowsOn(){return S.shadows&&SHADOW.ok;}
// Where each following layer wants to be: a little ahead of the eye along the view, kept inside the square.
function shadowFocus(r){const c=S.camera;let f;if(S.mode==='orbit'){f=[S.orbit.x-c.x,S.orbit.y-c.y,S.orbit.z-c.z];const l=Math.hypot(...f)||1;f=f.map(v=>v/l);}else f=forwardVector();
  const top=S.min+(S.max-S.min)*S.ve;return[clamp(c.x+f[0]*r*.55,-S.width/2,S.width/2),clamp(c.y+f[1]*r*.55,S.min-5,top+60),clamp(c.z+f[2]*r*.55,-S.depth/2,S.depth/2)];}
function drawShadowLayer(i,time,d,R){const L=SHADOW.L[i],whole=i===SHADOW.NL-1,top=S.min+(S.max-S.min)*S.ve,mid=(S.min+top)/2;
  // The whole square keeps the single map's own frame. A following layer looks from further back (3 R, to 6 R deep), so that
  // wherever in the square it is centred, everything that could cast into it lies inside its depth range.
  const c=whole?[0,mid,0]:shadowFocus(L.r),back=whole?R*2:R*3,r=whole?R:L.r,deep=whole?R*4:R*6;
  const look=()=>lookAt([c[0]+d[0]*back,c[1]+d[1]*back,c[2]+d[2]*back],c);let view=look();
  // A following layer moves by whole texels of its own map, so that its edges stay where they are when it is drawn again.
  if(!whole){const t=2*r/SHADOW.size;for(const k of [0,1]){const a=[view[k],view[4+k],view[8+k]],p=c[0]*a[0]+c[1]*a[1]+c[2]*a[2],by=Math.round(p/t)*t-p;for(let j=0;j<3;j++)c[j]+=a[j]*by;}view=look();}
  const proj=ortho(-r,r,-r,r,.5,deep);SHADOW.mats.set(mul4(proj,view),i*16);
  // The callers' bias was chosen for the whole square's map (about 2 m of depth). A finer layer needs far less: a fixed few
  // centimetres to decimetres, so shadows meet the things that cast them.
  L.k=whole?1:[.07,.3,.9][i]/(.0015*deep);L.c=c;L.sun=d;L.valid=true;L.dirty=false;L.at=SHADOW.tick;
  gl.bindFramebuffer(gl.FRAMEBUFFER,SHADOW.fbo);gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,SHADOW.tex,0,i);gl.viewport(0,0,SHADOW.size,SHADOW.size);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(2.5,6);SHADOW.pass=true;
  commonUniforms(terrainProgram,proj,view,time);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uHydro'),-1);uniform1(terrainProgram,'uContour',0);uniform1(terrainProgram,'uGroundTex',0);uniform1(terrainProgram,'uBare',1);uniform1(terrainProgram,'uVE',1);uniform1(terrainProgram,'uLandOn',0);uniform1(terrainProgram,'uStandOn',0);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D_ARRAY,barkTexture);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uGround'),2);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uGroundN'),2);gl.activeTexture(gl.TEXTURE0);
  drawTerrain(SHADOW.mats.subarray(i*16,i*16+16),whole?1:0);if(!S.bare){drawForest(proj,view,time);drawImported(proj,view);}if(typeof drawBuildings==='function')drawBuildings(proj,view,time);if(typeof drawGeology==='function')drawGeology(proj,view,time);
  SHADOW.pass=false;gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);}
function renderShadowMap(time){const sd=getSunDir(),n=Math.hypot(...sd),d=[sd[0]/n+1e-4,sd[1]/n,sd[2]/n],NL=SHADOW.NL,Ls=SHADOW.L;SHADOW.tick++;
  if(SHADOW.soft&&performance.now()-(SHADOW.last||0)>1500){SHADOW.dirty=true;SHADOW.soft=false;}
  if(SHADOW.dirty){SHADOW.dirty=false;SHADOW.last=performance.now();for(const L of Ls)L.dirty=true;}
  const top=S.min+(S.max-S.min)*S.ve,R=Math.hypot(S.width,S.depth)/2+45+(top-S.min)/2,on=S.cascades!==false;
  // which following layers this terrain has: none finer than it needs, and the 500 m one only on a large square
  const want=[on?Math.min(30,R*.2):0,on?Math.min(130,R*.5):0,on&&R>650?500:0];
  let pick=-1,age=-1;
  for(let i=0;i<NL;i++){const L=Ls[i],whole=i===NL-1;if(!whole){if(!want[i]){L.valid=false;continue;}if(L.r!==want[i]){L.r=want[i];L.dirty=true;L.valid=false;}}
    let need=L.dirty||!L.valid||Math.hypot(d[0]-L.sun[0],d[1]-L.sun[1],d[2]-L.sun[2])>=.004;
    if(!need&&!whole){const f=shadowFocus(L.r);need=Math.hypot(f[0]-L.c[0],f[1]-L.c[1],f[2]-L.c[2])>L.r*.3;}
    if(need){const a=L.valid?SHADOW.tick-L.at:1e9+NL-i;if(a>age){age=a;pick=i;}}}
  if(pick>=0)drawShadowLayer(pick,time,d,R);
  for(let i=0;i<NL;i++)SHADOW.bias[i]=Ls[i].valid?Ls[i].k:0;}
// The one light, in the units City and Planet use (naturekit.js light()): from the atmosphere now, or for the simple and the simulated
// sky from the hour's own sun and haze. The clouds take the sun away point by point here (atSky), so its strength is not lowered for them.
function studioLight(){const A=window.AtmosphereStudio&&AtmosphereStudio.current?AtmosphereStudio.current():null,k=A?0:sunPower(),warm=1-clamp((S.hour-6)/6,0,1)*.3,a=.3+.7*k;
  const B=A||{keyDir:getSunDir(),sunTint:[1.06,1,warm],power:k,amb:[a,a,a],fog:getFogColor(),cover:0},L=OzoneNature.light(B);return{sun:B.sunTint.map(v=>v*B.power),amb:L.amb,night:L.night};}
let lightNow=null,lightAt=-1;
function lightUniforms(p){if(!lightNow||lightAt!==S.frame||S.frame<2){lightNow=studioLight();lightAt=S.frame;}uniform3(p,'uKSun',lightNow.sun);uniform3(p,'uKAmb',lightNow.amb);uniform3(p,'uKNight',lightNow.night);}
function commonUniforms(p,projection,view,time){gl.useProgram(p);lightUniforms(p);
  gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D_ARRAY,SHADOW.pass||!shadowsOn()?SHADOW.dummy:SHADOW.tex);gl.uniform1i(gl.getUniformLocation(p,'uShadow'),4);gl.activeTexture(gl.TEXTURE0);
  uniform1(p,'uShadowOn',SHADOW.pass||!shadowsOn()?0:1);{const lm=gl.getUniformLocation(p,'uShadowMat'),lb=gl.getUniformLocation(p,'uShadowBias');if(lm)gl.uniformMatrix4fv(lm,false,SHADOW.mats);if(lb)gl.uniform4fv(lb,SHADOW.bias);}uniform1(p,'uHdr',!SHADOW.pass&&typeof POST!=='undefined'&&POST.bright()?1:0);gl.uniformMatrix4fv(gl.getUniformLocation(p,'uProjection'),false,projection);gl.uniformMatrix4fv(gl.getUniformLocation(p,'uView'),false,view);uniform3(p,'uCamera',[S.camera.x,S.camera.y,S.camera.z]);uniform3(p,'uSunDir',getSunDir());uniform1(p,'uFog',S.haze?fogDistance():1e9);uniform3(p,'uFogColor',getFogColor());uniform1(p,'uHour',S.hour);uniform1(p,'uSunPower',sunPower());uniform1(p,'uTime',time);
  if(typeof atmosUniforms==='function')atmosUniforms(p);} // the atmosphere's light colours, clouds and haze glow (atmosphere-studio.js)
/* Simulated sky (optional): @takustaqu/atmosphere (MIT), loaded on demand from jsDelivr. Its sky for the place, date,
 * hour and weather is BAKED into a cubemap whenever one of those changes, rather than run every frame: the lookup is
 * then free, it follows the camera exactly, and it is in the same canvas as the scene, so screenshots include it.
 * The model's sun (or moon) also lights the scene and its horizon colour becomes the haze colour. Clouds do not drift. */
const SKY={mode:'simple',weather:'fair',season:'summer',active:false,cube:null,sunDir:[.5,.6,.47],power:1,horizon:[.7,.75,.78],lib:null,token:0};
const SKY_LIB='https://cdn.jsdelivr.net/npm/@takustaqu/atmosphere@0.13.1/dist/index.js';
const SEASON_DAY={summer:[5,21],equinox:[8,22],winter:[11,21]};
function skyDate(){const now=new Date(),[m,d]=SKY.season==='today'?[now.getUTCMonth(),now.getUTCDate()]:SEASON_DAY[SKY.season];
  // S.hour is local solar time at the site: UTC = solar − longitude/15.
  return new Date(Date.UTC(now.getUTCFullYear(),m,d,0,0,0)+(S.hour-S.origin[1]/15)*3600e3);}
async function bakeSky(){if(SKY.mode!=='atmosphere'){SKY.active=false;return;}const token=++SKY.token;$('engineStatus').textContent='RENDERING SKY';
  try{if(!SKY.lib)SKY.lib=await import(SKY_LIB);if(token!==SKY.token)return;const A=SKY.lib;
    const cond={time:skyDate(),location:{latitude:S.origin[0],longitude:S.origin[1]},weather:SKY.weather,lens:{droplets:false,flare:false,vignette:false}};
    await new Promise(r=>setTimeout(r,20));
    const size=matchMedia('(pointer:coarse)').matches?512:1024,faces=A.renderCubeFaces(cond,{size});if(token!==SKY.token)return;
    if(!SKY.cube)SKY.cube=gl.createTexture();gl.bindTexture(gl.TEXTURE_CUBE_MAP,SKY.cube);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    // Face order from the package: +X east, −X west, +Y zenith, −Y nadir, +Z north, −Z south — the cubemap's own order.
    faces.forEach((cv,i)=>gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv));
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    // Haze colour: the sky just above the horizon, averaged round the four side faces.
    const t=document.createElement('canvas');t.width=t.height=1;const tc=t.getContext('2d'),h=[0,0,0];
    for(const i of[0,1,4,5]){tc.drawImage(faces[i],0,size*.40,size,size*.09,0,0,1,1);const d=tc.getImageData(0,0,1,1).data;h[0]+=d[0]/1020;h[1]+=d[1]/1020;h[2]+=d[2]/1020;}
    SKY.horizon=h;
    const L=A.celestialLights(A.resolveConditions(cond),A.DEFAULT_CAMERA,1),key=L.key?L[L.key]:null;
    if(key){const d=key.direction,y=Math.max(.06,d[1]),n=Math.hypot(d[0],y,d[2]);SKY.sunDir=[d[0]/n,y/n,-d[2]/n];SKY.power=clamp(key.intensity*1.25,.1,1.05);}else{SKY.sunDir=[.3,.9,.3];SKY.power=.1;}
    SKY.active=true;$('engineStatus').textContent='SKY READY';
  }catch(e){console.error(e);SKY.active=false;SKY.mode='simple';updateSkyPanel();showToast('Simulated sky unavailable ('+String(e.message).slice(0,80)+') · using the simple sky');$('engineStatus').textContent='ENGINE ONLINE';}}
let skyDebounce;function skyLater(){clearTimeout(skyDebounce);skyDebounce=setTimeout(bakeSky,350);}
function updateSkyPanel(){}
// The Atmosphere Studio (atmosphere-studio.js), when one of its skies is chosen, gives the key light (sun or moon), its strength,
// the haze colour and how far one sees; otherwise the simple or simulated sky does.
function sunPower(){const a=typeof atmosSunPower==='function'?atmosSunPower():null;return a!=null?a:SKY.active?SKY.power:1;}
function fogDistance(){const a=typeof atmosFogScale==='function'?atmosFogScale():null;return S.fog*(a!=null?a:1);}
function getSunDir(){if(typeof atmosSunDir==='function'){const a=atmosSunDir();if(a)return a;}if(SKY.active)return SKY.sunDir;const a=(S.hour-6)/14*Math.PI;return [Math.cos(a)*.60,Math.max(.04,Math.sin(a)),.47];}
function getFogColor(){if(typeof atmosFogColor==='function'){const a=atmosFogColor();if(a)return a;}if(SKY.active)return SKY.horizon;let low=Math.max(0,1-Math.sin(clamp((S.hour-6)/14,0,1)*Math.PI));return [.64+low*.15,.73-low*.16,.72-low*.22];}
function projection(fov,aspect,near,far){const f=1/Math.tan(fov/2),o=new Float32Array(16);o[0]=f/aspect;o[5]=f;o[10]=(far+near)/(near-far);o[11]=-1;o[14]=2*far*near/(near-far);return o;}
function lookAt(eye,target){let z=[eye[0]-target[0],eye[1]-target[1],eye[2]-target[2]],l=Math.hypot(...z)||1;z=z.map(v=>v/l);let x=[z[2],0,-z[0]];l=Math.hypot(...x)||1;x=x.map(v=>v/l);const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]),-(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]),-(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]),1]);}
function attrib(program,name){let a=gl.getAttribLocation(program,name);if(a<0)throw new Error('Missing attribute '+name);return a;}
function makeStaticMesh(vertices,indices){const vao=gl.createVertexArray();gl.bindVertexArray(vao);const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,vertices instanceof Float32Array?vertices:new Float32Array(vertices),gl.STATIC_DRAW);const stride=8*4;
  for(let [name,count,offset] of [['aPos',3,0],['aNorm',3,12],['aBiome',2,24]]){let loc=attrib(terrainProgram,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,count,gl.FLOAT,false,stride,offset);}
  let ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices instanceof Uint32Array?indices:new Uint32Array(indices),gl.STATIC_DRAW);gl.bindVertexArray(null);
  return {vao,count:indices.length,v,ib};}
function destroyMesh(mesh){if(!mesh)return;gl.deleteVertexArray(mesh.vao);gl.deleteBuffer(mesh.v);gl.deleteBuffer(mesh.ib);}
let terrainMesh,waterMesh,trailMesh;
function createTerrainMesh(){const g=surfaceGrid(),w=g.w,h=g.h,v=g.values,cx=S.width/(w-1),cz=S.depth/(h-1),demo=S.source==='demo',H=S.hydro,span=Math.max(1,S.max-S.min);
  const verts=new Float32Array(w*h*8),lodT=typeof TerrainLOD!=='undefined'?TerrainLOD.build(w,h):null,indices=lodT?lodT.indices:new Uint32Array((w-1)*(h-1)*6);let o=0,q=0; // terrainlod.js: the same vertices, indexed in chunks at several levels
  const em=S.detail?S.relief:1,broad=blurGrid(v,w,h,5/cx,5/cz),ve=S.ve,zr=S.min;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=j*w+i,x=(i/(w-1)-.5)*S.width,z=(j/(h-1)-.5)*S.depth,y=zr+(v[k]-zr)*ve;
    // Normals straight from the surface grid, so the LiDAR's own micro-relief lights the terrain.
    const i0=Math.max(0,i-1),i1=Math.min(w-1,i+1),j0=Math.max(0,j-1),j1=Math.min(h-1,j+1),nx=(v[j*w+i0]-v[j*w+i1])/((i1-i0)*cx),nz=(v[j0*w+i]-v[j1*w+i])/((j1-j0)*cz),inv=1/Math.hypot(nx,1,nz);
    const moist=demo?Math.exp(-Math.pow((z-riverZ(x))/35,2)):H?(S.hyd.wet?fieldAt(H.weiShow,x,z):0):clamp((S.max-y)/span,0,1)*.25;
    // Shading normal: the surface's local departure from its ~5 m trend is exaggerated by the relief setting, so hummocks, ruts,
    // old road beds and stream banks read in the light without the broad slopes being over-darkened. The rock mask uses the true slope.
    const tx=(broad[j*w+i0]-broad[j*w+i1])/((i1-i0)*cx),tz=(broad[j0*w+i]-broad[j1*w+i])/((j1-j0)*cz),sx=(tx+(nx-tx)*em)*ve,sz=(tz+(nz-tz)*em)*ve;
    // Ambient occlusion from the surface itself: ground below its ~5 m trend (hollows, ruts, channels) is darker, ground above it lighter.
    // It rides in the LENGTH of the normal, which the shader reads back before normalizing.
    const ao=clamp(1+(v[k]-broad[k])*1.4*S.hollowShade,.5,1.3),si=ao/Math.hypot(sx,1,sz);
    verts[o++]=x;verts[o++]=y;verts[o++]=z;verts[o++]=sx*si;verts[o++]=si;verts[o++]=sz*si;verts[o++]=moist;verts[o++]=clamp((1-inv)*5,0,1);
    if(!lodT&&j<h-1&&i<w-1){indices[q++]=k;indices[q++]=k+w;indices[q++]=k+1;indices[q++]=k+1;indices[q++]=k+w;indices[q++]=k+w+1;}}
  destroyMesh(terrainMesh);terrainMesh=makeStaticMesh(verts,indices);terrainMesh.verts=verts;terrainMesh.broad=broad;terrainMesh.w=w;terrainMesh.h=h;terrainMesh.lod=lodT;if(lodT)for(let c=0;c<lodT.chunks.length;c++)TerrainLOD.measure(lodT,c,k=>verts[k*8+1]);SHADOW.dirty=true;if(typeof waterSurfaceChanged==='function')waterSurfaceChanged();if(typeof LAYERS!=='undefined'&&LAYERS.buildings.length)rebuildBuildings();}
// Re-make the terrain vertices of a window of the surface grid (cells i0..i1 × j0..j1) in place: heights and normals from
// the surface as it now is. For sculpting (earthworks.js): a brush stroke or a preview must not rebuild the whole mesh. The
// broad trend and the wetness stay as they were at the last full build, which follows when the edit is committed.
function patchTerrainMesh(i0,j0,i1,j1){const m=terrainMesh,g=surfaceGrid();if(!m||!m.verts||m.w!==g.w||m.h!==g.h)return false;
  const w=g.w,h=g.h,v=g.values,cx=S.width/(w-1),cz=S.depth/(h-1),ve=S.ve,zr=S.min,em=S.detail?S.relief:1,broad=m.broad,V=m.verts;
  i0=Math.max(0,i0-1);j0=Math.max(0,j0-1);i1=Math.min(w-1,i1+1);j1=Math.min(h-1,j1+1);gl.bindBuffer(gl.ARRAY_BUFFER,m.v);
  for(let j=j0;j<=j1;j++){for(let i=i0;i<=i1;i++){const k=j*w+i,o=k*8,a0=Math.max(0,i-1),a1=Math.min(w-1,i+1),b0=Math.max(0,j-1),b1=Math.min(h-1,j+1);
      const nx=(v[j*w+a0]-v[j*w+a1])/((a1-a0)*cx),nz=(v[b0*w+i]-v[b1*w+i])/((b1-b0)*cz),inv=1/Math.hypot(nx,1,nz);
      const tx=(broad[j*w+a0]-broad[j*w+a1])/((a1-a0)*cx),tz=(broad[b0*w+i]-broad[b1*w+i])/((b1-b0)*cz),sx=(tx+(nx-tx)*em)*ve,sz=(tz+(nz-tz)*em)*ve,si=1/Math.hypot(sx,1,sz);
      V[o+1]=zr+(v[k]-zr)*ve;V[o+3]=sx*si;V[o+4]=si;V[o+5]=sz*si;V[o+7]=clamp((1-inv)*5,0,1);}
    gl.bufferSubData(gl.ARRAY_BUFFER,(j*w+i0)*32,V.subarray((j*w+i0)*8,(j*w+i1+1)*8));}
  gl.bindBuffer(gl.ARRAY_BUFFER,null);if(m.lod)for(const c of TerrainLOD.touching(m.lod,i0,j0,i1,j1))TerrainLOD.measure(m.lod,c,k=>V[k*8+1]); // the chunks' height range and error follow the edit
  SHADOW.dirty=true;return true;}
/* DRAWING THE TERRAIN (terrainlod.js). Only the chunks inside the view (vp: the pass's projection × view) are drawn, each at
 * the coarsest level whose error is under about a pixel and a half on the screen and whose triangles stay small enough to
 * carry the shading — so flat ground far away is a handful of triangles and the ground at your feet is every LiDAR cell.
 * A shadow pass passes the level to use (fixed: a depth map is kept for many frames, so it must not follow the camera).
 * The hillshade is an analysis of the surface as delivered and is always drawn in full. */
const TLOD={on:true,tol:1.5,maxPx:16,sel:null,stats:{chunks:0,of:0,triangles:0,full:0}};
try{TLOD.on=localStorage.getItem('ozone.terrainlod')!=='0';}catch(e){}
const multiDraw=gl.getExtension('WEBGL_multi_draw');
function drawTerrain(vp,fixed){const m=terrainMesh;if(!m)return;gl.uniform1i(gl.getUniformLocation(terrainProgram,'uKind'),0);gl.bindVertexArray(m.vao);
  const T=m.lod;if(!T){gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0);return;}
  const P=TerrainLOD.planes(vp),w=T.w,h=T.h,cx=S.width/(w-1),cz=S.depth/(h-1),c=S.camera,px=canvas.height/(2*Math.tan(rad(35))),flat=fixed!=null||!TLOD.on||S.hillshade;
  const box=ch=>[(ch.i0/(w-1)-.5)*S.width,ch.ymin,(ch.j0/(h-1)-.5)*S.depth,((ch.i0+ch.mi)/(w-1)-.5)*S.width,ch.ymax,((ch.j0+ch.mj)/(h-1)-.5)*S.depth];
  const level=(ch,index)=>{if(flat)return fixed||0;const b=box(ch),dx=Math.max(b[0]-c.x,0,c.x-b[3]),dy=Math.max(b[1]-c.y,0,c.y-b[4]),dz=Math.max(b[2]-c.z,0,c.z-b[5]),d=Math.max(Math.hypot(dx,dy,dz),1);
    const priority=(S.mode==='walk'||S.mode==='drive')?.86:(S.mode==='fly'?1:1.13);
    const prior=TLOD.sel?.lod[index]??0;
    let l=0;
    while(l+1<ch.levels){
      const band=prior>l?1.12:.92;
      if(ch.err[l+1]*px/d>TLOD.tol*priority*band||Math.max(cx,cz)*(2<<l)*px/d>TLOD.maxPx*priority*band)break;
      l++;
    }
    return l;
  };
  const sel=TerrainLOD.select(T,level,ch=>{const b=box(ch);return TerrainLOD.boxInside(P,b[0],b[1]-1,b[2],b[3],b[4]+1,b[5]);},fixed==null?TLOD.sel:null);
  if(fixed==null){TLOD.sel=sel;const st=TLOD.stats;st.chunks=sel.chunks;st.of=T.chunks.length;st.triangles=sel.triangles;st.full=(w-1)*(h-1)*2;}
  if(multiDraw)multiDraw.multiDrawElementsWEBGL(gl.TRIANGLES,sel.count,0,gl.UNSIGNED_INT,sel.first,0,sel.n);
  else for(let k=0;k<sel.n;k++)gl.drawElements(gl.TRIANGLES,sel.count[k],gl.UNSIGNED_INT,sel.first[k]);}
function makeRibbon(fn,widthFn,offset){let verts=[],indices=[],steps=170;for(let i=0;i<=steps;i++){
  const x=-S.width*.5+S.width*(i/steps),z=fn(x),w=widthFn(x);for(let side of [-1,1]){let zz=clamp(z+side*w*.5,-S.depth*.5,S.depth*.5);verts.push(x,heightAt(x,zz)+offset,zz,0,1,0,0,0);}
  if(i<steps){let k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}}
  return makeStaticMesh(verts,indices);}
/* Hydrology (hydrology.js) on real terrain: channels, wet areas, open water. */
function computeHydro(){S.hydro=null;if(S.source==='demo'||!window.HRDEMHydro)return;
  // The model runs on the square plus its analysis halo (when the loader supplied one); every product is then cropped to the square.
  const g0=S.hgrid||{z:S.heights,n:N,hc:0},g=(typeof earthHydroGrid==='function'&&earthHydroGrid(g0))||g0,cx=S.width/(N-1),cz=S.depth/(N-1),NH=g.n,hc=g.hc;
  // Ground with no relief at all (the Scene Designer's empty flat site, procworld.js SITES) drains nowhere: there is nothing to model until it is sculpted.
  {let lo=Infinity,hi=-Infinity;for(let k=0;k<g.z.length;k++){const v=g.z[k];if(v<lo)lo=v;if(v>hi)hi=v;}if(hi-lo<.02)return;}
  const F=HRDEMHydro.compute(g.z,NH,cx,cz,{channelAreaM2:S.hyd.channelHa*1e4,waterMask:g.nodata,mappedLine:g.mappedLine,mappedWater:g.mappedWater,inflow:g.inflow});
  const crop=(src,T)=>{const o=new T(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++)o[j*N+i]=src[(j+hc)*NH+i+hc];return o;};
  const H={filled:crop(F.filled,Float32Array),wei:crop(F.wei,Float32Array),support:crop(F.support,Float32Array),water:crop(F.water,Uint8Array),waterKind:crop(F.waterKind,Uint8Array),
    chanDist:crop(F.chanDist,Float32Array),area:crop(F.area,Float32Array),strahler:crop(F.strahler,Uint8Array),channel:crop(F.channel,Uint8Array),dtw:crop(F.dtw,Float32Array),hand:crop(F.hand,Float32Array),profile:F.profile,haloM:hc*cx,inflow:g.inflow?g.inflow.length:0};
  const toXZ=k=>[((k%NH)-hc)/(N-1)*S.width-S.width/2,(((k/NH)|0)-hc)/(N-1)*S.depth-S.depth/2];
  H.lines=F.lines.flatMap(l=>clipRuns(l.cells.map(k=>[...toXZ(k),F.strahler[k]||1])));
  H.mappedLines=S.mapped?S.mapped.lines.flatMap(l=>clipRuns(densify(l,Math.max(cx,cz)).map(p=>[p[0],p[1],0]))):[];
  H.weiShow=new Float32Array(N*N);for(let k=0;k<N*N;k++)H.weiShow[k]=Number.isFinite(H.wei[k])&&H.support[k]>=F.profile.supportFloor?H.wei[k]:0;
  if(g===g0)S.dtw0={v:H.dtw,z:g0.z};else if(!S.dtw0||S.dtw0.z!==g0.z){const F0=HRDEMHydro.compute(g0.z,NH,cx,cz,{channelAreaM2:S.hyd.channelHa*1e4,waterMask:g0.nodata,mappedLine:g0.mappedLine,mappedWater:g0.mappedWater});S.dtw0={v:crop(F0.dtw,Float32Array),z:g0.z};}
  S.hydro=H;applyWeiThreshold();if(typeof displayHydro==='function')displayHydro();}
// Candidate wetland at the current threshold: mask, dashed boundary (the level set of the index), vegetation wetness, stats.
function applyWeiThreshold(){const H=S.hydro;if(!H)return;const cx=S.width/(N-1),cz=S.depth/(N-1),thr=S.hyd.thr;
  const c=HRDEMHydro.candidates(H.wei,H.support,N,cx*cz,thr,H.profile);H.cand=c.mask;
  H.boundary=HRDEMHydro.contourLines(c.field,N,thr).map(l=>l.map(p=>[(p[0]/(N-1)-.5)*S.width,(p[1]/(N-1)-.5)*S.depth]));
  H.wet=new Float32Array(N*N);for(let k=0;k<N*N;k++)H.wet[k]=H.water[k]?1:clamp((H.weiShow[k]-(thr-.15))/.3,0,1);
  const len=ls=>ls.reduce((s,l)=>{for(let q=1;q<l.length;q++)s+=Math.hypot(l[q][0]-l[q-1][0],l[q][1]-l[q-1][1]);return s;},0);
  let water=0,maxOrder=0;for(let k=0;k<N*N;k++){if(H.water[k])water++;if(H.strahler[k]>maxOrder)maxOrder=H.strahler[k];}
  H.stats={threshold:thr,wetlandHa:c.cells*cx*cz/1e4,wetlandPct:c.cells/(N*N)*100,wetlandPatches:c.patches,boundaryM:len(H.boundary),modelledChannelM:len(H.lines),mappedWatercourseM:len(H.mappedLines),
    openWaterPct:water/(N*N)*100,maxOrder,channelAreaM2:S.hyd.channelHa*1e4,haloM:H.haloM,mapped:!!S.mapped,
    globeRivers:S.mapped?S.mapped.lines.filter(l=>l.id!=null).length:0,inflowRivers:H.inflow||0};
  updateHydroPanel();}
const inSquare=p=>Math.abs(p[0])<=S.width/2&&Math.abs(p[1])<=S.depth/2;
function clipRuns(pts){const out=[];let run=[];for(const p of pts){if(inSquare(p))run.push(p);else{if(run.length>1)out.push(run);run=[];}}if(run.length>1)out.push(run);return out;}
function densify(l,step){const o=[l[0]];for(let q=1;q<l.length;q++){const a=l[q-1],b=l[q],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/step));for(let s=1;s<=n;s++)o.push([a[0]+(b[0]-a[0])*s/n,a[1]+(b[1]-a[1])*s/n]);}return o;}
const gridIndex=(x,z)=>clamp(Math.round((z/S.depth+.5)*(N-1)),0,N-1)*N+clamp(Math.round((x/S.width+.5)*(N-1)),0,N-1);
function fieldAt(arr,x,z){let sx=clamp((x/S.width+.5)*(N-1),0,N-1.00001),sz=clamp((z/S.depth+.5)*(N-1),0,N-1.00001);let i=Math.floor(sx),j=Math.floor(sz),u=sx-i,v=sz-j,k=j*N+i;return lerp(lerp(arr[k],arr[k+1],u),lerp(arr[k+N],arr[k+N+1],u),v);}
const CHANNEL_WIDTH=[0,.9,1.7,2.8,4.2,6];
// Wetland Evidence Index colour ramps: low (0.25–0.45), possible, likely, very likely (≥ 0.85).
const WEI_RAMPS=Object.fromEntries(Object.entries({
  blues:['Blue-green',['#bdd69e','#4da8a8','#1a6b9e','#0d3d80']],
  viridis:['Viridis',['#fde725','#35b779','#31688e','#440154']],
  heat:['Heat',['#ffeda0','#fd8d3c','#e31a1c','#67001f']],
  earth:['Earth to water',['#cdb273','#8cb266','#33998c','#144d99']],
  purples:['Purples',['#dadaeb','#9e9ac8','#6a51a3','#3f007d']],
  grey:['Greyscale',['#d9d9d9','#9e9e9e','#616161','#262626']],
}).map(([k,[label,hex]])=>[k,{label,hex,flat:new Float32Array(hex.flatMap(hexRgb))}]));
function hexRgb(h){const v=parseInt(h.slice(1),16);return[(v>>16&255)/255,(v>>8&255)/255,(v&255)/255];}
function chaikin(pts,times){for(let it=0;it<times;it++){const o=[pts[0]];for(let q=0;q<pts.length-1;q++){const a=pts[q],b=pts[q+1];o.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25,a[2]],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75,b[2]]);}o.push(pts[pts.length-1]);pts=o;}return pts;}
// A ribbon draped on the terrain. aBiome = (attr, type); attr is the point's own value, or the distance along the line when `dash`.
function addRibbon(verts,idx,pts,halfWidth,lift,type,dash){const base=verts.length/8;let dist=0;
  pts.forEach((p,q)=>{const a=pts[Math.max(0,q-1)],b=pts[Math.min(pts.length-1,q+1)],tx=b[0]-a[0],tz=b[1]-a[1],l=Math.hypot(tx,tz)||1,nx=-tz/l,nz=tx/l,w=typeof halfWidth==='function'?halfWidth(p):halfWidth;
    if(q)dist+=Math.hypot(p[0]-pts[q-1][0],p[1]-pts[q-1][1]);const y=heightAt(p[0],p[1])+lift;
    for(const sd of[-1,1])verts.push(clamp(p[0]+nx*w*sd,-S.width/2,S.width/2),y,clamp(p[1]+nz*w*sd,-S.depth/2,S.depth/2),0,1,0,dash?dist:p[2],type);
    if(q<pts.length-1){const k=base+q*2;idx.push(k,k+1,k+2,k+1,k+3,k+2);}});}
function addWaterCells(verts,idx,kind,type){const H=S.hydro,cx=S.width/(N-1),cz=S.depth/(N-1);
  for(let k=0;k<N*N;k++){if(H.waterKind[k]!==kind)continue;const x=(k%N/(N-1)-.5)*S.width,z=(((k/N)|0)/(N-1)-.5)*S.depth,y=heightAt(x,z)+.06,b=verts.length/8;
    for(const [dx,dz] of[[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]])verts.push(x+dx*cx,y,z+dz*cz,0,1,0,0,type);idx.push(b,b+2,b+1,b+1,b+2,b+3);}}
let mappedMesh,modelMesh,boundaryMesh,boundaryLine;
function buildHydroMeshes(){for(const m of[mappedMesh,modelMesh,boundaryMesh,boundaryLine])destroyMesh(m);mappedMesh=modelMesh=boundaryMesh=boundaryLine=null;const H=S.hydro;if(!H)return;
  const wide=S.hyd.style==='classified',mk=(v,i)=>v.length?makeStaticMesh(v,i):null;
  const ribbons=wide||!(S.chan.on&&window.HRDEMChannel); // in the natural style the channels (channel.js) draw the watercourses
  let v=[],i=[];if(ribbons)for(const l of H.lines)addRibbon(v,i,chaikin(l,2),p=>CHANNEL_WIDTH[Math.min(5,p[2])]*(wide?1.3:.5),.1,0);if(wide||typeof WATER==='undefined')addWaterCells(v,i,2,3);modelMesh=mk(v,i);
  // Mapped watercourses are skipped where they run through open water (lake centre lines).
  v=[];i=[];if(ribbons)for(const l of H.mappedLines)for(const run of splitWhere(l,p=>H.water[gridIndex(p[0],p[1])]))addRibbon(v,i,run,wide?2.4:1.3,.14,2);if(wide||typeof WATER==='undefined')addWaterCells(v,i,1,1);mappedMesh=mk(v,i);
  // The wetland boundary is a SUBTLE line: a 12 cm translucent ribbon draped on the ground (resampled every 0.75 m, so it follows
  // every hummock and hollow instead of spanning them), plus a faint hairline that keeps it legible from far off.
  const drape=l=>densify(chaikin(l.map(p=>[p[0],p[1],0]),2),.75); // densify: resample so the line follows the ground between vertices
  v=[];i=[];for(const l of H.boundary)addRibbon(v,i,drape(l),.06,.035,0,true);boundaryMesh=mk(v,i);
  v=[];i=[];for(const l of H.boundary){const b=v.length/8,d=drape(l);d.forEach((p,q)=>{v.push(p[0],heightAt(p[0],p[1])+.05,p[1],0,1,0,0,0);if(q)i.push(b+q-1,b+q);});}boundaryLine=mk(v,i);}

function splitWhere(pts,skip){const out=[];let run=[];for(const p of pts){if(!skip(p))run.push(p);else{if(run.length>1)out.push(run);run=[];}}if(run.length>1)out.push(run);return out;}
function buildRibbons(){destroyMesh(waterMesh);destroyMesh(trailMesh);waterMesh=null;trailMesh=null;buildHydroMeshes();buildChannelMeshes();if(S.source==='demo'){
    if(!CHAN.net)waterMesh=makeRibbon(riverZ,x=>6+2.7*Math.sin(x*.031),.20);
    trailMesh=makeRibbon(trailZ,x=>2.0+.65*Math.sin(x*.017),.24);}}
/* ===================================================================== WATERCOURSE CHANNELS (channel.js)
 * Every watercourse — mapped (NSTDB), modelled from the DEM, or the demonstration stream — becomes a channel cut INTO the terrain:
 * the surface grid is carved (`S.carved`, which `surfaceGrid` returns), and three separately adjustable surfaces are drawn over
 * it at finer resolution: the BED (substrate by position and unit), the BANKS with an apron that fades into the ground (exposed
 * soil and roots, undercuts, sod), and the WATER (level by season or slider, depth-toned, riffles foaming). Cobbles, boulders,
 * large wood and root wads are placed as instances, and a riparian zone field steers the ground vegetation and the plant
 * communities (bare active channel, sedges and rushes at the water, grasses and ferns on the banks, shrubs above). */
const CHAN={net:null,mesh:{},field:null,inst:null,summary:null,ms:0};
const CHAN_STAGE={spring:.75,summer:.45,autumn:.55};
function baseGrid(){return S.design||S.surf||{values:S.heights,w:N,h:N};}
// The SOURCE surface: the terrain as delivered (and smoothed), before any earthworks. Never written by an edit.
function sourceGrid(){return S.surf||{values:S.heights,w:N,h:N};}
function sampleGrid(g,x,z){const w=g.w,v=g.values;let sx=clamp((x/S.width+.5)*(w-1),0,w-1.00001),sz=clamp((z/S.depth+.5)*(g.h-1),0,g.h-1.00001);const i=Math.floor(sx),j=Math.floor(sz),u=sx-i,t=sz-j,k=j*w+i;return lerp(lerp(v[k],v[k+1],u),lerp(v[k+w],v[k+w+1],u),t);}
function chanStage(){return S.chan.stage!=null?S.chan.stage:CHAN_STAGE[(window.VegApp&&VegApp.state.settings.season)||'summer']||.3;}
function channelLines(){
  if(S.source==='demo'){const pts=[];for(let x=-S.width/2-4;x<=S.width/2+4;x+=2)pts.push([x,riverZ(x)]);return[{pts,source:'demo',order:4,sinuous:true}];}
  const H=S.hydro;if(!H)return[];const lines=[],minA=S.chan.minHa*1e4,cell=S.width/(N-1);
  const areaAt=(x,z)=>{const i=Math.round((x/S.width+.5)*(N-1)),j=Math.round((z/S.depth+.5)*(N-1));let a=0;for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){const ii=clamp(i+di,0,N-1),jj=clamp(j+dj,0,N-1);a=Math.max(a,H.area[jj*N+ii]);}return a;};
  if(S.hyd.mapped)for(const l of H.mappedLines)for(const run of splitWhere(l,p=>H.water[gridIndex(p[0],p[1])]))if(run.length>3)lines.push({pts:run,source:'mapped',order:3});
  // Modelled channels where nothing is mapped (within 8 m of a mapped line counts as mapped), from the smallest channel size up.
  const near=(x,z)=>{for(const l of lines)for(let q=0;q<l.pts.length;q+=2){const p=l.pts[q];if(Math.abs(p[0]-x)<8&&Math.abs(p[1]-z)<8&&Math.hypot(p[0]-x,p[1]-z)<8)return true;}return false;};
  if(S.hyd.model)for(const l of H.lines){let run=[];const flush=()=>{if(run.length*cell>10)lines.push({pts:run,source:'modelled',order:Math.max(...run.map(p=>p[2]||1))});run=[];};
    for(const p of l){if(areaAt(p[0],p[1])>=minA&&!H.water[gridIndex(p[0],p[1])]&&!near(p[0],p[1]))run.push(p);else flush();}flush();}
  CHAN.areaAt=areaAt;return lines;}
function buildChannels(){buildChannels0();if(typeof rebuildPonds==='function')rebuildPonds();}
function buildChannels0(){S.carved=null;CHAN.net=null;CHAN.field=null;CHAN.inst=null;CHAN.summary=null;
  if(!window.HRDEMChannel)return;const extra=typeof watercourseLines==='function'?watercourseLines():[];if(!S.chan.on&&!extra.length)return;
  // Designed and sketched watercourses (watercourse-studio.js) are drawn whether or not the mapped and modelled ones are; where
  // one runs, the mapped or modelled line along it is left out so the channel is not cut twice.
  const t0=performance.now(),g=baseGrid();let lines=S.chan.on?channelLines():[];
  if(extra.length&&typeof watercourseCorridor==='function'){const kept=[];for(const l of lines)for(const run of splitWhere(l.pts,p=>watercourseCorridor(p[0],p[1])))if(run.length>3)kept.push({...l,pts:run});lines=kept;}
  lines=lines.concat(extra);if(!lines.length)return;
  const H=S.hydro,env={height:(x,z)=>sampleGrid(g,x,z),area:S.source==='demo'||!CHAN.areaAt?()=>4e6:(x,z)=>CHAN.areaAt(x,z)};
  const net=HRDEMChannel.buildNetwork(lines,env,{seed:S.seed,incision:S.chan.incision,stage:chanStage(),undercut:S.chan.undercut,meander:S.chan.meander,substrate:S.chan.substrate});
  if(!net.reaches.length)return;CHAN.net=net;
  S.carved={values:HRDEMChannel.carve(net,g,S.width,S.depth),w:g.w,h:g.h};
  CHAN.inst=HRDEMChannel.scatter(net);CHAN.summary=HRDEMChannel.summary(net);CHAN.field=riparianField(net);CHAN.ms=performance.now()-t0;
  console.log(`[channels] ${net.reaches.length} reaches, ${Math.round(CHAN.summary.lengthM)} m, ${Math.round(CHAN.summary.positionShare*100)}% on a DEM channel, ${Math.round(CHAN.summary.measuredShare*100)}% banks measured, in ${Math.round(CHAN.ms)} ms`);}
// Riparian zones on the analysis grid (0 none · 1 water · 2 bar · 3 low bank · 4 bank · 5 bank top · 6 floodplain), with the
// distance beyond the active channel's edge and the height above the water — read by placement every time the forest is built.
function riparianField(net){const zone=new Uint8Array(N*N),edge=new Float32Array(N*N).fill(1e9),hab=new Float32Array(N*N).fill(1e9),Z={water:1,bar:2,lowbank:3,bank:4,top:5,floodplain:6,none:0};
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;for(const r of net.reaches)for(const q of r.st){x0=Math.min(x0,q.x);x1=Math.max(x1,q.x);z0=Math.min(z0,q.z);z1=Math.max(z1,q.z);}
  const pad=net.maxHw+16,i0=clamp(Math.floor(((x0-pad)/S.width+.5)*(N-1)),0,N-1),i1=clamp(Math.ceil(((x1+pad)/S.width+.5)*(N-1)),0,N-1),j0=clamp(Math.floor(((z0-pad)/S.depth+.5)*(N-1)),0,N-1),j1=clamp(Math.ceil(((z1+pad)/S.depth+.5)*(N-1)),0,N-1);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const x=(i/(N-1)-.5)*S.width,z=(j/(N-1)-.5)*S.depth,q=HRDEMChannel.query(net,x,z,rawHeightAt(x,z));if(!q)continue;const k=j*N+i;zone[k]=Z[q.zone];edge[k]=q.an-q.toe;hab[k]=q.hab;}
  return{zone,edge,hab};}
const chanZone=(x,z)=>CHAN.field?CHAN.field.zone[gridIndex(x,z)]:0;
const chanEdge=(x,z)=>CHAN.field?CHAN.field.edge[gridIndex(x,z)]:1e9;
// The three surfaces, uploaded with the vertical exaggeration applied (vertex layout: position, normal, attr4).
function makeChannelMesh(m){if(!m)return null;const v=new Float32Array(m.v),ve=S.ve,zr=S.min;if(ve!==1)for(let o=1;o<v.length;o+=10)v[o]=zr+(v[o]-zr)*ve;
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);
  for(const [nm,c,o] of[['aPos',3,0],['aNorm',3,12],['aAttr',4,24]]){const l=gl.getAttribLocation(channelProgram,nm);if(l<0)continue;gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,c,gl.FLOAT,false,40,o);}
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.i,gl.STATIC_DRAW);gl.bindVertexArray(null);return{vao,vb,ib,count:m.i.length};}
function buildChannelMeshes(){for(const k of['bed','banks','water']){const m=CHAN.mesh[k];if(m){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.vb);gl.deleteBuffer(m.ib);}CHAN.mesh[k]=null;}
  if(!CHAN.net)return;const M=HRDEMChannel.meshes(CHAN.net);for(const k of['bed','banks','water'])CHAN.mesh[k]=makeChannelMesh(M[k]);updateChannelPanel();}
const channelV=`#version 300 es
in vec3 aPos;in vec3 aNorm;in vec4 aAttr;uniform mat4 uProjection;uniform mat4 uView;
out vec3 vWorld;out vec3 vNorm;out vec4 vAttr;
void main(){vWorld=aPos;vNorm=aNorm;vAttr=aAttr;gl_Position=uProjection*uView*vec4(aPos,1.);}`;
const channelF=`#version 300 es
${commonFrag}
in vec4 vAttr;uniform int uChKind;uniform float uTime;uniform vec3 uSky;
vec2 h22(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
// Rounded stones: the nearest jittered cell centre and how far into the stone the point is (1 centre → 0 edge).
vec3 stones(vec2 p){vec2 i=floor(p),f=fract(p);float d1=8.,d2=8.;vec2 id=vec2(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=h22(i+g)*.8+.1,r=g+o-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;id=i+g;}else if(d<d2)d2=d;}
 return vec3(id,clamp((sqrt(d2)-sqrt(d1))*2.2,0.,1.));}
vec3 stoneColor(vec2 id){vec2 r=h22(id+3.7);vec3 c=mix(vec3(.42,.40,.37),vec3(.55,.47,.36),r.x);c=mix(c,vec3(.30,.31,.30),step(.7,r.y));c=mix(c,vec3(.72,.70,.64),step(.93,r.x));return c*(.8+.35*r.y);}
vec3 lightIt(vec3 base,vec3 n,float wet){vec3 L=normalize(uSunDir),V=normalize(uCamera-vWorld);float sh=sunShadow(vWorld+n*.08,.0015);
 vec3 c=base*ozLight(n,max(dot(n,L),0.),sh*atSky(vWorld,L),1.);
 c+=wet*vec3(.9,.88,.8)*pow(max(dot(reflect(-L,n),V),0.),40.)*.35*sh*uSunPower;return c;}
void main(){vec3 n=normalize(vNorm);float dist=length(vWorld-uCamera),far=smoothstep(25.,120.,dist);vec3 c;float alpha=1.;
 if(uChKind==0){
  // BED: stones sized by the grain (gravel ~3 cm to cobble ~20 cm), fines between them, organic deposits in pools; wet darker.
  float grain=vAttr.y,org=vAttr.z,wet=vAttr.w;float sc=mix(.025,.22,smoothstep(.25,.9,grain));
  vec3 s=stones(vWorld.xz/sc);vec3 fines=mix(vec3(.38,.34,.27),vec3(.52,.47,.36),groundNoise(vWorld.xz*7.));
  vec3 st=stoneColor(s.xy);float cover=smoothstep(.12,.55,grain)*smoothstep(0.,.25,s.z);
  vec3 b=mix(fines,st*(.75+.25*s.z),cover*(1.-far*.5));
  b=mix(b,mix(vec3(.16,.11,.06),vec3(.27,.18,.09),groundNoise(vWorld.xz*3.1)),org*.6*smoothstep(.42,.8,groundNoise(vWorld.xz*1.3+7.)));
  b*=mix(1.,.76,wet);vec3 nb=normalize(n+vec3((h22(s.xy).x-.5)*.6*s.z,0.,(h22(s.xy).y-.5)*.6*s.z)*(1.-far));
  c=lightIt(b,nb,wet);}
 else if(uChKind==1){
  // BANKS: wet gravel at the toe, exposed mineral soil in bands with roots where the bank is cut, sod at the top, the apron
  // fading into the terrain.
  float u=vAttr.y,expo=vAttr.z,fade=vAttr.w;float strata=groundNoise(vec2(vWorld.y*9.,(vWorld.x+vWorld.z)*.6));
  vec3 soil=mix(vec3(.36,.27,.17),vec3(.50,.38,.23),strata)*mix(.85,1.08,groundNoise(vWorld.xz*4.));
  float root=smoothstep(.82,.95,groundNoise(vec2((vWorld.x+vWorld.z)*13.,vWorld.y*2.)+groundNoise(vWorld.xz*2.)*2.));
  soil=mix(soil,vec3(.14,.10,.07),root*expo*.85);
  vec3 s=stones(vWorld.xz/.05);vec3 toe=stoneColor(s.xy)*.7*(.7+.3*s.z);
  vec3 sod=mix(vec3(.19,.27,.11),vec3(.33,.38,.16),groundNoise(vWorld.xz*1.7))*mix(.85,1.1,groundNoise(vWorld.xz*9.));
  float sodW=smoothstep(.62,.95,u)+(1.-expo)*smoothstep(.3,.8,u)*.6;
  vec3 b=mix(toe,soil,smoothstep(.02,.22,u));b=mix(b,sod,clamp(sodW,0.,1.));
  c=lightIt(b,n,1.-smoothstep(0.,.25,u));alpha=fade;}
 else{
  // WATER: depth-toned, animated ripples (faster and foaming on riffles and steps), sky by Fresnel, sun glint; shallow water
  // shows the bed through it.
  float depth=vAttr.x,flow=vAttr.y;vec2 p=vWorld.xz;float t=uTime*(.4+1.6*flow);
  float r0=groundNoise(p*1.7+vec2(t*.5,t*.3))*.6+groundNoise(p*4.3-vec2(t*.7,-t*.4))*.4,rx=groundNoise((p+vec2(.08,0.))*1.7+vec2(t*.5,t*.3))*.6+groundNoise((p+vec2(.08,0.))*4.3-vec2(t*.7,-t*.4))*.4,rz=groundNoise((p+vec2(0.,.08))*1.7+vec2(t*.5,t*.3))*.6+groundNoise((p+vec2(0.,.08))*4.3-vec2(t*.7,-t*.4))*.4;
  float chop=mix(.25,1.1,flow)*(1.-.7*far);vec3 wn=normalize(vec3((r0-rx)*chop*6.,1.,(r0-rz)*chop*6.));
  vec3 V=normalize(uCamera-vWorld),L=normalize(uSunDir);float fres=.04+.96*pow(1.-max(dot(V,wn),0.),5.);
  vec3 body=mix(vec3(.20,.31,.27),vec3(.03,.10,.12),smoothstep(.05,.8,depth));
  c=mix(body*(.5+.5*uSunPower),uSky,clamp(fres,0.,.8));c+=vec3(1.,.95,.85)*pow(max(dot(reflect(-L,wn),V),0.),120.)*uSunPower*(1.2+1.6*uHdr*(1.-smoothstep(8.,45.,dist)));
  float foam=flow*smoothstep(.72,.95,groundNoise(p*5.+vec2(t*1.3,t*.8))*.75+groundNoise(p*1.6)*.4)*smoothstep(.4,.05,depth)*step(.6,flow);
  c=mix(c,vec3(.9,.93,.92),foam*.55);alpha=clamp(mix(.5,.9,smoothstep(.0,.45,depth))+fres*.45+foam*.6,0.,1.);}
 frag=vec4(addFog(c),alpha);}`;
const channelProgram=makeProgram(channelV,channelF);
function drawChannels(proj,view,time){if(!CHAN.net)return;const M=CHAN.mesh;commonUniforms(channelProgram,proj,view,time);const U=n=>gl.getUniformLocation(channelProgram,n);
  uniform1(channelProgram,'uTime',time);const fc=getFogColor();uniform3(channelProgram,'uSky',[fc[0]*.62+.08,fc[1]*.72+.1,fc[2]*.8+.16]);gl.disable(gl.CULL_FACE);
  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-3);
  if(S.chan.bed&&M.bed){gl.uniform1i(U('uChKind'),0);gl.bindVertexArray(M.bed.vao);gl.drawElements(gl.TRIANGLES,M.bed.count,gl.UNSIGNED_INT,0);}
  if(S.chan.banks&&M.banks){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.uniform1i(U('uChKind'),1);gl.bindVertexArray(M.banks.vao);gl.drawElements(gl.TRIANGLES,M.banks.count,gl.UNSIGNED_INT,0);gl.disable(gl.BLEND);}
  gl.disable(gl.POLYGON_OFFSET_FILL);
  if(S.chan.water&&S.showWater!==false&&M.water){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.uniform1i(U('uChKind'),2);gl.bindVertexArray(M.water.vao);gl.drawElements(gl.TRIANGLES,M.water.count,gl.UNSIGNED_INT,0);gl.depthMask(true);gl.disable(gl.BLEND);}
  gl.enable(gl.CULL_FACE);gl.bindVertexArray(null);}
function updateChannelPanel(){const el=$('chanStats');if(!el)return;const s=CHAN.summary;
  if(!S.chan.on){el.textContent='Off: watercourses are drawn as ribbons on the terrain.';return;}
  if(!s){el.textContent=S.source==='demo'?'':'No watercourses here at this channel size (load real terrain to model them, or lower the smallest channel).';return;}
  const pct=v=>Math.round(v/Math.max(1,s.lengthM)*100),u=s.units;
  el.innerHTML=`${s.reaches} reach${s.reaches===1?'':'es'} · ${Math.round(s.lengthM).toLocaleString()} m of channel · ${Math.round(s.positionShare*100)}% placed on a channel the DEM shows, ${Math.round(s.measuredShare*100)}% with its banks measured; the rest reconstructed<br>`+
    `Reach types: ${Object.entries(s.regimes).filter(([,v])=>v>0).map(([k,v])=>k+' '+pct(v)+'%').join(' · ')}<br>Units: ${Object.entries(u).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+pct(v)+'%').join(' · ')}`+
    `<br>Water level ${Math.round(chanStage()*100)}% of bankfull depth · ${Math.round(s.wettedAreaM2).toLocaleString()} m² wetted · ${CHAN.inst.rocks.length} cobbles and boulders, ${CHAN.inst.wood.length} pieces of large wood`;}

/* Vegetation: red spruce, sugar maple, understorey shrubs and ground cover (ferns,
 * sedge tufts, bunchberry) are generated by trees.js — several seeded variants per
 * species, each with up to three levels of detail. Instances are re-bucketed by
 * camera distance as the camera moves; ground cover fades out with distance. */
const _t0=performance.now(),treeAtlas=VegAtlas.buildAtlas(),treeModelData=HRDEMTrees.buildModels(),REG=VegAtlas.REG;console.log('[trees] foliage atlas + shrub and ground-plant models built in '+Math.round(performance.now()-_t0)+' ms');
const regVec=r=>[r.u0,r.v0,r.u1,r.v1];
treeModelData.tallshrub=treeModelData.shrub;
/* TREES AND FERNS come from the Procedural Vegetation Engine (veg/): one generator, one foliage atlas, one set of species
 * parameters for the Forest, Plant communities and the Plant Studio. Each Forest species is a veg species drawn in a few
 * variants [seed, growth form, (species), (stage)]; the Forest chooses a variant's growth form from where the tree stands.
 * 'young' is the engine's SAPLING stage (crowned to the ground, one branch order fewer): regeneration and seedlings are
 * drawn with it, so a 3 m fir is a young fir and not a mature one scaled down.
 * The models are generated in a worker after start-up (veg/worker.js) and appear as they arrive. */
const VEG_FOREST={
  spruce:{veg:'rspruce',v:[[1101,'forest'],[2207,'forest'],[3313,'forest'],[1407,'spire'],[1513,'spire'],[1619,'open'],[1723,'suppressed'],[7101,'young',null,'sapling'],[8101,'young',null,'sapling'],[9101,'young',null,'sapling'],[10101,'pole',null,'juvenile'],[11101,'pole',null,'juvenile'],[12101,'stunted',null,'juvenile'],[13101,'stunted',null,'juvenile']]},
  maple:{veg:'smaple',v:[[4409,'forest'],[5501,'forest'],[6607,'forest'],[4703,'open'],[4811,'slender'],[4919,'forked'],[5023,'crooked'],[7203,'young',null,'sapling'],[8203,'young',null,'sapling'],[9203,'young',null,'sapling'],[10203,'pole',null,'juvenile'],[11203,'pole',null,'juvenile']]},
  fir:{veg:'bfir',v:[[2111,'forest'],[2123,'forest'],[2137,'open'],[2141,'suppressed'],[7307,'young',null,'sapling'],[8307,'young',null,'sapling'],[9307,'young',null,'sapling'],[10307,'pole',null,'juvenile'],[11307,'pole',null,'juvenile'],[12307,'stunted',null,'juvenile'],[13307,'stunted',null,'juvenile']]},
  bspruce:{veg:'bspruce',v:[[2211,'forest'],[2221,'forest'],[2237,'suppressed'],[7409,'young',null,'sapling'],[8409,'young',null,'sapling'],[9409,'young',null,'sapling'],[10409,'pole',null,'juvenile'],[11409,'pole',null,'juvenile'],[12409,'stunted',null,'juvenile'],[13409,'stunted',null,'juvenile']]},
  wspruce:{veg:'wspruce',v:[[2311,'forest'],[2333,'forest'],[2341,'open'],[7511,'young',null,'sapling'],[8511,'young',null,'sapling'],[9511,'young',null,'sapling'],[10511,'pole',null,'juvenile'],[11511,'pole',null,'juvenile'],[12511,'stunted',null,'juvenile'],[13511,'stunted',null,'juvenile']]},
  tamarack:{veg:'tamarack',v:[[2411,'forest'],[2423,'forest'],[2437,'open'],[7613,'young',null,'sapling'],[8613,'young',null,'sapling'],[9613,'young',null,'sapling'],[10613,'pole',null,'juvenile'],[11613,'pole',null,'juvenile'],[12613,'stunted',null,'juvenile'],[13613,'stunted',null,'juvenile']]},
  pine:{veg:'wpine',v:[[2511,'forest'],[2523,'forest'],[2537,'open'],[7717,'young',null,'sapling'],[8717,'young',null,'sapling'],[9717,'young',null,'sapling'],[10717,'pole',null,'juvenile'],[11717,'pole',null,'juvenile'],[12717,'stunted',null,'juvenile'],[13717,'stunted',null,'juvenile']]},
  redpine:{veg:'rpine',v:[[2711,'forest'],[2723,'forest'],[2737,'open'],[8213,'young',null,'sapling'],[9213,'young',null,'sapling'],[10213,'young',null,'sapling'],[11213,'pole',null,'juvenile'],[12213,'pole',null,'juvenile']]},
  jackpine:{veg:'jpine',v:[[2811,'forest'],[2823,'open'],[2837,'crooked'],[8317,'young',null,'sapling'],[9317,'young',null,'sapling'],[10317,'young',null,'sapling'],[11317,'pole',null,'juvenile'],[12317,'pole',null,'juvenile'],[13317,'stunted',null,'juvenile'],[14317,'stunted',null,'juvenile']]},
  hemlock:{veg:'hemlock',v:[[2611,'forest'],[2623,'forest'],[2637,'suppressed'],[7819,'young',null,'sapling'],[8819,'young',null,'sapling'],[9819,'young',null,'sapling'],[10819,'pole',null,'juvenile'],[11819,'pole',null,'juvenile']]},
  redmaple:{veg:'rmaple',v:[[5111,'forest'],[5123,'forest'],[5137,'open'],[5147,'crooked'],[7921,'young',null,'sapling'],[8921,'young',null,'sapling'],[9921,'young',null,'sapling'],[10921,'pole',null,'juvenile'],[11921,'pole',null,'juvenile'],[12921,'stunted',null,'juvenile'],[13921,'stunted',null,'juvenile']]},
  ybirch:{veg:'ybirch',v:[[5211,'forest'],[5227,'forest'],[5233,'open'],[8023,'young',null,'sapling'],[9023,'young',null,'sapling'],[10023,'young',null,'sapling'],[11023,'pole',null,'juvenile'],[12023,'pole',null,'juvenile']]},
  wbirch:{veg:'wbirch',v:[[5311,'forest'],[5323,'forest'],[5333,'crooked'],[8127,'young',null,'sapling'],[9127,'young',null,'sapling'],[10127,'young',null,'sapling'],[11127,'pole',null,'juvenile'],[12127,'pole',null,'juvenile'],[13127,'stunted',null,'juvenile'],[14127,'stunted',null,'juvenile']]},
  // Ground ferns: wood ferns of the dry-to-moist floor, and the tall ferns of wet ground under cover.
  fern:{veg:'nyfern',ground:true,v:[[8101,null,'nyfern'],[8202,null,'nyfern'],[8303,null,'sensitive'],[8404,null,'bracken']]},
  tallfern:{veg:'cinnamon',ground:true,v:[[8505,null,'cinnamon'],[8606,null,'ostrich'],[8707,null,'interrupted']]},
  // SHRUBS, grown by the same engine (veg/trees.js SHRUB_PRESETS). A key is a ROLE in the forest — a tall wet-ground clump,
  // a tall shrub, an understorey shrub, a low heath — filled by several species; `size` (m) is the height a variant suits,
  // so a 0.4 m heath is a blueberry and a 0.9 m one a huckleberry, laurel or rhodora.
  alder:{veg:'alder',shrub:true,name:'Alder',spec:{lod:[50,120,Infinity],fade:0},v:[[9101],[9103],[9107,null,null,'juvenile'],[9109,null,null,'senescent']],size:[[2.6,9],[2.6,9],[0,2.8],[3.6,9]]},
  tallshrub:{veg:'witherod',shrub:true,name:'Tall shrub',spec:{lod:[50,120,Infinity],fade:0},v:[[9201],[9203,null,'mtnholly'],[9207,null,'mtnholly'],[9209],[9211,null,'alder','juvenile']],size:[[0,9],[0,9],[0,9],[0,9],[0,3]]},
  shrub:{veg:'hobblebush',shrub:true,name:'Shrub',spec:{lod:[24,80,160],fade:160},v:[[9301],[9303],[9305,null,null,'juvenile'],[9307,null,'witherod','juvenile'],[9309,null,'mtnholly','juvenile'],[9311,null,'witherod']],size:[[.9,2.4],[.9,2.4],[0,1.3],[.8,9],[1,9],[1.6,9]]},
  heath:{veg:'blueberry',shrub:true,name:'Heath',spec:{lod:[16,60,140],fade:140},v:[[9401],[9403],[9405,null,null,'senescent'],[9407,null,'huckleberry'],[9409,null,'huckleberry','juvenile'],[9411,null,'laurel'],[9413,null,'rhodora']],size:[[0,.5],[0,.5],[.3,.65],[.5,9],[.35,.7],[.45,9],[.55,9]]},
};
/* X-ray colours by species (one hue per tree species, so a stand's composition reads at a glance), and by kind for the rest. */
const XRAY_COLORS={rspruce:[.10,.62,.47],bfir:[.40,.75,.18],bspruce:[.06,.36,.26],wspruce:[.46,.44,.80],hemlock:[.30,.73,.84],wpine:[.70,.47,.13],rpine:[.86,.30,.12],jpine:[.55,.62,.10],tamarack:[.90,.67,.0],
  smaple:[.85,.37,.0],rmaple:[.91,.16,.54],ybirch:[.96,.84,.1],wbirch:[.95,.95,.95],
  fern:[.62,.80,.45],shrub:[.66,.58,.42],ground:[.55,.70,.50],dead:[.48,.36,.26],rock:[.55,.55,.55]};
const XRAY_KIND={nyfern:'fern',sensitive:'fern',bracken:'fern',cinnamon:'fern',ostrich:'fern',interrupted:'fern',fern:'fern',tallfern:'fern',
  shrub:'shrub',alder:'shrub',heath:'shrub',tallshrub:'shrub',sapling:'shrub',forb:'ground',grass:'ground',sedge:'ground',rush:'ground',cattail:'ground',
  snag:'dead',log:'dead',stump:'dead',rock:'rock'};
function xraySpecies(g){return g.veg?.species||g.desc?.species||g.name;}
function xrayColor(g){if(!g.xcol){const k=xraySpecies(g);g.xcol=XRAY_COLORS[k]||XRAY_COLORS[XRAY_KIND[k]]||XRAY_COLORS[XRAY_KIND[g.name]]||(VegTrees.WORLD_PRESETS[k]&&VegTrees.speciesMeta(k).xray)||[.6,.6,.6];}return g.xcol;} // a registered species (veg/species-world.js) brings its own hue
const VEG_APP_KEY={};for(const k in VEG_FOREST)if(!VEG_FOREST[k].ground&&!VEG_FOREST[k].shrub)VEG_APP_KEY[VEG_FOREST[k].veg]=k; // engine species → forest key
const VEG_TREES=Object.keys(VEG_FOREST).filter(k=>!VEG_FOREST[k].ground&&!VEG_FOREST[k].shrub);
/* The renderer's description of a veg species (bark texture layer, foliage atlas region, wind, translucency, the season's
 * leaf colour) — shared by the Forest's groups and Plant communities' (vegapp.js), so one species draws one way. */
function vegRenderSpec(species,season='summer',o={}){const tree=!!VegTrees.presetOf(species),m=tree?VegTrees.treeMaterial(species,season):VegFerns.fernMaterial(species,season),mid=[0,1,2].map(k=>(m.leafA[k]+m.leafB[k])/2);
  return{name:VegEngine.speciesName(species),veg:species,girth:tree?1:0,lod:o.lod||(tree?[50,120,Infinity]:[14,34,80]),fade:o.fade??(tree?0:80),tint:tree?[[.9,.95,.9],[1.08,1.05,.96]]:[[.85,.92,.82],[1.06,1.06,.94]],
    bark:[m.bark.map(v=>v*.7),m.bark.map(v=>Math.min(1,v*1.25))],barkStyle:m.type==='conifer'?0:1,barkLayer:m.barkLayer,barkTint:m.barkTint,wind:o.wind||m.wind,trans:m.trans,
    proj:m.proj||regVec(REG.fern[0]),projScale:m.projScale||1,avg:treeAtlas.avg[m.atlas]||mid,leaf:[m.leafA,m.leafB],recolor:m.recolor||[...mid,0],season};}
function vegForestDesc(name,i){const F=VEG_FOREST[name],[seed,form,sp,stage]=F.v[i];return{species:sp||F.veg,stage:stage||'mature',seed,form:form&&form!=='young'&&form!=='pole'?form:undefined,quality:1};}
const SPECIES={
  ...Object.fromEntries(Object.keys(VEG_FOREST).map(k=>{const F=VEG_FOREST[k],r=vegRenderSpec(F.veg,'summer',F.spec||{});if(F.name)r.name=F.name;return[k,r];})),
  sedge:{lod:[10,65],fade:65,tint:[[.85,.92,.75],[1.15,1.08,.80]],bark:[[.3,.3,.2],[.4,.4,.3]],barkStyle:1,wind:[.10,.02,3.3],trans:.4,proj:regVec(REG.fern[0]),projScale:1,avg:[.33,.40,.19]},
  forb:{lod:[10,45],fade:45,tint:[[.85,.95,.85],[1.10,1.10,1.]],bark:[[.3,.3,.2],[.4,.4,.3]],barkStyle:1,wind:[0,.01,3.],trans:.3,proj:regVec(REG.forb[0]),projScale:1,avg:[.32,.42,.24]},
  grass:{lod:[10,55],fade:55,tint:[[.95,.98,.70],[1.25,1.15,.78]],bark:[[.3,.3,.2],[.4,.4,.3]],barkStyle:1,wind:[.12,.02,3.6],trans:.4,proj:regVec(REG.fern[0]),projScale:1,avg:[.40,.43,.20]},
  rush:{lod:[10,60],fade:60,tint:[[.80,.95,.80],[1.0,1.10,.85]],bark:[[.3,.3,.2],[.4,.4,.3]],barkStyle:1,wind:[.06,.01,2.6],trans:.3,proj:regVec(REG.fern[0]),projScale:1,avg:[.22,.36,.20]},
  snag:{girth:1,lod:[60,Infinity],fade:0,tint:[[.9,.9,.9],[1.05,1.05,1.05]],bark:[[.3,.3,.3],[.5,.5,.5]],barkStyle:0,barkLayer:2,wind:[0,0,0],trans:0,proj:regVec(REG.fern[0]),projScale:1,avg:[.4,.4,.38]},
  log:{lod:[90],fade:90,tint:[[.85,.85,.85],[1.1,1.1,1.1]],bark:[[.2,.15,.1],[.4,.3,.2]],barkStyle:0,barkLayer:0,moss:.55,wind:[0,0,0],trans:0,proj:regVec(REG.fern[0]),projScale:1,avg:[.3,.25,.2]},
  stump:{lod:[80],fade:80,tint:[[.85,.85,.85],[1.1,1.1,1.1]],bark:[[.2,.15,.1],[.4,.3,.2]],barkStyle:1,barkLayer:1,moss:.55,wind:[0,0,0],trans:0,proj:regVec(REG.fern[0]),projScale:1,avg:[.3,.25,.2]},
  rock:{lod:[25,80,160],fade:160,tint:[[.9,.9,.9],[1.1,1.1,1.1]],bark:[[.4,.4,.4],[.6,.6,.6]],barkStyle:0,barkLayer:5,moss:.4,wind:[0,0,0],trans:0,proj:regVec(REG.fern[0]),projScale:1,avg:[.45,.45,.43]},
  cattail:{lod:[17,110],fade:110,tint:[[.85,.95,.75],[1.10,1.10,.80]],bark:[[.26,.15,.08],[.40,.25,.14]],barkStyle:0,barkLayer:-1,wind:[.05,.01,2.2],trans:.4,proj:regVec(REG.fern[0]),projScale:1,avg:[.36,.46,.22]},
};
// Birch bark: chalk-white, with dark horizontal lenticels, a few black branch scars and faint peeling bands. Returns [r,g,b,height] in 0..1.
/* Birch bark, drawn (no CC0 photograph of birch bark was found). kind 0 WHITE (paper) birch: chalk-white sheets in thin
 * horizontal bands, dark lens-shaped lenticels of many lengths, black "eyebrow" scars under old branch stubs, and places where
 * the outer sheet has peeled back to the salmon-tan bark beneath. kind 1 YELLOW birch: bronze to golden-yellow, lustrous,
 * shredding in fine horizontal ribbons, with longer lenticels and few scars. Returns [r, g, b, relief]; tiles both ways. */
function birchBark(u,v,pn,kind){const Y=kind===1,h1=(n,s)=>{const t=Math.sin(n*127.1+s*311.7)*43758.5453;return t-Math.floor(t);},wr=d=>{d=Math.abs(d)%1;return d>.5?1-d:d;},ss=(a,b,x)=>smooth(clamp((x-a)/(b-a),0,1));
  const vv=v+(pn(u,v,5,9,44)-.5)*.016,band=pn(u,vv,2,26,41),sheet=pn(u,vv,3,90,45),fine=pn(u,v,70,160,42),blotch=pn(u,v,4,5,43);
  // lenticels: three sizes of dark horizontal lens, a few to a row
  let dark=0;
  for(const [rows,seed,thick,lmin,lmax,per,str] of Y?[[40,1,.26,.06,.3,2,.6],[84,2,.3,.02,.1,3,.5],[150,3,.34,.01,.04,3,.3]]:[[34,1,.3,.05,.22,2,.95],[70,2,.32,.02,.09,3,.85],[130,3,.36,.008,.03,3,.55]]){
    const y=vv*rows,row=((Math.floor(y)%rows)+rows)%rows,dv=Math.abs(y-Math.floor(y)-.5);
    for(let k=0;k<per;k++){if(h1(row,seed*10+k)>.62)continue;const len=lmin+(lmax-lmin)*Math.pow(h1(row,seed*20+k),2),du=wr(u-h1(row,seed*30+k))/(len*.5);if(du>=1)continue;
      const tk=thick*(1-du*du)*(.6+.4*h1(row,seed*40+k));dark=Math.max(dark,str*(1-ss(tk*.55,tk,dv)));}}
  // branch scars: a knot with drooping "eyebrows" either side
  let scar=0;const SC=Y?[[.22,.37,.7],[.71,.83,.6]]:[[.31,.62,1],[.78,.18,.85],[.06,.9,.7],[.55,.4,.6]];
  for(const [cu,cv,sz] of SC){const dx=wr(u-cu)/(.085*sz),dy=((v-cv+1.5)%1-.5)/(.034*sz);if(dx>1.2)continue;
    const brow=1-ss(.12,.3+.5*(1-dx),Math.abs(dy-dx*1.5)),knot=1-ss(.5,1,Math.hypot(dx*2.6,dy*.8-.2));scar=Math.max(scar,Math.max(brow*(1-ss(.6,1.1,dx)),knot));}
  // peeling: where the outer sheet has come away, the bark beneath; a curled, shadowed lip along the lower edge
  const pv=pn(u,vv,Y?4:3,Y?22:12,47)+.14*(pn(u,v,14,60,49)-.5),p0=Y?.66:.74,peel=ss(p0,p0+.035,pv),lip=ss(p0-.05,p0,pv)*(1-peel);
  const shred=Y?ss(.62,.8,pn(u,vv,7,150,48)):ss(.72,.86,pn(u,vv,5,120,48))*.5;
  let r,g,b;
  if(Y){const t=.5+.5*band;r=lerp(.64,.84,t);g=lerp(.50,.70,t);b=lerp(.24,.40,t);const sil=ss(.5,.8,blotch)*.45;r=lerp(r,.74,sil);g=lerp(g,.70,sil);b=lerp(b,.58,sil);
    const k=1+.22*(sheet-.5)+.1*(fine-.5)+.3*shred;r*=k;g*=k;b*=k*(1-.15*shred);
    r=lerp(r,.52,peel*.8);g=lerp(g,.37,peel*.8);b=lerp(b,.18,peel*.8);const d=clamp(dark+scar*1.1,0,1);r=lerp(r,.20,d);g=lerp(g,.13,d);b=lerp(b,.07,d);}
  else{const base=.9+.07*(band-.5)+.05*(fine-.5);r=base;g=base*.985;b=base*.955;const pink=ss(.55,.85,sheet)*.5;r=lerp(r,.93,pink);g=lerp(g,.84,pink);b=lerp(b,.78,pink);
    const gr=ss(.58,.82,blotch)*.4;r=lerp(r,.70,gr);g=lerp(g,.71,gr);b=lerp(b,.68,gr);const k=1+.1*shred;r*=k;g*=k;b*=k;
    r=lerp(r,.86,peel*.85);g=lerp(g,.70,peel*.85);b=lerp(b,.56,peel*.85);const d=clamp(dark+scar*1.25,0,1);r=lerp(r,.10,d);g=lerp(g,.09,d);b=lerp(b,.085,d);}
  const sh=1-.3*lip;r*=sh;g*=sh;b*=sh;
  const hgt=clamp(.66+.12*(band-.5)+.1*(sheet-.5)+.12*shred-.22*peel+.2*lip-.45*clamp(dark,0,1)-.3*scar,0,1);
  return[clamp(r,0,1),clamp(g,0,1),clamp(b,0,1),hgt];}
/* Bark textures, generated once: three tiling 256² layers (rgb colour, alpha = relief height) in a texture array,
 * wrapped round each stem the way ez-tree maps its bark maps. 0 red spruce: reddish-brown scaly plates.
 * 1 sugar maple: grey, long interlacing vertical furrows. 2 deadwood: silver-grey, fine grain and drying checks. */
let barkTexture=(()=>{const W=256,L=7,LA=VegAtlas.BARK_LAYERS,px=new Uint8Array(W*W*4*LA); // 7 painted here; the baked tiles' layers (VegAtlas.BARK_TILES) start as copies of their stand-ins
  const h2=(i,j,s)=>{const t=Math.sin(i*127.1+j*311.7+s*74.7)*43758.5453;return t-Math.floor(t);};
  // Periodic value noise: period (px,py) cells across the tile, so the texture repeats without a seam.
  const pn=(u,v,fx,fy,s)=>{const x=u*fx,y=v*fy,i=Math.floor(x),j=Math.floor(y),a=smooth(x-i),b=smooth(y-j),g=(ii,jj)=>h2(((ii%fx)+fx)%fx,((jj%fy)+fy)%fy,s);
    return lerp(lerp(g(i,j),g(i+1,j),a),lerp(g(i,j+1),g(i+1,j+1),a),b);};
  // Periodic cellular distance: F1 and F2−F1 to jittered points, cells stretched by (fx, fy).
  const cell=(u,v,fx,fy,s)=>{const x=u*fx,y=v*fy,i=Math.floor(x),j=Math.floor(y);let d1=9,d2=9;
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const ii=i+a,jj=j+b,wi=((ii%fx)+fx)%fx,wj=((jj%fy)+fy)%fy,dx=ii+h2(wi,wj,s)-x,dy=jj+h2(wi,wj,s+3)-y,d=Math.hypot(dx,dy);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
    return[d1,d2-d1];};
  for(let l=0;l<L;l++)for(let j=0;j<W;j++)for(let i=0;i<W;i++){const u=i/W,v=j/W,o=(l*W*W+j*W+i)*4;let h,r,g,b,g2;
    if(l===0){const [,edge]=cell(u,v,7,5,1),fine=pn(u,v,48,48,2),plate=pn(u,v,7,5,5);h=clamp(smooth(clamp(edge*3.2,0,1))*.8+fine*.2,0,1);
      const tone=.55+.45*plate;r=lerp(.16,.50*tone,h);g=lerp(.10,.33*tone,h);b=lerp(.08,.24*tone,h);const li=smooth(clamp((pn(u,v,5,5,9)-.62)/.2,0,1))*h*.5;r=lerp(r,.47,li);g=lerp(g,.50,li);b=lerp(b,.42,li);}
    else if(l===1){const warp=(pn(u,v,4,3,11)-.5)*.09,ridge=1-Math.abs(2*pn(u+warp,v,14,2,12)-1),ridge2=1-Math.abs(2*pn(u+warp*.6,v,26,4,13)-1),fine=pn(u,v,64,24,14);
      h=clamp(Math.pow(ridge,1.6)*.62+ridge2*.22+fine*.16,0,1);const t=.75+.25*pn(u,v,6,4,15);r=lerp(.12,.52*t,h);g=lerp(.11,.50*t,h);b=lerp(.10,.45*t,h);}
    else if(l===3||l===6){const bb=birchBark(u,v,pn,l===6?1:0);h=bb[3];r=bb[0];g=bb[1];b=bb[2];}
    else if(l===4){const n1=pn(u,v,9,5,31),n2=pn(u,v,40,30,32),bl=1-smooth(clamp(Math.abs(2*pn(u,v,5,9,33)-1)*6,0,1));h=clamp(.6+.25*(n2-.5)-.3*bl,0,1);const t=.75+.25*n1;r=.50*t*(.7+.3*h);g=.50*t*(.7+.3*h);b=.47*t*(.7+.3*h);}
    else if(l===5){const a=pn(u,v,6,6,51),c2=pn(u,v,22,22,52),sp=pn(u,v,70,70,53);h=clamp(.5+.5*(a-.5)+.3*(c2-.5),0,1);const t=.45+.35*a+.12*sp;r=t;g=t*.98;b=t*.93;}
    else{const grain=pn(u,v,90,3,21),wave=pn(u,v,10,2,22),crack=1-smooth(clamp(Math.abs(2*pn(u+(wave-.5)*.05,v,18,1,23)-1)*9,0,1));
      h=clamp(.55+.3*(grain-.5)+.25*(wave-.5)-.55*crack,0,1);const t=.8+.2*wave;r=lerp(.20,.60*t,h);g=lerp(.19,.58*t,h);b=lerp(.18,.54*t,h);}
    px[o]=r*255;px[o+1]=g*255;px[o+2]=b*255;px[o+3]=h*255;}
  VegAtlas.fillBarkTiles(px,W,null,null);
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA,W,W,LA,0,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);return t;})();
/* Photographic textures (textures/, Poly Haven CC0), loaded after start-up. Until they arrive — or if they never do —
 * the generated bark and the procedural ground are used. Each layer keeps its colour in rgb and a relief height in
 * alpha, taken from the image's brightness. */
const TEX={barkPhoto:false,ground:null,groundN:null};
// One layer's pixels: colour in rgb, relief height (normalised brightness) in alpha.
// A layer's pixels: RGB the photograph, A its relief. With a scanned height map (him) the relief is the scan's; without one it is
// read off the photograph's brightness.
function layerPixels(ctx,im,size,him){let hd=null;if(him){ctx.clearRect(0,0,size,size);ctx.drawImage(him,0,0,size,size);hd=ctx.getImageData(0,0,size,size).data;}if(typeof im==='function'){const id=ctx.createImageData(size,size);im(id.data,size);ctx.putImageData(id,0,0);}else{ctx.clearRect(0,0,size,size);ctx.drawImage(im,0,0,size,size);}
  const d=ctx.getImageData(0,0,size,size).data,out=new Uint8Array(d.length),hgt=i=>hd?hd[i]:im.relief?d[i+3]:.3*d[i]+.59*d[i+1]+.11*d[i+2];let lo=255,hi=0;for(let i=0;i<d.length;i+=4){const y=hgt(i);if(y<lo)lo=y;if(y>hi)hi=y;}
  for(let i=0;i<d.length;i+=4){out[i]=d[i];out[i+1]=d[i+1];out[i+2]=d[i+2];out[i+3]=(hgt(i)-lo)/Math.max(1,hi-lo)*255;}return out;}
/* The ground layers, viewable and replaceable from Terrain ▸ Ground textures. A replacement is drawn into the same 512² layer
 * (so the shader is unchanged) and kept in this browser; Reset goes back to the shipped photograph. */
const GROUND_LAYERS=[{key:'litter',file:'ground_litter',label:'Forest litter',use:'under tree canopy'},{key:'moss',file:'ground_moss',label:'Moss',use:'forest floor patches, bog surface'},
  {key:'grass',file:'ground_grass',label:'Grass and open ground',use:'open ground, fields, clearings'},{key:'rock',file:'ground_rock',label:'Rock and stony soil',use:'steep ground, bare mineral soil'},
  {key:'mud',file:'ground_mud',label:'Mud and peat',use:'wet ground, pools'},
  // Land-class surfaces, used where GIS layers are loaded (the forest inventory's classes, roads):
  {key:'needles',file:'ground_needles',label:'Needle litter',use:'coniferous stands (spruce, fir, pine, hemlock, tamarack)'},{key:'gravel',file:'ground_gravel',label:'Gravel',use:'unpaved roads, shores and beaches'},
  {key:'asphalt',file:'ground_asphalt',label:'Asphalt',use:'paved roads'},{key:'lawn',file:'ground_lawn',label:'Lawn and field grass',use:'agriculture, meadows, old fields, yards, corridors'},
  {key:'heath',file:'ground_heath',label:'Heath',use:'blueberry barrens (tinted red-brown)'},{key:'urban',file:'ground_urban',label:'Urban hardstanding',use:'urban land, quarries, transport (with lawn patches)'},
  // Painted shore, lichen and disturbance biomes (paint.js):
  {key:'sand',file:'ground_sand',label:'Beach sand',use:'sand beaches, dunes; the bed of painted water'},{key:'cobble',file:'ground_cobble',label:'Cobble and pebbles',use:'cobble beaches, rock outcrops'},
  {key:'burnt',file:'ground_burnt',label:'Burnt ground',use:'burnt forest: char and ash'},{key:'lichen',file:'ground_lichen',label:'Reindeer lichen (Cladonia)',use:'lichen barrens and outcrops'},
  {key:'rockface',file:'ground_rockface',label:'Rock face',use:'steep rock faces and cut banks, laid on the face from the side'}];
function loadImage(src){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('image '+src));im.src=src;});}
function groundLayerSrc(l){try{return localStorage.getItem('ozone.groundtex.'+GROUND_LAYERS[l].key)||null;}catch(e){return null;}}
async function setGroundLayer(l,src,keep){if(!TEX.ground)return;const im=await loadImage(src||('textures/'+GROUND_LAYERS[l].file+'.jpg')),size=512,cv=document.createElement('canvas');cv.width=cv.height=size;
  const ctx=cv.getContext('2d',{willReadFrequently:true}),px=layerPixels(ctx,im,size);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.ground);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,l,size,size,1,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);groundRelief(l,im);
  if(keep){const k='ozone.groundtex.'+GROUND_LAYERS[l].key;try{if(src){ctx.clearRect(0,0,size,size);ctx.drawImage(im,0,0,size,size);localStorage.setItem(k,cv.toDataURL('image/jpeg',.88));}else localStorage.removeItem(k);}catch(e){showToast('Texture applied for this session (browser storage is full)');}}
  fillGroundTexList();}
/* The ground photographs' RELIEF: each one's normals and hollows worked out from it (naturekit.js prepMaterial, as City and Planet do
 * for theirs), one layer at a time once the photographs are in, so the page never waits for it. GROUND_AVG is each photograph's
 * mean colour — the shader's height blending and contrast are about it — and GROUND_RELIEF how strongly it stands up. */
const GROUND_AVG=new Float32Array([.508,.372,.231,.557,.44,.229,.568,.53,.365,.425,.418,.34,.209,.143,.074,.616,.502,.397,.565,.545,.505,.269,.276,.274,.592,.515,.349,.676,.578,.477,.577,.544,.502,.657,.578,.456,.484,.409,.319,.384,.335,.285,.682,.718,.617,.447,.42,.395]);
const GROUND_RELIEF=[1.5,1.2,1,2.2,1.4,1.2,2.6,.9,.9,1.2,1.3,.8,2.8,1.3,1,2.8];
function groundRelief(l,im,scan){const NK=window.OzoneNature;if(!NK||!NK.prepMaterial)return;const size=matchMedia('(pointer:coarse)').matches?256:512,cv=document.createElement('canvas');cv.width=cv.height=size;
  const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,size,size);const d=ctx.getImageData(0,0,size,size).data,m=[0,0,0];
  for(let i=0;i<d.length;i+=4)for(let q=0;q<3;q++)m[q]+=d[i+q];for(let q=0;q<3;q++)GROUND_AVG[l*3+q]=m[q]/(size*size*255);
  const R=NK.prepMaterial(d,size,[1,GROUND_RELIEF[l],.8,1,1]);
  if(scan&&TEX.ground){ // relief scanned with the photograph (gravel): its normals here, and its height with the colour, for the walk through the stones
    const px=(z)=>{const c=document.createElement('canvas');c.width=c.height=z;const x=c.getContext('2d',{willReadFrequently:true});return p=>{x.drawImage(p,0,0,z,z);return x.getImageData(0,0,z,z).data;};};
    NK.applyScan(R,px(size)(scan),1.5);const at=px(512),col=new Uint8Array(at(im)),hh=at(scan);for(let i=0;i<col.length;i+=4)col[i+3]=hh[i+2];
    gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.ground);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,l,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,col);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);}
  if(!TEX.groundN){const t=gl.createTexture(),T=gl.TEXTURE_2D_ARRAY,n=GROUND_LAYERS.length,flat=new Uint8Array(size*size*4*n);for(let i=0;i<flat.length;i+=4){flat[i]=flat[i+1]=128;flat[i+2]=flat[i+3]=255;}
    gl.bindTexture(T,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texStorage3D(T,Math.log2(size)+1,gl.RGBA8,size,size,n);gl.texSubImage3D(T,0,0,0,0,size,size,n,gl.RGBA,gl.UNSIGNED_BYTE,flat);
    gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)gl.texParameterf(T,an.TEXTURE_MAX_ANISOTROPY_EXT,4);TEX.groundN=t;}
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.groundN);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,l,size,size,1,gl.RGBA,gl.UNSIGNED_BYTE,R.normal);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);}
async function groundReliefs(){for(let l=0;l<GROUND_LAYERS.length;l++){try{const im=await loadImage(groundLayerSrc(l)||('textures/'+GROUND_LAYERS[l].file+'.jpg'));await new Promise(r=>setTimeout(r,60));if(gl.isContextLost())return;const k=GROUND_LAYERS[l].key,scan=!groundLayerSrc(l)&&window.OzoneNature?.SCANS?.[k]?await loadImage('textures/ground_'+k+'_n.jpg').catch(()=>null):null;groundRelief(l,im,scan);}catch(e){console.warn('[textures] no relief for '+GROUND_LAYERS[l].key,e);}}}
function fillGroundTexList(){const el=$('groundTexList');if(!el)return;el.innerHTML='';GROUND_LAYERS.forEach((L,l)=>{const custom=groundLayerSrc(l),row=document.createElement('div');row.className='tex-row';
  const img=document.createElement('img');img.src=custom||('textures/'+L.file+'.jpg');img.alt=L.label;img.title='Open full size';img.addEventListener('click',()=>window.open(img.src,'_blank'));
  const t=document.createElement('div');t.className='tex-text';const b=document.createElement('b');b.textContent=L.label;const sm=document.createElement('small');sm.textContent=(custom?'Your image · ':'Poly Haven photo · ')+L.use;t.append(b,sm);
  const acts=document.createElement('div');acts.className='tex-acts';const rep=document.createElement('button');rep.className='quiet-button';rep.textContent='Replace…';rep.addEventListener('click',()=>{const f=$('groundTexFile');f.dataset.layer=l;f.click();});acts.append(rep);
  if(custom){const rs=document.createElement('button');rs.className='quiet-button';rs.textContent='Reset';rs.addEventListener('click',()=>setGroundLayer(l,null,true));acts.append(rs);}
  row.append(img,t,acts);el.append(row);});}
/* `tiles` (the bark array only): VegAtlas.loadBarkTiles's pictures, laid in after the named layers — a tile that was not read
 * is a copy of its stand-in layer (VegAtlas.fillBarkTiles), so every layer a species can name has a picture. */
function loadTextureArray(names,size,heights,tiles){return Promise.all(names.map(n=>typeof n==='function'?n:new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('texture '+n));im.src='textures/'+n+'.jpg';})).concat(names.map(n=>heights&&typeof n==='string'&&heights.includes(n)?loadImage('textures/'+n+'_h.jpg').catch(()=>null):null))).then(all=>{const imgs=all.slice(0,names.length),hts=all.slice(names.length);
  const cv=document.createElement('canvas');cv.width=cv.height=size;const depth=imgs.length+(tiles?VegAtlas.BARK_TILES.length:0),ctx=cv.getContext('2d',{willReadFrequently:true}),px=new Uint8Array(size*size*4*depth);
  imgs.forEach((im,l)=>px.set(layerPixels(ctx,im,size,hts[l]),l*size*size*4));if(tiles)TEX.barkTiles=VegAtlas.fillBarkTiles(px,size,ctx,tiles);
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA,size,size,depth,0,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);
  const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)gl.texParameterf(gl.TEXTURE_2D_ARRAY,an.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));return t;});}
const birchPainter=kind=>{const f=(d,size)=>{const fx=(u,v,a,b,s)=>{const x=u*a,y=v*b,i=Math.floor(x),j=Math.floor(y),p=smooth(x-i),q=smooth(y-j),g=(ii,jj)=>{const t=Math.sin((((ii%a)+a)%a)*127.1+(((jj%b)+b)%b)*311.7+s*74.7)*43758.5453;return t-Math.floor(t);};return lerp(lerp(g(i,j),g(i+1,j),p),lerp(g(i,j+1),g(i+1,j+1),p),q);};
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){const c=birchBark(i/size,j/size,fx,kind),o=(j*size+i)*4;d[o]=c[0]*255;d[o+1]=c[1]*255;d[o+2]=c[2]*255;d[o+3]=c[3]*255;}};f.relief=true;return f;},paintBirch=birchPainter(0),paintYBirch=birchPainter(1);
function loadPhotoTextures(){
  // The barks' scanned normal maps, layer for layer with the bark photographs; a layer with none (birch, rock) is flat.
  // The baked tiles (layers 7 on) have none either and need no layers here: a layer past the array's end reads its LAST layer
  // (yellow birch: flat), so they take their relief from their height alone, like the birches.
  Promise.all(['bark_spruce','bark_maple','bark_dead',null,'bark_smooth',null,null].map(n=>n?loadImage('textures/'+n+'_n.jpg').catch(()=>null):null)).then(imgs=>{if(!imgs.some(Boolean))return;const size=512,cv=document.createElement('canvas');cv.width=cv.height=size;
    const ctx=cv.getContext('2d',{willReadFrequently:true}),px=new Uint8Array(size*size*4*imgs.length);imgs.forEach((im,l)=>{if(im){ctx.drawImage(im,0,0,size,size);px.set(ctx.getImageData(0,0,size,size).data,l*size*size*4);}else for(let o=l*size*size*4,e=o+size*size*4;o<e;o+=4){px[o]=px[o+1]=128;px[o+2]=px[o+3]=255;}});
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA,size,size,imgs.length,0,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);TEX.barkN=t;});
  // The bark array: the seven layers here, then the baked tiles (textures/bark/, VegAtlas.BARK_TILES).
  VegAtlas.loadBarkTiles(loadImage).then(tiles=>loadTextureArray(['bark_spruce','bark_maple','bark_dead',paintBirch,'bark_smooth','ground_rock',paintYBirch],512,['bark_spruce','bark_maple','bark_dead','bark_smooth'],tiles)).then(t=>{gl.deleteTexture(barkTexture);barkTexture=t;TEX.barkPhoto=true;}).catch(e=>console.warn('[textures] bark photos unavailable, using generated bark',e));
  loadTextureArray(GROUND_LAYERS.map(L=>L.file),512).then(t=>{TEX.ground=t;GROUND_LAYERS.forEach((L,l)=>{const c=groundLayerSrc(l);if(c)setGroundLayer(l,c,false).catch(()=>{});});fillGroundTexList();groundReliefs();}).catch(e=>console.warn('[textures] ground photos unavailable, using procedural ground',e));}
const useA2C=gl.getParameter(gl.SAMPLES)>0;
const atlasTexture=(()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,treeAtlas.width,treeAtlas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,treeAtlas.pixels);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));return t;})();
// The atlas's relief (veg/atlas.js): each painted leaf's and needle's lean off its card, and its depth in the spray.
const reliefTexture=(()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,treeAtlas.width,treeAtlas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,treeAtlas.relief);gl.generateMipmap(gl.TEXTURE_2D);treeAtlas.relief=null;
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t;})();
/* SCANNED LEAVES AND CONIFER PICTURES. The atlas is first painted with drawn leaves and shoots, so the page starts at once and
 * works offline; then the leaf scans (textures/leaves_*.png: ambientCG, CC0) and the conifer pictures (textures/conifers/:
 * rendered shoots, branchlets and pine tufts, each with a depth map) are read, the atlas is repainted with them — photographs
 * of real sugar maple-form, red maple-form and birch-form leaves on the same twigs, and the pictures in place of the painted
 * conifer shoots — and both textures are replaced in place. Whatever could not be read stays painted. The world species'
 * sprays (oak, ash, elm …) take their baked leaves (textures/leaves/, VegAtlas.LEAF_ART) in the same pass. */
const LEAF_SCANS={maple:['textures/leaves_maple.png',4,.56,[.56,.70,.52]],redmaple:['textures/leaves_redmaple.png',7,.6,[.80,.84,.74]],birch:['textures/leaves_birch.png',6,.93,[.58,.72,.46]]};
(async function loadLeafScans(){try{const scans={};
  await Promise.all(Object.entries(LEAF_SCANS).map(async([k,[src,n,blade,tone]])=>{try{scans[k]=VegAtlas.prepareScans(await loadImage(src),n,blade,tone);}catch(e){console.warn('[trees] leaf scan not read, drawn leaves kept: '+src);}}));
  Object.assign(scans,await VegAtlas.loadLeafArt(loadImage).catch(()=>({})));
  const pics=await VegAtlas.loadConiferPictures(loadImage).catch(()=>({})),picked=Object.keys(pics).filter(k=>pics[k].some(Boolean));
  if(!Object.keys(scans).length&&!picked.length)return;const t0=performance.now(),A=VegAtlas.buildAtlas(null,scans,pics);
  for(const [tex,px] of[[atlasTexture,A.pixels],[reliefTexture,A.relief]]){gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,A.width,A.height,0,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.generateMipmap(gl.TEXTURE_2D);}
  treeAtlas.pixels=A.pixels;for(const k in A.avg)if(treeAtlas.avg[k])for(let i=0;i<3;i++)treeAtlas.avg[k][i]=A.avg[k][i];treeAtlas.scanned=Object.keys(scans);treeAtlas.pictured=picked;
  SHADOW.dirty=true;window.dispatchEvent(new Event('ozone-atlas'));console.log('[trees] scanned leaves ('+treeAtlas.scanned.join(', ')+') and conifer pictures ('+picked.join(', ')+') painted into the atlas in '+Math.round(performance.now()-t0)+' ms');
 }catch(e){console.warn('[trees] scanned leaves and conifer pictures not used',e);}})();
function createModelVAO(vertices){const bb=[1e9,1e9,1e9,-1e9,-1e9,-1e9];for(let i=0;i<vertices.length;i+=10)for(let c=0;c<3;c++){const v=vertices[i+c];if(v<bb[c])bb[c]=v;if(v>bb[c+3])bb[c+3]=v;}
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);const stride=40;
  for(let [name,n,offset] of [['aPos',3,0],['aNorm',3,12],['aUV',2,24],['aPart',1,32],['aAO',1,36]]){let loc=attrib(treeProgram,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,stride,offset);}
  const ib=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferData(gl.ARRAY_BUFFER,32,gl.DYNAMIC_DRAW);
  for(let [name,offset] of [['iLocation',0],['iExtra',16]]){let loc=attrib(treeProgram,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,4,gl.FLOAT,false,32,offset);gl.vertexAttribDivisor(loc,1);}
  gl.bindVertexArray(null);return {vao,vb,ib,vertexCount:vertices.length/10,count:0,bb};}
// forestGroups[i] = {name, sp, lods:[model VAO per level of detail], data:Float32Array (8 floats per instance), n, buckets}
const forestGroups=[];for(const name of Object.keys(SPECIES)){
  if(VEG_FOREST[name])VEG_FOREST[name].v.forEach((v,i)=>{const desc=vegForestDesc(name,i);forestGroups.push({name,sp:i&&desc.species!==VEG_FOREST[name].veg?vegRenderSpec(desc.species,'summer',VEG_FOREST[name].spec||{}):SPECIES[name],lods:[],data:new Float32Array(0),n:0,buckets:[],veg:desc,tree:!VEG_FOREST[name].shrub&&!/fern|cinnamon/i.test(name+VEG_FOREST[name].veg)});});
  else treeModelData[name].forEach(m=>forestGroups.push({name,sp:SPECIES[name],lods:m.lods.map(createModelVAO),data:new Float32Array(0),n:0,buckets:[]}));}
/* Forest trees and ferns: generated off the main thread, uploaded as they arrive (main-thread fallback, one per tick).
 * VEGPOOL is a small pool of workers (veg/worker.js; fewer on small machines), kept while it has work and closed 20 s after its
 * last job; the hero models of placed trees (HERO, below) are built by the same pool. */
const VEGPOOL=(()=>{const size=clamp((navigator.hardwareConcurrency||2)-1,1,3),cbs=new Map(),q=[];let pool=null,failed=false,seq=0,rr=0,idle=0,pumping=false;
  const stop=()=>{if(pool)pool.forEach(w=>w.terminate());pool=null;};
  const rest=()=>{clearTimeout(idle);if(!cbs.size)idle=setTimeout(()=>{if(!cbs.size)stop();},20000);};
  const local=(desc,cb)=>{q.push([desc,cb]);if(pumping)return;pumping=true;const step=()=>{const j=q.shift();if(!j){pumping=false;return;}let r;try{r={plant:VegEngine.buildPlant(j[0])};}catch(e){r={error:e};}j[1](r);setTimeout(step,0);};setTimeout(step,0);};
  const start=()=>{if(pool||failed)return;const ws=[];try{for(let k=0;k<size;k++)ws.push(new Worker('veg/worker.js'));}catch(e){ws.forEach(w=>w.terminate());failed=true;return;}pool=ws;
    for(const w of pool){w.onmessage=e=>{const cb=cbs.get(e.data.id);cbs.delete(e.data.id);if(cb)cb(e.data.error?{error:e.data.error}:{plant:e.data.plant});rest();};
      w.onerror=e=>{if(failed)return;failed=true;console.warn('[trees] worker unavailable, generating on the main thread',e.message);stop();const left=[...cbs.values()];cbs.clear();left.forEach(cb=>cb({retry:true}));};}};
  return{build(desc,cb){if(!failed)start();if(!pool){local(desc,cb);return;}const id=++seq;clearTimeout(idle);cbs.set(id,r=>r.retry?local(desc,cb):cb(r));pool[rr++%pool.length].postMessage({id,desc});}};})();
const VEGLOAD={total:0,done:0,t0:0};
(function loadVegForest(){const todo=forestGroups.filter(g=>g.veg&&!g.lods.length);VEGLOAD.total=todo.length;VEGLOAD.t0=performance.now();if(!todo.length)return;
  const arrive=(g,plant)=>{g.lods=plant.lods.map(createModelVAO);g.triangles=plant.triangles;VEGLOAD.done++;updateLOD(true);SHADOW.dirty=true;
    if(VEGLOAD.done===VEGLOAD.total)console.log('[trees] '+VEGLOAD.total+' tree and fern models generated in '+Math.round(performance.now()-VEGLOAD.t0)+' ms');};
  // trees are queued before ferns, so the canopy fills in first
  for(const g of todo)VEGPOOL.build(g.veg,r=>{if(r.error)console.warn('[trees] model failed',g.veg,r.error);else arrive(g,r.plant);});})();
/* HERO TREES (veg/trees.js THE HERO LEVEL; herotrees.js): the few placed trees nearest the eye, in view and within ~30 m, are
 * drawn with a fourth model of single leaves and needle shoots in place of their near level. A group's hero model is built only
 * when one of its placed trees is chosen (off the main thread, by VEGPOOL), uploaded beside its levels (g.hero), and released
 * when none of its trees has been chosen for 15 s, or sooner to keep all hero models under HERO.cap bytes of GPU memory.
 * The main pass draws the chosen trees with it; the shadow pass draws them at their ordinary level (the tail of that level's
 * bucket, past m.vis): a shadow map is redrawn for the whole square, and the near level's crown casts nearly the same shadow. */
const HERO={cap:window.OzoneHero?OzoneHero.CAP_BYTES:0,bytes:0,keys:new Set(),stats:{trees:0,triangles:0,models:0,bytes:0,groups:[]},prof:null,seq:0};
function heroBytes(m){return m.vertexCount*40;}
const heroKey=(g,d,o)=>(g.hid||(g.hid=++HERO.seq))+':'+Math.round(d[o]*4)+','+Math.round(d[o+2]*4);
function releaseHero(g){const m=g.hero;if(!m)return;gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.vb);gl.deleteBuffer(m.ib);HERO.bytes-=heroBytes(m);g.hero=null;g.heroState=null;}
function heroEvict(now){for(const g of forestGroups)if(g.hero&&!g.hero.vis&&now-g.hero.used>15000)releaseHero(g);}
setInterval(()=>heroEvict(performance.now()),5000); // also while the eye stands still
function heroBudget(){const P=window.PERF,c=P&&P.cfg;if(!HERO.prof)HERO.prof=window.OzoneQuality?OzoneQuality.profile():{lowPower:false};
  return OzoneHero.budget({preset:c?c.preset:'balanced',lod:P?P.lodBias:1,lowPower:HERO.prof.lowPower,adaptive:!!(c&&c.adaptive),adapt:P?P.adapt:1,scene:document.body.dataset.env==='scene'});} // the Scene Editor: more, further, under a larger cap on a desktop (herotrees.js)
function requestHero(g){if(g.heroState)return;const desc=OzoneHero.heroDesc(g);if(!desc)return;g.heroState='pending';
  VEGPOOL.build(desc,r=>{const plant=r.plant;if(r.error||!plant||!plant.hero){g.heroState='failed';if(r.error)console.warn('[trees] hero model failed',desc,r.error);return;}
    if(!forestGroups.includes(g)){g.heroState=null;return;} // its group was disposed meanwhile (vegapp.js)
    const need=plant.hero.length*4;
    // room under the cap: the models not in use go first, the longest unused first
    if(HERO.bytes+need>HERO.cap)for(const o of forestGroups.filter(o=>o.hero&&o!==g&&!o.hero.vis).sort((a,b)=>a.hero.used-b.hero.used)){if(HERO.bytes+need<=HERO.cap)break;releaseHero(o);}
    if(HERO.bytes+need>HERO.cap){g.heroState='full';g.heroRetry=performance.now()+15000;return;}
    g.hero=createModelVAO(plant.hero);g.hero.used=performance.now();g.hero.tris=plant.heroTriangles;HERO.bytes+=heroBytes(g.hero);g.heroState='ready';
    console.log('[trees] hero model for '+(g.pv?g.key:g.name)+': '+plant.heroTriangles.toLocaleString()+' triangles, '+(heroBytes(g.hero)/1048576).toFixed(1)+' MB');updateLOD(true);});}
/* The placed trees to draw as heroes now: HERO.keys (a tree's key is its group and where it stands, so a tree keeps its key while
 * others are placed, moved or deleted around it). */
function chooseHeroes(c,fw,half){if(!window.OzoneHero)return HERO.keys;const B=heroBudget(),cands=[];
  if(B.n>0)forestGroups.forEach(g=>{if(!OzoneHero.eligible(g))return;const d=g.data;
    for(let i=g.placedFrom;i<g.n;i++){const o=i*8,dx=d[o]-c.x,dy=d[o+1]+d[o+3]*.5-c.y,dz=d[o+2]-c.z,dist=Math.sqrt(dx*dx+dy*dy+dz*dz);if(dist>B.range+OzoneHero.MARGIN)continue;
      const r=d[o+3]*.6+1,inView=dist<r*1.5||(dx*fw[0]+dy*fw[1]+dz*fw[2])/dist>Math.cos(Math.min(Math.PI,half+Math.atan(r/dist)));
      cands.push({key:heroKey(g,d,o),dist,inView,g});}});
  const keys=OzoneHero.select(cands,HERO.keys,{n:B.n,range:B.range}),now=performance.now();HERO.keys=keys;if(B.cap)HERO.cap=B.cap;
  for(const cd of cands)if(keys.has(cd.key)){const g=cd.g;if(g.heroState==='full'&&now>g.heroRetry)g.heroState=null;if(g.heroState==='failed')continue;if(!g.hero)requestHero(g);}
  heroEvict(now); // a model none of whose trees has been chosen for 15 s
  return keys;}
const groupsOf=name=>forestGroups.map((g,i)=>g.name===name?i:-1).filter(i=>i>=0);
let lodAnchor=null,lodLook=null;
/* Instances are bucketed by distance into each model's level of detail. Within a bucket the ones inside the view
 * cone come first: the main pass draws only those (m.vis), the shadow pass draws the whole bucket (m.count), so
 * shadows cast from behind the camera are kept. The cone is generous and re-sorted when the view turns ~7°. */
function updateLOD(force){const c=S.camera,v=getCameraView(),fw=[-v[2],-v[6],-v[10]];
  // Re-sorting every instance (and re-uploading every bucket) is a hitch; at speed it is done by time as well as distance,
  // about twice a second in the truck rather than every 4 m.
  const fast=S.mode==='drive'&&typeof DRIVE!=='undefined'?Math.abs(DRIVE.vf):0,
    moved=!lodAnchor||Math.hypot(c.x-lodAnchor[0],c.y-lodAnchor[1],c.z-lodAnchor[2])>=Math.max(4,fast*.55),turned=!lodLook||fw[0]*lodLook[0]+fw[1]*lodLook[1]+fw[2]*lodLook[2]<.9925;
  if(!force&&!moved&&!turned)return;
  // The shadow map is drawn from these buckets, so it follows them — at once when the scene changed, but while only the viewpoint
  // moves at most every second and a half: a shadow cast by a slightly coarser model is not seen, a redraw of the whole square is.
  if(force)SHADOW.dirty=true;else if(moved)SHADOW.soft=true;lodAnchor=[c.x,c.y,c.z];lodLook=fw;
  const aspect=canvas.width/Math.max(1,canvas.height),half=Math.atan(Math.tan(rad(35))*Math.hypot(1,aspect))+rad(18);
  const LB=window.PERF?PERF.lodBias:1; // perf.js: vegetation detail distance
  const heroKeys=chooseHeroes(c,fw,half),now=performance.now(),HS=HERO.stats;HS.trees=HS.triangles=HS.models=0;HS.groups=[];
  // The Scene Editor (body[data-env=scene]): a small site looked at closely: its trees keep their near level out to 90 m (60 m on a
  // touch device), the middle to four times as far (herotrees.js sceneLod), whatever the detail distance.
  const SCN=window.OzoneHero&&OzoneHero.sceneLod&&document.body.dataset.env==='scene'?{scene:true,lowPower:!!(HERO.prof&&HERO.prof.lowPower)}:null;
  for(const g of forestGroups){let lim=LB===1?g.sp.lod:g.sp.lod.map(v=>v*LB);if(SCN&&(g.pv?g.kind==='tree':g.tree))lim=OzoneHero.sceneLod(lim,SCN);const L=g.lods.length,d=g.data,counts=new Array(L).fill(0),hid=new Array(L).fill(0),small=L===3&&lim[2]===Infinity;if(!L)continue;
    // hero trees (HERO): drawn from g.heroBuf with the hero model; their ordinary level keeps them past m.vis, for the shadow pass
    const H=g.hero&&heroKeys.size&&window.OzoneHero&&OzoneHero.eligible(g)?g.hero:null,ht=H?(g.heroTail||(g.heroTail=[[],[],[]])):null;let hn=0;
    if(H){if(!g.heroBuf||g.heroBuf.length<d.length)g.heroBuf=new Float32Array(d.length);for(const t of ht)t.length=0;}
    for(let i=0;i<L;i++){if(!g.buckets[i]||g.buckets[i].length<d.length)g.buckets[i]=new Float32Array(d.length);if(!g.hidden)g.hidden=[];if(!g.hidden[i]||g.hidden[i].length<d.length)g.hidden[i]=new Float32Array(d.length);}
    for(let i=0;i<g.n;i++){const o=i*8,dx=d[o]-c.x,dy=d[o+1]+d[o+3]*.5-c.y,dz=d[o+2]-c.z,dist=Math.sqrt(dx*dx+dy*dy+dz*dz);
      // A tree's level of detail follows its size on screen, not distance alone: a 3 m sapling is switched as if it were a little over twice as far off (it was six times, which showed small trees at their coarsest level from 25 m).
      // A scanned stone (sp.sized, library.js) keeps its full scan out to a distance that grows with its size (a boulder far, a cobble
      // near), then its coarse level; any size is drawn out to the last limit.
      const ld=small?dist*clamp(9/Math.max(d[o+3],.5),1,2.4):dist;let li=0;if(g.sp.sized)li=dist*clamp(g.sp.sized/Math.max(d[o+3],.05),.25,4)<lim[0]?0:dist<lim[lim.length-1]?L-1:L;else while(li<L&&ld>=lim[li])li++;if(li>=L)continue;
      if(H&&i>=g.placedFrom&&heroKeys.has(heroKey(g,d,o))){g.heroBuf.set(d.subarray(o,o+8),hn*8);hn++;ht[li].push(o);continue;}
      const r=d[o+3]*.6+1,inView=dist<r*1.5||(dx*fw[0]+dy*fw[1]+dz*fw[2])/dist>Math.cos(Math.min(Math.PI,half+Math.atan(r/dist)));
      if(inView){g.buckets[li].set(d.subarray(o,o+8),counts[li]*8);counts[li]++;}else{g.hidden[li].set(d.subarray(o,o+8),hid[li]*8);hid[li]++;}}
    g.lods.forEach((m,i)=>{if(hid[i])g.buckets[i].set(g.hidden[i].subarray(0,hid[i]*8),counts[i]*8);m.vis=counts[i];m.count=counts[i]+hid[i];
      if(ht&&ht[i].length)for(const o of ht[i]){g.buckets[i].set(d.subarray(o,o+8),m.count*8);m.count++;}
      if(m.count){gl.bindBuffer(gl.ARRAY_BUFFER,m.ib);gl.bufferData(gl.ARRAY_BUFFER,g.buckets[i].subarray(0,m.count*8),gl.DYNAMIC_DRAW);}});
    if(g.hero){const m=g.hero;m.vis=hn;m.count=0;HS.models++;if(hn){m.used=now;gl.bindBuffer(gl.ARRAY_BUFFER,m.ib);gl.bufferData(gl.ARRAY_BUFFER,g.heroBuf.subarray(0,hn*8),gl.DYNAMIC_DRAW);HS.trees+=hn;HS.triangles+=hn*m.vertexCount/3;HS.groups.push((g.pv?g.key:g.name)+' ×'+hn);}}}
  HS.bytes=HERO.bytes;}
/* LAND COVER for the ground texture: a 256² raster over the square, RGBA = (tree canopy, low vegetation, building, ground brightness).
 * From the canopy height model alone it knows canopy (≥ 2 m) and low vegetation (0.3–2 m). A loaded LiDAR point cloud
 * refines it: canopy and low vegetation as the share of returns at those heights, buildings from the building class, and the
 * strength of the ground returns — bright where the ground is bare mineral soil, gravel or pavement, dark where it is wet or organic. */
const COVER={n:256,tex:null,on:false,source:''};
function buildCover(){const n=COVER.n,px=new Uint8Array(n*n*4),C=S.chm,P=S.cloud;COVER.on=false;COVER.source='';
  if(P){const all=new Uint16Array(n*n),hi=new Uint16Array(n*n),lo=new Uint16Array(n*n),bl=new Float32Array(n*n),gi=new Float32Array(n*n),gc=new Uint16Array(n*n);
    for(let k=0;k<P.count;k++){const i=clamp(Math.floor((P.x[k]/S.width+.5)*n),0,n-1),j=clamp(Math.floor((P.z[k]/S.depth+.5)*n),0,n-1),q=j*n+i,c=P.cls[k],hag=P.hag[k];
      if(c===6||c===17||c===11){bl[q]+=c===11?.6:1;all[q]++;continue;}if(c===9)continue;all[q]++;
      if(c===2||hag<.3){gi[q]+=P.intensity[k];gc[q]++;}else if(hag>=2)hi[q]++;else lo[q]++;}
    const frac=(a,q)=>all[q]?a[q]/all[q]:0;
    for(let q=0;q<n*n;q++){px[q*4]=clamp(frac(hi,q)*1.6,0,1)*255;px[q*4+1]=clamp(frac(lo,q)*2.2,0,1)*255;px[q*4+2]=clamp(frac(bl,q)*2,0,1)*255;px[q*4+3]=gc[q]?gi[q]/gc[q]:110;}
    // Two box-blur passes (radius 2 cells): scan lines leave stripes of dense and sparse returns, and cover should grade, not step.
    for(let pass=0;pass<2;pass++){const src=px.slice();for(let j=0;j<n;j++)for(let i=0;i<n;i++)for(let ch=0;ch<4;ch++){let sum=0,cnt=0;for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++){const x=i+a,y=j+b;if(x<0||y<0||x>=n||y>=n)continue;sum+=src[(y*n+x)*4+ch];cnt++;}px[(j*n+i)*4+ch]=sum/cnt;}}
    COVER.source='LiDAR returns';}
  else if(C){for(let j=0;j<n;j++)for(let i=0;i<n;i++){let hi=0,lo=0;for(let b=0;b<2;b++)for(let a=0;a<2;a++){const h=chmAt(((i+.25+a*.5)/n-.5)*S.width,((j+.25+b*.5)/n-.5)*S.depth);if(h>=2)hi++;else if(h>=.3)lo++;}
      const q=(j*n+i)*4;px[q]=hi/4*255;px[q+1]=lo/4*255;px[q+2]=0;px[q+3]=110;}COVER.source='canopy height model';}
  else return;
  if(!COVER.tex)COVER.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,COVER.tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,n,n,0,gl.RGBA,gl.UNSIGNED_BYTE,px);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);COVER.on=true;}
/* The LiDAR point cloud (pointcloud.js): loaded for the square on request, drawn as points in place of the invented vegetation. */
const CLOUD={vao:null,vb:null,count:0,mode:0,size:.55,show:[1,0,1,1],top:20};
function uploadCloud(){const P=S.cloud;if(!P){CLOUD.count=0;return;}const d=new Float32Array(P.count*6);let top=0;
  // Vertical datum check. HRDEM heights are CGVD2013; some point clouds are CGVD28, a few decimetres different, and surveys differ slightly anyway.
  // The median gap between the cloud's own ground returns and the terrain under them is taken out, so heights above ground are true.
  if(P.dz==null){const gaps=[];for(let k=0;k<P.count;k+=Math.max(1,Math.floor(P.count/40000)))if(P.cls[k]===2)gaps.push(P.y[k]-rawHeightAt(P.x[k],P.z[k]));gaps.sort((a,b)=>a-b);P.dz=gaps.length>50?gaps[gaps.length>>1]:0;}
  for(let k=0;k<P.count;k++){const g=rawHeightAt(P.x[k],P.z[k]),hag=Math.max(0,P.y[k]-P.dz-g);P.hag[k]=hag;if(hag>top&&hag<70)top=hag;
    // Drawn at the display ground plus the return's own height above ground, so the cloud sits on the terrain at any vertical exaggeration.
    d[k*6]=P.x[k];d[k*6+1]=S.min+(g-S.min)*S.ve+hag;d[k*6+2]=P.z[k];d[k*6+3]=hag;d[k*6+4]=P.cls[k];d[k*6+5]=P.intensity[k]/255;}
  CLOUD.top=top;if(!CLOUD.vao){CLOUD.vao=gl.createVertexArray();CLOUD.vb=gl.createBuffer();}
  gl.bindVertexArray(CLOUD.vao);gl.bindBuffer(gl.ARRAY_BUFFER,CLOUD.vb);gl.bufferData(gl.ARRAY_BUFFER,d,gl.STATIC_DRAW);
  for(const [name,off] of[['aPos',0],['aAttr',12]]){const loc=gl.getAttribLocation(cloudProgram,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,off);}
  gl.bindVertexArray(null);CLOUD.count=P.count;}
function drawCloud(proj,view){if(!CLOUD.count)return;gl.useProgram(cloudProgram);const U=n=>gl.getUniformLocation(cloudProgram,n);
  gl.uniformMatrix4fv(U('uProjection'),false,proj);gl.uniformMatrix4fv(U('uView'),false,view);gl.uniform1f(U('uSize'),CLOUD.size);gl.uniform1f(U('uPx'),canvas.height/(2*Math.tan(rad(35))));
  gl.uniform4fv(U('uShow'),CLOUD.show);gl.uniform1i(U('uMode'),CLOUD.mode);gl.uniform3f(U('uCamera'),S.camera.x,S.camera.y,S.camera.z);gl.uniform1f(U('uFog'),S.haze?fogDistance():1e9);gl.uniform3fv(U('uFogColor'),getFogColor());
  gl.uniform1f(U('uTop'),CLOUD.top);gl.uniform1f(U('uSunPower'),sunPower());gl.bindVertexArray(CLOUD.vao);gl.drawArrays(gl.POINTS,0,CLOUD.count);}
async function loadPointCloud(){if(S.source==='demo'){showToast('Load real HRDEM terrain first — the point cloud is read for that square');return;}
  const btn=$('cloudButton'),label=btn.textContent;btn.disabled=true;
  try{const P=await HRDEMPointCloud.load(S.origin[0],S.origin[1],Math.max(S.width,S.depth)+1,{budget:Number($('cloudBudget').value),project:$('cloudProject').value||null},m=>{btn.textContent=m;$('engineStatus').textContent='READING LIDAR';},null);
    P.hag=new Float32Array(P.count);S.cloud=P;uploadCloud();buildCover();S.canopy='cloud';updateCanopyPanel();buildForest();SHADOW.dirty=true;
    const cl=Object.entries(P.classes).sort((a,b)=>b[1]-a[1]).map(([c,n])=>`${HRDEMPointCloud.CLASS_NAMES[c]||'class '+c} ${Math.round(n/P.count*100)}%`).join(', ');
    $('cloudStats').textContent=`${(P.count/1e6).toFixed(2)} M of about ${(P.available/1e6).toFixed(1)} M returns (${P.density.toFixed(1)} per m²) · ${P.project}${P.year?' '+P.year:''}, ${P.jurisdiction}${P.coverPct<95?' (covers '+P.coverPct+'% of the square)':''} · ${cl}`+(Math.abs(P.dz)>=.05?` · heights adjusted ${P.dz>0?'down':'up'} ${Math.abs(P.dz).toFixed(2)} m to match the terrain`:'');
    // Other surveys over the same ground can be chosen and reloaded.
    const sel=$('cloudProject');sel.innerHTML=[{id:P.projectId,label:P.project,year:P.year,coverPct:P.coverPct},...P.alternatives].map(a=>`<option value="${a.id}"></option>`).join('');[{id:P.projectId,label:P.project,year:P.year,coverPct:P.coverPct},...P.alternatives].forEach((a,i)=>{sel.options[i].textContent=`${a.label}${a.year?' '+a.year:''} · ${a.coverPct}%`;});sel.value=P.projectId;$('cloudProjectRow').style.display=P.alternatives.length?'':'none';
    showToast('LiDAR point cloud loaded · '+(P.count/1e6).toFixed(2)+' M returns');if(window.LidarGroundUI)LidarGroundUI.sync();$('engineStatus').textContent='LIDAR LOADED';
  }catch(e){console.error(e);showToast('Point cloud: '+e.message);$('cloudStats').textContent=e.message;$('engineStatus').textContent='ENGINE ONLINE';}
  finally{btn.disabled=false;btn.textContent=label;}}
// Canopy height at a point in metres (bilinear on the CHM grid); 0 without a CHM.
function chmAt(x,z){const C=S.chm;return C?HRDEMCanopy.sample(C.values,C.width,C.height,(x/S.width+.5)*(C.width-1),(z/S.depth+.5)*(C.height-1)):0;}
/* Vegetation placement.
 * With a canopy height model, COVER FOLLOWS THE CHM: trees where it reads ≥ 7 m, tall shrubs 2–7 m, low
 * vegetation 0.5–2 m. Stems are packed by a minimum spacing that grows with the canopy height there, so the
 * local stem density is whatever fills the measured canopy; heights are the CHM's own.
 * Ground plants are placed by WETNESS (the Wetland Evidence Index and distance to water). */
const STRATA={tree:7,tallShrub:2,low:.5};
/* PLACED ITEMS (the Scene Designer, sceneobjects.js) ride on top of the site's forest. Each group keeps the instances the site
 * grew (g.site) and the placed ones are appended to them, so moving, turning, resizing, hiding or deleting a placed item lays
 * the placed items out again (applyPlaced) and leaves the forest as it stands. A hidden item has no instance. */
const PLACED_LAYER={rock:null};
function wetlandPlacedHeight(it){
  if(it.item.startsWith('lib_nuphar_variegata_') && typeof waterDepthAt==='function'){
    const depth=waterDepthAt(it.x,it.z);
    if(depth>=0)return heightAt(it.x,it.z)+depth*S.ve;
  }
  return heightAt(it.x,it.z)+(it.item==='log'?-.006*it.scale:it.item==='stump'?-.04*it.scale:-.03);
}
function placedLists(){const out=new Map(),rk=PLACED_LAYER.rock;for(const it of S.placed){if(it.hidden||!SPECIES[it.item])continue;const gs=groupsOf(it.item==='rock'&&rk?rk(it.scale,it.x,it.z):it.item);if(!gs.length)continue;
    const gi=gs[(it.variant|0)%gs.length];let l=out.get(gi);if(!l)out.set(gi,l=[]);l.push(it.x,wetlandPlacedHeight(it),it.z,it.scale,it.yaw,it.c1,it.c2,0);}return out;}
function applyPlaced(){const L=placedLists();forestGroups.forEach((g,i)=>{if(g.pv)return;if(!g.site)g.site=g.data||new Float32Array(0);const add=L.get(i);
    if(add){const d=new Float32Array(g.site.length+add.length);d.set(g.site);d.set(add,g.site.length);g.data=d;}else g.data=g.site;g.n=g.data.length/8;
    g.placedFrom=g.site.length/8;g.placedData=g.data;});updateLOD(true);SHADOW.dirty=true;} // the placed instances follow the site's (herotrees.js: the nearest may be drawn at the hero level)
// Use existing wetland sites, with patch-scale variation independent of the forest RNG.
// The library share stays zero so these species never replace dry grass globally.
function wetlandClump(role,wetness,edge,shade,patch){
  if(shade>.76 || edge<.3 || (edge>5 && wetness<.48))return null;
  if(role==='rush')return patch>0?'lib_juncus_effusus':null;
  if(role!=='sedge'||patch<-.08)return null;
  if(edge<3)return patch>.23?'lib_scirpus_cyperinus':'lib_scirpus_microcarpus';
  if(wetness>.74)return patch>.29?'lib_scirpus_cyperinus':'lib_carex_lasiocarpa';
  return 'lib_calamagrostis_canadensis';
}
function buildForest(){if(S.canopy==='cloud'&&S.cloud){const ls=forestGroups.map(()=>[]);PLACED_LAYER.rock=null;
    forestGroups.forEach((g,i)=>{if(g.pv){g.n=0;return;}g.data=g.site=new Float32Array(ls[i]);g.n=ls[i].length/8;});applyPlaced();if(window.Groundcover)Groundcover.forest(null);S.trees=0;S.cover={pointCloud:S.cloud.count};$('treeCount').textContent='LiDAR';$('speciesStats').textContent='';if(window.VegApp)VegApp.afterForest();return;}
  let rand=randomSeed(S.seed),lists=forestGroups.map(()=>[]),treeCount=0,shrubCount=0,lowCount=0;
// Procedural Vegetation Engine (veg/, vegapp.js): in community mode it owns the trees, understorey and fern layer; the
// built-in passes below then place only rocks, deadwood and items from the model library.
const VEGCOM=!!(window.VegApp&&VegApp.replacesForest());
const footprint=(S.width*S.depth)/(520*520),dens=S.density/100,gd=S.groundDensity/100;
const G={};for(const n of Object.keys(SPECIES))G[n]=groupsOf(n);
// SCANNED STONES (library.js): where the library has rock scans, a stone — scattered, a painted biome's, a channel's cobble or
// boulder, a placed one — is drawn with a scan whose size range holds it (by the models' shares; the rest of the shares, if they add
// up to less than 1, stay generated). Chosen from the stone's place, not the random sequence, so the rest of the scene stays put.
const ROCKS=typeof LIBROCKS!=='undefined'?LIBROCKS.filter(q=>SPECIES[q.key]):[],rockAll=Math.min(1,ROCKS.reduce((t,q)=>t+q.share,0));
const rockKey=(sc,x,z)=>{if(!ROCKS.length)return 'rock';let r=Math.sin(x*12.9898+z*78.233)*43758.5453;r-=Math.floor(r);if(r>=rockAll)return 'rock';
  const fit=ROCKS.filter(q=>sc>=q.size[0]&&sc<=q.size[1]),l=fit.length?fit:ROCKS;let w=r/rockAll*l.reduce((t,q)=>t+q.share,0);for(const q of l){w-=q.share;if(w<=0)return q.key;}return l[l.length-1].key;};
const put=(name,x,y,z,scale,lean=0,gi=-1,clump=null)=>{if(name==='rock')name=rockKey(scale,x,z);const lf=LIBFOR[name];if(lf&&rand()<lf.total){let r=rand()*lf.total;for(const q of lf){r-=q.share;if(r<=0||q===lf[lf.length-1]){name=q.key;gi=-1;break;}}}
  // Keep the original draw sequence, including library stand-ins, if a model is missing.
  if(clump&&G[clump]?.length){
    const [min,max]=SPECIES[clump].library.height;
    scale=lerp(min,max,hash(x+13.7,z-31.8));name=clump;gi=-1;
  }
  // A plant whose model has not arrived (sedge and rush are only in the library) is left out; the forest is grown again when the
  // library is in. (It threw here, and a new terrain kept the last one's trees, hanging in its sky.)
  const gs=G[name];if(!gs||!gs.length)return;const SZ=gi<0&&VEG_FOREST[name]&&VEG_FOREST[name].size;
  // A shrub role holds several species: one that grows to about this height is taken.
  if(SZ){const fit=[];for(let i=0;i<SZ.length&&i<gs.length;i++)if(scale>=SZ[i][0]&&scale<=SZ[i][1])fit.push(i);if(fit.length)gi=fit[Math.floor(rand()*fit.length)];}
  lists[gs[gi>=0?gi:Math.floor(rand()*gs.length)]].push(x,y,z,scale,rand()*TAU,rand(),rand(),lean);};
// Model variants by growth form, per species (trees.js FORMS): a tree's form is chosen from where it stands.
const speciesCount={};const weighted=w=>{let t=0;for(const k in w)t+=Math.max(0,w[k]);let r=rand()*t;for(const k in w){r-=Math.max(0,w[k]);if(r<=0)return k;}return Object.keys(w)[0];};
// GIS land model (layers.js): the stand under a point, and a species drawn from its composition.
// Stand and biome boundaries are lines on a map; on the ground they interfinger. Vegetation reads the land model a few metres
// off the point (a smooth offset, ~11 m wavelength), so edges wander; roads, roofs and hard surfaces are read exactly.
const hasLand=typeof landAt==='function',landX=(x,z)=>hasLand?landAt(x,z):null,
  f01=(x,z)=>clamp(fbm(x,z)*.8+.5,0,1), // fbm is −1…1, mostly within ±0.6: this is 0…1 around a half
  landJ=(()=>{let px=NaN,pz=NaN,pl=null; // asked several times running for the same point (gate, stand, wetness, palette): the last answer is kept
    return (x,z)=>{if(x===px&&z===pz)return pl;px=x;pz=z;const L0=hasLand?landAt(x,z):null;return pl=L0?(landAt(x+fbm(x*.09+3.1,z*.09-7.7)*7,z+fbm(x*.09-5.3,z*.09+2.9)*7)||L0):null;};})();
// How wet the land model says the ground is (a mapped wetland, a wet stand, a painted bog or marsh): 0 where it says nothing.
const landWet=(x,z)=>{const L=landJ(x,z);return L?(L.stand&&L.stand.wet?(L.stand.wetness??.75):L.wet>.5?.75:0):0;};
// A painted biome's own palette: how much of each ground plant and shrub kind it carries, relative to the default.
const LIBP=typeof LIBPLANTS!=='undefined'?LIBPLANTS.filter(q=>SPECIES[q.key]):[],libRole={},libSap={},LIBFOR={};for(const q of LIBP){libRole[q.key]=q.role;if(q.role==='sapling')for(const k of q.species||[])(libSap[k]=libSap[k]||[]).push(q);else if(q.share>0)(LIBFOR[q.role]=LIBFOR[q.role]||[]).push(q);}
// SCANNED STAND-INS (library.js): where the library has models for a generated plant (fern, grass, sedge, rush, cattail, forb…),
// `put` draws that share of its places with them instead — same place, same size, same rules.
for(const r in LIBFOR){const l=LIBFOR[r];l.total=Math.min(1,l.reduce((t,q)=>t+q.share,0));} // library plants (library.js) count as the plant they stand in for
const plantMul=(x,z,name)=>{const L=landJ(x,z),pl=L&&L.stand&&L.stand.plants;name=libRole[name]||name;return pl?(pl[name]??pl._??1):1;};
// A painted biome under a canopy height model: the paint, not the LiDAR, decides what stands there — a synthetic canopy of the
// biome's height and closure (openings where the closure leaves them, shrub or low cover as the biome has it).
const paintedAt=(x,z)=>{const L=landJ(x,z);return L&&L.stand&&L.stand.painted?L.stand:null;};
const synthCanopy=(st,x,z)=>{const c=clamp(st.f.canopy,0,1.3),n=f01(x*.13+S.seed*.01,z*.13-4.4),g=f01(x*.035-9.1,z*.035+S.seed*.013);
  if(c>.02&&n*.7+g*.45<c*.92)return (st.height||16)*(.78+.4*f01(x*.06+11.1,z*.06-3.3));
  const u=st.f.understorey||0,m=f01(x*.21+1.7,z*.21+8.8);return u>.75&&m>.42?1.6+3.4*m*Math.min(u,1.6)/1.6:u>.05?.25+1.5*m*Math.min(1,u):.1;};
const canH=(x,z)=>{const st=S.chm&&S.canopy==='chm'?paintedAt(x,z):null;return st?synthCanopy(st,x,z):chmAt(x,z);};
const gisStand=(x,z)=>{const L=landJ(x,z);return L&&(L.stand||L.wet>.5)?(L.stand&&(L.stand.comp||L.stand.wet)?L.stand:L.wet>.5?{wet:true,comp:null}:null):null;};
const standSpecies=st=>{if(st.comp){const w={};for(const k in st.comp){const f=VEG_APP_KEY[k]||VEG_APP_KEY[VegTrees.lookalike(k)];if(f)w[f]=(w[f]||0)+st.comp[k];}return weighted(w);}return st.wet?weighted({bspruce:.65,tamarack:.35}):null;};
const landGate=(x,z,layer)=>{if(S.paintOnly){const P=landJ(x,z);if(!(P&&P.stand&&P.stand.painted))return 0;}const L0=landX(x,z);if(!L0)return 1;if(L0.road>.3)return 0;const L=landJ(x,z);return L.stand?L.stand.f[layer]:L.wet>.5?(layer==='canopy'?.15:.8):1;};
const formIdx={};for(const sp of VEG_TREES){formIdx[sp]={};VEG_FOREST[sp].v.forEach(([,f],i)=>(formIdx[sp][f]=formIdx[sp][f]||[]).push(i));}
const pickForm=(sp,weights)=>{let t=0;for(const k in weights)if(formIdx[sp][k])t+=weights[k];let r=rand()*t;for(const k in weights){if(!formIdx[sp][k])continue;r-=weights[k];if(r<=0){const a=formIdx[sp][k];return a[Math.floor(rand()*a.length)];}}return 0;};
const p=S.deciduous/100,span=Math.max(1,S.max-S.min),demo=S.source==='demo',H=S.hydro,real=!!(S.chm&&S.canopy==='chm');
const wetAt=(x,z)=>Math.max(H?fieldAt(H.wet,x,z):0,landWet(x,z)),chanAt=(x,z)=>H?fieldAt(H.chanDist,x,z):1e9;
// Water and the active channel (the bed and its bars, scoured: nothing grows there) — from the channels where they are cut.
const wDepth=typeof waterDepthAt==='function'?waterDepthAt:()=>-1;
const inWater=(x,z,pad)=>wDepth(x,z)>.02||(typeof onRoadAt==='function'&&onRoadAt(x,z,pad))||(typeof geologyGround==='function'&&geologyGround(x,z)!=null)||(H&&(H.water[gridIndex(x,z)]||chanAt(x,z)<pad))||(CHAN.field&&(()=>{const zn=chanZone(x,z);return zn===1||zn===2||chanEdge(x,z)<pad*.5;})());
const nearStream=(x,z,d)=>CHAN.field?(()=>{const zn=chanZone(x,z);return zn>0&&zn<=4||chanEdge(x,z)<d-3.5;})():Math.abs(z-riverZ(x))<d;
let snagCount=0;
// A share of the stems are standing dead (more on wet ground, where trees drown): bare, broken-topped, shorter than the live canopy.
// ctx: open 0..1 (how much open sky is around the crown), sub 0..1 (how far the tree is overtopped by its neighbours).
// GROVES: species are not salted evenly through a stand. Each has its own smooth field (~55 m patches), so hemlock gathers in
// groves, birch in clumps, pine in groups — and the mix changes as you walk.
const so=S.seed*.0137,GROVE={spruce:1,fir:2,hemlock:3,bspruce:4,tamarack:5,wspruce:6,pine:7,maple:8,redmaple:9,ybirch:10,wbirch:11,redpine:12,jackpine:13};
const grove=(sp,x,z)=>.28+1.75*smooth(clamp(f01(x*.018+GROVE[sp]*13.7+so,z*.018-GROVE[sp]*7.3-so)*1.9-.45,0,1));
const groved=(w,x,z)=>{for(const k in w)w[k]*=grove(k,x,z);return w;};
/* THE COMMUNITY FOREST (Ecological mode). The vegetation engine's ecology (veg/ecology.js) decides WHAT grows: which community
 * holds each place (one chosen, or a mosaic by site), and within it each species' share weighted by its habitat suitability
 * there; the community's canopy and understorey densities and gap frequency set how full the stand is. This forest's own
 * structure decides HOW it stands — spacing by height, stand-age patches, gaps with regeneration, groves, growth forms,
 * sapling models — and its ferns are the community's ground layer. The site is read once per 6 m cell. */
const ECO=!!(S.eco&&!VEGCOM&&window.VegEcology&&window.VegApp&&VegApp.sampler);let ecoAt=null;const ecoCount={};
if(ECO){const smp=VegApp.sampler(),cfg={community:S.ecoCommunity||'mosaic',seed:S.seed},C=VegEcology.COMMUNITIES,memo=new Map(),cs=6;
  ecoAt=(x,z)=>{const i=Math.floor(x/cs),j=Math.floor(z/cs),k=i*100003+j;let r=memo.get(k);if(!r){const cx=(i+.5)*cs,cz=(j+.5)*cs,env=smp.env(cx,cz),id=VegEcology.communityAt(cfg,env,cx,cz);r={id,com:C[id]||C.acadian,env,suit:{}};memo.set(k,r);}return r;};}
const ecoSuit=(r,sp)=>r.suit[sp]??(r.suit[sp]=VegEcology.suitability(sp,r.env).value);
const ecoSpecies=(x,z,layer)=>{const r=ecoAt(x,z),L=r.com[layer]||r.com.canopy,w={};let any=0;
  for(const [sp,c] of Object.entries(L.species)){const k=VEG_APP_KEY[sp];if(!k)continue;w[k]=(w[k]||0)+c*Math.pow(ecoSuit(r,sp),S.ecoFit??1);any+=w[k];}
  if(any<=0)return null;ecoCount[r.id]=(ecoCount[r.id]||0)+1;return weighted(groved(w,x,z));};
let smallPick=-1;
const tree=(x,z,h,con,ctx)=>{const normal=normalAt(x,z),y=heightAt(x,z)-.12-(1-normal[1])*h*.03,wet=wetAt(x,z),open=ctx?ctx.open:.25+.5*rand()*rand(),sub=ctx?ctx.sub:rand()<.15?.8:0;
  // Most stems stand nearly plumb; a few lean, more of them on wet or steep ground. Leaning stems lean downslope-ish at random.
  const lean=(Math.pow(rand(),3)*.11+(rand()<.06?.05+.1*rand():0))*(1+1.2*wet+2*(1-normal[1]));
  if(S.deadwood&&h>=6&&rand()<.035+.12*wet){put('snag',x,y,z,h*(.55+.4*rand()),lean*1.8+.02);snagCount++;return;}
  {const st=landJ(x,z)?.stand;if(st&&st.burnt&&h>=3&&rand()<st.burnt){put('snag',x,y,z,h*(.5+.45*rand()),lean*1.5+.03);snagCount++;return;}} // burnt forest: standing dead
  // SPECIES by site: black spruce and tamarack on wet ground (tamarack where it is also open), balsam fir and hemlock in shade on moist ground,
  // white spruce and white pine in the open on dry ground (red pine with them, jack pine on the driest, most open ground), red spruce in stands; red maple where wet, sugar maple and yellow birch on upland, white birch in openings and young stands.
  const young=clamp((16-h)/8,0,1),LS=gisStand(x,z),standSp=LS&&(ctx&&ctx.rows||rand()<.85)?standSpecies(LS):null,sp=standSp||(ECO?ecoSpecies(x,z,ctx&&ctx.layer||(h<7?'understorey':'canopy')):null)||(rand()<con?weighted(groved({spruce:1.1*(1-.6*wet),fir:.9*(1-.5*open)*(1-.4*wet),hemlock:.5*(1-.6*open)*(1-.5*wet),bspruce:.08+2.6*wet*wet,tamarack:.05+1.7*wet*open,wspruce:.25+1.5*open*(1-wet),pine:.12+.9*open*(1-wet)*(1-young),redpine:.04+.4*open*(1-wet)*(1-young),jackpine:.03+.45*open*open*(1-wet)},x,z))
    :weighted(groved({maple:1.2*(1-wet)*(1-.5*open),redmaple:.35+2.2*wet,ybirch:.75*(1-.5*wet),wbirch:.3+1.5*open+.8*young},x,z)));
  speciesCount[sp]=(speciesCount[sp]||0)+1;
  // The smallest trees are library saplings (scanned models) where the library has one for the species.
  if(h<2.6&&libSap[sp]){const q=libSap[sp][Math.floor(rand()*libSap[sp].length)];put(q.key,x,y+.1,z,clamp(h,q.height[0],q.height[1]),lean*.5);return;}
  put(sp,x,y,z,h,ctx&&ctx.rows?lean*.4:lean,ctx&&ctx.rows?pickForm(sp,{open:1}):(smallPick=(()=>{const F=formIdx[sp],any=a=>a[Math.floor(rand()*a.length)],st=landJ(x,z)?.stand,harsh=!!st&&(st.cls==='barren'||st.cls==='bog'||['barren','lichen','outcrop','bog','burnt'].includes(st.biome));
    // Small trees are YOUNG trees, not mature ones scaled down: a sapling to about 3.4 m, a pole to about 10 m. On barrens, bogs
    // and rock a tree under 9 m is old and STUNTED instead (where its species has that form).
    return harsh&&h<9&&h>=1.6&&F.stunted?any(F.stunted):h<3.4&&F.young?any(F.young):h<10.5&&F.pole&&!(sub>.6&&h>6)?any(F.pole):-1;})())>=0?smallPick:pickForm(sp,sp==='spruce'?{forest:1.2*(1-open),spire:.5+.9*(1-open)+.6*wet,open:2.2*open*open,suppressed:2.5*sub}
    :sp==='maple'?{forest:1.4*(1-open),slender:.9*(1-open)*(1-sub),open:2.4*open*open,forked:.45,crooked:.3+1.6*sub+.5*wet}:{forest:1.5*(1-open)+.3,open:2.2*open*open,suppressed:2.2*sub,crooked:.25+1.2*sub}));};
const shadeNear=(x,z)=>clamp(Math.max(canH(x+4,z),canH(x-4,z),canH(x,z+4),canH(x,z-4))/9,0,1);
// Stems are placed over a jittered lattice visited in random order. A point is taken when nothing already placed is closer
// than the spacing it asks for; a spatial hash keeps that check local.
const pitch=Math.max(1.2,S.width/380),nx=Math.floor(S.width*.975/pitch),nz=Math.floor(S.depth*.975/pitch),cellH=6,hw=Math.ceil(S.width/cellH)+2,near=new Map();
const key=(x,z)=>Math.floor(x/cellH+hw)*4096+Math.floor(z/cellH+hw);
const free=(x,z,r)=>{const r2=r*r,a=Math.floor((x-r)/cellH+hw),b=Math.floor((x+r)/cellH+hw),c=Math.floor((z-r)/cellH+hw),d=Math.floor((z+r)/cellH+hw);
  for(let i=a;i<=b;i++)for(let j=c;j<=d;j++){const l=near.get(i*4096+j);if(l)for(let q=0;q<l.length;q+=3){const dx=l[q]-x,dz=l[q+1]-z,rr=Math.max(r,l[q+2]);if(dx*dx+dz*dz<Math.min(r2,rr*rr))return false;}}return true;};
const take=(x,z,r)=>{const k=key(x,z);(near.get(k)||near.set(k,[]).get(k)).push(x,z,r);};
const latticeOrder=()=>{const order=new Uint32Array(nx*nz);for(let i=0;i<order.length;i++)order[i]=i;for(let i=order.length-1;i>0;i--){const j=Math.floor(rand()*(i+1)),t=order[i];order[i]=order[j];order[j]=t;}return order;};
const latticeXZ=o=>[((o%nx)+rand())*pitch-nx*pitch/2,(((o/nx)|0)+rand())*pitch-nz*pitch/2];
const tight=.55+.65*dens,TREE_CAP=24000,SHRUB_CAP=14000,LOW_CAP=14000;
if(real&&dens>0&&!VEGCOM){
  for(const o of latticeOrder()){const [x,z]=latticeXZ(o),h=canH(x,z);
    if(h<STRATA.low||inWater(x,z,.8))continue;
    {const L=landX(x,z);if(L&&(L.road>.3||L.hard>.3||L.built>.3))continue;} // the surface model over a road or a roof is not a tree
    if(h>=STRATA.tree){if(treeCount>=TREE_CAP)continue;
      // The crown reaches the canopy surface around the stem, not just the height at the stem.
      const top=Math.max(h,canH(x+1.2,z),canH(x-1.2,z),canH(x,z+1.2),canH(x,z-1.2)),r=clamp(1.2+.15*top,2.2,6)/tight;if(!free(x,z,r))continue;take(x,z,r);
      // Species is inferred: a crown that falls away sharply reads as conifer, a rounded one as hardwood; wet ground favours spruce.
      const ring=(canH(x+2.5,z)+canH(x-2.5,z)+canH(x,z+2.5)+canH(x,z-2.5))/4,peak=(top-ring)/2.5;
      // Surroundings at 6 m: canopy much lower all round = open-grown; canopy much taller = this stem is overtopped.
      const far=[canH(x+6,z),canH(x-6,z),canH(x,z+6),canH(x,z-6)],fm=(far[0]+far[1]+far[2]+far[3])/4,fx=Math.max(...far);
      tree(x,z,top*(.94+.1*rand()),clamp(.5+.45*(peak-.6)+.3*wetAt(x,z)+(.45-p)*1.3,.03,.97),{open:clamp(1-fm/Math.max(top*.8,1),0,1),sub:clamp((fx-top)/Math.max(fx,1)*2.2,0,1)});treeCount++;}
    else if(h>=STRATA.tallShrub){if(shrubCount>=SHRUB_CAP)continue;const r=clamp(.45*h,1.3,3)/tight;if(!free(x,z,r))continue;take(x,z,r);
      // Tall shrub cover: alder and willow clumps on wet and open ground, broad-leaved shrubs in shade, and young trees (regeneration) throughout,
      // more of them the taller the cover.
      const w=wetAt(x,z),sh=clamp((Math.max(canH(x+5,z),canH(x-5,z),canH(x,z+5),canH(x,z-5))-h)/8,0,1),k=weighted({sapling:(.25+.25*(h-2))*plantMul(x,z,'sapling'),alder:(.5+1.6*w+.5*(1-sh))*plantMul(x,z,'alder'),tallshrub:(.35+.9*sh)*plantMul(x,z,'shrub')});
      if(k==='sapling')tree(x,z,h*(.95+.1*rand()),clamp(.6+.25*w+(.45-p),.05,.95));else put(k,x,heightAt(x,z)-.05,z,h*(.95+.15*rand()));shrubCount++;}
    else if(S.understorey){if(lowCount>=LOW_CAP)continue;const r=.9/(.6+.6*gd);if(gd<=0||!free(x,z,r))continue;take(x,z,r);
      // Low cover: heath in the open, broad-leaved shrubs under trees, and conifer seedlings among both.
      const sh=shadeNear(x,z),k=weighted({heath:(.3+1.5*(1-sh))*plantMul(x,z,'heath'),shrub:(.25+1.2*sh)*plantMul(x,z,'shrub'),seedling:h>1?.22*plantMul(x,z,'sapling'):0});
      if(k==='seedling')tree(x,z,h*(1.05+.3*rand()),.85);else put(k,x,heightAt(x,z)-.05,z,k==='heath'?Math.max(.35,h*(.7+.3*rand())):h*(1+.25*rand()));lowCount++;}}
}else if(!real&&!VEGCOM){
  /* THE PROCEDURAL FOREST IS A STAND, NOT A SCATTER.
   *  - Development varies in patches (~90 m): young, dense, short pole stands grade into old, tall, wider-spaced ones, and the
   *    site sets how tall a stand can grow (shorter on steep, wet and exposed ground).
   *  - Canopy trees keep a spacing that grows with their height, so crowns share the sky instead of overlapping at random.
   *  - Gaps (windthrow, old openings; ~30 m fields) hold few canopy trees and fill with saplings, poles and shrubs.
   *  - Beneath the canopy stand suppressed poles and advance regeneration, mostly shade-tolerant conifer.
   *  - A tree's growth form follows its surroundings: fuller, open-grown crowns at gap and stand edges.
   * Conifer and hardwood also sort into patches (by elevation, wetness and a smooth field) rather than mixing evenly. */
  const target=Math.min(14000,Math.floor(4900*footprint*dens));
  const ageF=(x,z)=>f01(x*.011+so*3.1,z*.011-so*1.7),gapF=(x,z)=>f01(x*.034-so*2.3,z*.034+so*4.1),isGap=(x,z)=>gapF(x,z)>(ECO?.8-.5*(ecoAt(x,z).com.structure?.gapFreq||.1):.74);
  const comDens=(x,z,L,ref)=>ECO?clamp((ecoAt(x,z).com[L]?.density||ref)/ref,.3,1.5):1;
  const blocked=(x,z)=>(demo&&(nearStream(x,z,6)||Math.abs(z-trailZ(x))<3.2))||inWater(x,z,2);
  // How much canopy the surroundings carry (0 open … 1 closed), read 7 m out in four directions: stand and gap edges are open.
  const closure=(x,z)=>{let c=0;for(const [ax,az] of[[7,0],[-7,0],[0,7],[0,-7]]){const px=x+ax,pz=z+az;c+=blocked(px,pz)||isGap(px,pz)?0:Math.min(1,landGate(px,pz,'canopy'));}return c/4;};
  const siteHeight=(x,z,nrm,wet)=>{const st=gisStand(x,z);if(st&&st.height)return st.height;
    return lerp(13,25,smooth(clamp(ageF(x,z)*1.5-.25,0,1)))*(nrm[1]<.8?.74:1)*(1-.32*wet)*(1-.14*clamp((heightAt(x,z)-S.min)/span,0,1));};
  const pdAt=(x,z,wet)=>clamp(p+((heightAt(x,z)-S.min)/span-.5)*2.4*p*(1-p)+fbm(x*.014+so*5.3,z*.014-so*2.9)*3.4*p*(1-p),0,1)*(1-.7*wet);
  const order=latticeOrder(),regen=[];let regenCount=0;
  // Pass 1: the canopy.
  for(const o of order){if(treeCount>=TREE_CAP)break;const [x,z]=latticeXZ(o);
    // An orchard (a painted stand with `rows`, paint.js): its trees stand on a grid, open-grown, of the stand's own height.
    {const L0=landX(x,z),os=L0&&L0.stand;if(os&&os.rows){const R=os.rows,gx=(Math.floor(x/R)+.5)*R,gz=(Math.floor(z/R)+.5)*R,L1=landX(gx,gz),gs=L1&&L1.stand;
      if(!gs||!gs.rows||inWater(gx,gz,1.5)||(L1.road>.3||L1.built>.3)||!free(gx,gz,R*.6))continue;take(gx,gz,R*.6);
      if(rand()<Math.min(1,gs.f.canopy||1)){tree(gx,gz,(gs.height||5)*(.86+.24*rand()),0,{open:1,sub:0,rows:true});treeCount++;}continue;}}
    if(demo&&(nearStream(x,z,6+rand()*6)||Math.abs(z-trailZ(x))<3.0+rand()*2.5))continue;
    const normal=normalAt(x,z);if(normal[1]<.68&&rand()<.82)continue;
    if(inWater(x,z,2))continue;const wet=wetAt(x,z);if(wet>.75&&rand()<.7)continue;
    const gate=landGate(x,z,'canopy'),gap=isGap(x,z);
    if(rand()<(gap?.09:.008+.012*ageF(x,z))*Math.min(1.5,landGate(x,z,'understorey'))*Math.min(1,gate*3)*comDens(x,z,'understorey',400))regen.push(x,z,gap?1:0);
    const cd=comDens(x,z,'canopy',650);
    if(rand()>=Math.min(1,gate)*(gap?.07:1)*Math.min(1,dens*2.5)*Math.min(1,cd))continue; // below 40% density the stand thins out as well as spreading
    const Hs=siteHeight(x,z,normal,wet),h=Hs*(.8+.34*rand()),r=clamp(2.4+.24*h,3.4,9)/(tight*Math.sqrt(Math.max(1,gate))*Math.sqrt(Math.max(1,cd)));
    if(!free(x,z,r))continue;take(x,z,r);
    const cl=closure(x,z),pd=pdAt(x,z,wet);
    tree(x,z,h,1-pd,{open:clamp(1-cl*1.05,0,1),sub:0});treeCount++;}
  // Pass 2: beneath and between — saplings and poles in the gaps, suppressed stems and advance regeneration under the canopy.
  if(S.understorey)for(let q=0;q<regen.length&&treeCount<TREE_CAP;q+=3){const x=regen[q],z=regen[q+1],gap=regen[q+2],nrm=normalAt(x,z),wet=wetAt(x,z);
    const Hs=siteHeight(x,z,nrm,wet),h=gap?1.4+rand()*rand()*Hs*.55:rand()<.45?Hs*(.3+.25*rand()):1.2+rand()*3.2,r=clamp(.3*h,.7,2);
    if(rand()>=dens*1.25||!free(x,z,r))continue;take(x,z,r);
    // Under a canopy the next cohort is mostly shade-tolerant conifer (fir, spruce, hemlock); gaps regenerate as the stand around them.
    tree(x,z,h,gap?1-pdAt(x,z,wet):clamp(1-pdAt(x,z,wet)+.3,.1,.97),{open:gap?.75:.08,sub:gap?0:.9,layer:'understorey'});treeCount++;regenCount++;}
  if(S.understorey){const shrubs=Math.min(8500,Math.floor(target*.55));for(let k=0;k<shrubs;k++){let x=(rand()-.5)*S.width*.975,z=(rand()-.5)*S.depth*.975;
    if(demo&&(nearStream(x,z,4)||Math.abs(z-trailZ(x))<1.9))continue;if(inWater(x,z,1.2))continue;if(rand()>=Math.min(1,landGate(x,z,'understorey')*(isGap(x,z)?1:.55)))continue;
    const w=wetAt(x,z),k=weighted({shrub:plantMul(x,z,'shrub'),heath:.45*(1-w)*plantMul(x,z,'heath'),alder:(.1+1.4*w)*plantMul(x,z,'alder')});put(k,x,heightAt(x,z)-.05,z,k==='heath'?.4+rand()*.5:k==='alder'?2.2+rand()*2.5:1+rand()*2.2);lowCount++;}}
}
// PLANT COMMUNITIES place the trees and the ferns; the shrubs and the rest of the ground flora (grasses, forbs, sedges, rushes,
// cattails) are the forest's own, placed here by the same rules, so a community stand is not bare between its stems.
if(VEGCOM&&S.understorey){const shrubs=Math.min(8500,Math.floor(4900*footprint*dens*.55));for(let k=0;k<shrubs;k++){const x=(rand()-.5)*S.width*.975,z=(rand()-.5)*S.depth*.975;
    if(demo&&(nearStream(x,z,4)||Math.abs(z-trailZ(x))<1.9))continue;if(inWater(x,z,1.2))continue;if(rand()>=Math.min(1,landGate(x,z,'understorey')*.7))continue;
    const w=wetAt(x,z),k2=weighted({shrub:plantMul(x,z,'shrub'),heath:.45*(1-w)*plantMul(x,z,'heath'),alder:(.1+1.4*w)*plantMul(x,z,'alder')});put(k2,x,heightAt(x,z)-.05,z,k2==='heath'?.4+rand()*.5:k2==='alder'?2.2+rand()*2.5:1+rand()*2.2);lowCount++;}}
if(S.understorey&&gd>0){
  // THE FOREST FLOOR (groundcover.js): the trees just placed go into the substrate field, and the ground plants follow it — ferns
  // in the damp pockets, in colonies; moss round wood and in wet hollows; grass thin on needle litter. Null when switched off.
  const FLR=window.Groundcover?Groundcover.trees(lists):null;
  // Ground layer, placed by wetness. w: 0 dry … 1 saturated; e: metres to the water's edge; shade: under tall cover.
  // Riparian: with channels cut, the distance from the active channel's edge and the moisture of the banks come from them.
  const ripWet=(x,z)=>{if(!CHAN.field)return 0;const e=chanEdge(x,z);return e>1e8?0:Math.exp(-Math.max(0,e)/7)*.9;};
  const wet=(x,z)=>wDepth(x,z)>0?1:Math.max(demo?(CHAN.field?0:Math.exp(-Math.pow((z-riverZ(x))/16,2))):H?wetAt(x,z):clamp((S.max-heightAt(x,z))/span,0,1)*.5,ripWet(x,z),landWet(x,z));
  // Painted and flood water: emergent plants (cattails, sedges, rushes) in the shallows, nothing where it is deep.
  const edge=(x,z)=>{const wd=wDepth(x,z);if(wd>.6)return -1;if(wd>.02)return .4;if(H&&H.water[gridIndex(x,z)])return -1;if(CHAN.field){const zn=chanZone(x,z);if(zn===1||zn===2)return -1;if(zn)return chanEdge(x,z);}return demo?(CHAN.field?1e9:Math.abs(z-riverZ(x))-3.6):H?chanAt(x,z):1e9;};
  const trail=(x,z)=>demo?Math.abs(z-trailZ(x)):1e9;
  const shade=(x,z)=>real?clamp(canH(x,z)/10,0,1):.6*Math.min(1,landGate(x,z,'canopy'));
  // colony: a plant that takes in damp floor gathers more of its kind round it, out to about this many metres (ferns spread by rhizome).
  const scatter=(name,count,prob,size,tries=8,colony=0,sink=.03)=>{count=Math.min(60000,Math.floor(count*footprint*gd));let placed=0;
    for(let k=0;k<count*tries&&placed<count;k++){const x=(rand()-.5)*S.width*.98,z=(rand()-.5)*S.depth*.98,e=edge(x,z);
      if(e<.3||trail(x,z)<1.6||normalAt(x,z)[1]<.62)continue;const moisture=wet(x,z);if(rand()>=prob(moisture,e,x,z)*plantMul(x,z,name)*(FLR?FLR.bias(x,z,name):1))continue;if(rand()>=Math.min(1,landGate(x,z,'ground')))continue;
      const clump=(name==='sedge'||name==='rush')?wetlandClump(name,moisture,e,shade(x,z),patch(x,z,.085,9.2,-6.4)):null;
      put(name,x,heightAt(x,z)-sink,z,size(),0,-1,clump);placed++;
      if(colony&&FLR){const m=FLR.colony(x,z,rand());for(let q=0;q<m&&placed<count;q++){const a=rand()*TAU,r=(.3+1.1*rand())*colony,cx=x+Math.cos(a)*r,cz=z+Math.sin(a)*r;
        if(Math.abs(cx)>S.width*.49||Math.abs(cz)>S.depth*.49||edge(cx,cz)<.3||trail(cx,cz)<1.6||normalAt(cx,cz)[1]<.62||FLR.damp(cx,cz)<.12)continue;put(name,cx,heightAt(cx,cz)-.03,cz,size()*(.7+.3*rand()));placed++;}}}};
  const patch=(x,z,f,ox,oz)=>fbm(x*f+ox,z*f+oz);
  // Dry to moist forest floor.
  scatter('forb',14000,(w,e,x,z)=>(1-w)*clamp(.05+1.2*patch(x,z,.03,-7.3,19.2),0,.92)*(.4+.6*shade(x,z)),()=>.16+rand()*.12);
  scatter('grass',16000,(w,e,x,z)=>(1-w)*(1-.8*shade(x,z))*clamp(.25+.9*patch(x,z,.025,4.1,-9.7),0,.95)+(trail(x,z)<5?.5:0),()=>.22+rand()*.25);
  // Moss cushions (the plant library's moss): the shaded, moist forest floor and wet ground, in patches; not on open dry ground or at
  // the water's edge. Drawn only where the library has moss (it has no generated stand-in).
  if(LIBFOR.moss)scatter('moss',26000,(w,e,x,z)=>(e>1.5?1:0)*clamp(.12+.88*shade(x,z),0,1)*(.3+.7*Math.min(1,w*1.8))*clamp(.15+1.7*patch(x,z,.045,7.7,2.2),0,1),()=>.08+rand()*.08,6);
  // BOG PLANTS (the plant library's wetland collection, library.js): they have no generated stand-ins, so they stand only where the
  // library has them — on open peat and saturated ground back from open water. Sphagnum hummocks (thinner under a swamp's cover),
  // tussock cottongrass and black crowberry mats on the bog, tussock sedge in fens, sedge meadows and along wet edges. A painted
  // biome says how much of each (paint.js); crowberry also grows on the dry barrens and headlands painted with it. Sphagnum is
  // several models sharing its places: S. fuscum-like, magellanicum-form and flavicomans hummocks, haircap moss, hummock-and-hollow.
  const openSky=(x,z)=>1-smooth(clamp((shade(x,z)-.2)/.5,0,1)),boggy=(w,a)=>smooth(clamp((w-a)/.3,0,1));
  const crowDry=(x,z)=>{const st=paintedAt(x,z);return st&&!st.wet&&st.plants&&st.plants.crowberry>0?.45:0;};
  // Reindeer lichen (Cladonia) mounds: only where a biome painted with it (lichen and heath barrens, outcrop, jack pine, krummholz)
  // or on a bog's drier hummocks, in the open.
  const lichenAt=(x,z)=>{const st=paintedAt(x,z);return st&&st.plants&&st.plants.cladonia>0?1:0;};
  if(LIBFOR.sphagnum)scatter('sphagnum',9000,(w,e,x,z)=>(e>2?1:0)*boggy(w,.55)*(.35+.65*openSky(x,z))*clamp(.2+1.6*patch(x,z,.05,-13.7,5.1),0,1),()=>.12+rand()*.18,6);
  if(LIBFOR.cottongrass)scatter('cottongrass',6000,(w,e,x,z)=>(e>1.5?1:0)*boggy(w,.6)*openSky(x,z)*clamp(.1+1.8*patch(x,z,.06,8.3,-17.9),0,1),()=>.35+rand()*.25,10);
  if(LIBFOR.crowberry)scatter('crowberry',5000,(w,e,x,z)=>(e>3?1:0)*Math.max(boggy(w,.55),crowDry(x,z))*openSky(x,z)*clamp(.15+1.7*patch(x,z,.05,22.1,9.4),0,1),()=>.1+rand()*.1,10);
  if(LIBFOR.cladonia)scatter('cladonia',12000,(w,e,x,z)=>(e>3?1:0)*lichenAt(x,z)*(1-.6*boggy(w,.8))*openSky(x,z)*clamp(.25+1.8*patch(x,z,.07,-2.9,14.6),0,1),()=>.09+rand()*.09,8,0,0);
  if(LIBFOR.tussock)scatter('tussock',6000,(w,e,x,z)=>Math.max(boggy(w,.6)*.7,e<6?.4*(1-e/6):0)*(.4+.6*openSky(x,z))*clamp(.2+1.5*patch(x,z,.04,-6.6,27.3),0,1),()=>.45+rand()*.35,14);
  const bank=e=>clamp((e-2)/6,0,1); // ferns give way to sedges, rushes and cattails within a few metres of the water
  // Ferns: a share of them are library plants (scanned models) where the library has any; the rest are grown by the engine.
  if(ECO&&!VEGCOM){
    // The community's ground layer: where its ferns grow, how thickly (its density and how well its species suit the site),
    // and which: each species is drawn as itself (New York, sensitive, bracken; cinnamon, ostrich, interrupted).
    const SLOT={nyfern:['fern',[0,1]],sensitive:['fern',[2]],bracken:['fern',[3]],cinnamon:['tallfern',[0]],ostrich:['tallfern',[1]],interrupted:['tallfern',[2]]};
    const cap=Math.min(60000,Math.floor(34000*footprint*gd));let placed=0;
    for(let k=0;k<cap*8&&placed<cap;k++){const x=(rand()-.5)*S.width*.98,z=(rand()-.5)*S.depth*.98,e=edge(x,z);if(e<.3||trail(x,z)<1.6||normalAt(x,z)[1]<.62)continue;
      const r=ecoAt(x,z),Gl=r.com.ground;if(!Gl)continue;const w={};let fit=0,tot=0;for(const [sp,c] of Object.entries(Gl.species)){const v=ecoSuit(r,sp);w[sp]=c*v;fit+=c*v;tot+=c;}
      const p=clamp(Gl.density/4000,.15,2.2)*.5*Math.pow(tot?fit/tot:0,.7)*bank(e)*clamp(.3+1.4*patch(x,z,.022,31.7,-12.1),0,1.4)*(FLR?FLR.bias(x,z,'fern'):1);
      if(rand()>=p||rand()>=Math.min(1,landGate(x,z,'ground')))continue;const sp=weighted(w),slot=SLOT[sp];if(!slot)continue;
      put(slot[0],x,heightAt(x,z)-.03,z,slot[0]==='fern'?.45+rand()*.6:.75+rand()*.55,0,slot[1][Math.floor(rand()*slot[1].length)]);placed++;}
  }
  if(!VEGCOM&&!ECO)scatter('fern',30000,(w,e,x,z)=>bank(e)*clamp(-.05+.5*Math.min(w,.7)+1.5*patch(x,z,.022,31.7,-12.1),0,.97)*(1-.6*smooth(clamp((w-.6)/.3,0,1))),()=>.45+rand()*.6,8,1);
  // Moist to wet: tall ferns (cinnamon / royal fern) on wet ground under cover, sedges and rushes in the open wet.
  if(!VEGCOM&&!ECO)scatter('tallfern',4500,(w,e,x,z)=>bank(e)*smooth(clamp((w-.3)/.4,0,1))*(.35+.65*shade(x,z))*clamp(.1+1.6*patch(x,z,.03,12.9,3.3),0,1),()=>.75+rand()*.55,14,1.4);
  scatter('sedge',14000,(w,e,x,z)=>Math.max(smooth(clamp((w-.35)/.4,0,1))*.9,e<8?.9*(1-e/8):0,.04+.2*Math.max(0,-patch(x,z,.02,-3.1,8.4))),()=>.25+rand()*.32,14);
  scatter('rush',9000,(w,e,x,z)=>Math.max(smooth(clamp((w-.5)/.35,0,1))*(1-.6*shade(x,z)),e<5?.6:0)*clamp(.35+1.3*patch(x,z,.04,-21.4,6.6),0,1),()=>.45+rand()*.45,16);
  // Water's edge and saturated ground: cattails, in stands.
  scatter('cattail',9000,(w,e,x,z)=>(e<4?1-e/4.5:0)*clamp(.35+1.8*patch(x,z,.05,17.3,-4.2),0,1)*(H||demo?1:0)*(CHAN.field&&chanZone(x,z)&&chanZone(x,z)<=4?.35:1)+(w>.92?.25:0),()=>1.3+rand()*1.0,24);
  // Shrubs of the bank tops and floodplain along cut channels: alder and willow clumps.
  if(CHAN.field)scatter('alder',1600,(w,e)=>e>1.5&&e<10?.4*(1-e/10):0,()=>1.8+rand()*2.4,12);
}
// Stones and boulders: scattered thinly everywhere, thickly on steep and stony ground; mostly small, a few large.
if(S.rocks>0){const count=Math.min(12000,Math.floor(900*footprint*S.rocks/100));for(let k=0,placed=0;k<count*8&&placed<count;k++){const x=(rand()-.5)*S.width*.97,z=(rand()-.5)*S.depth*.97,nrm=normalAt(x,z);if(S.paintOnly&&!(landJ(x,z)?.stand?.painted))continue;
  if(inWater(x,z,.5)||(typeof landAt==='function'&&(landAt(x,z)?.road>.3||landAt(x,z)?.hard>.3||landAt(x,z)?.built>.3))||rand()>.12+2.2*(1-nrm[1])+.5*Math.max(0,fbm(x*.02+3.3,z*.02-8.1)))continue;const big=rand();put('rock',x,heightAt(x,z),z,big>.97?1.6+rand()*2.4:big>.8?.6+rand()*.9:.15+rand()*.4);placed++;}}
// Painted rocky biomes (paint.js: cobble beach, rock outcrop): their own stones, sized by the biome.
if(typeof PAINT!=='undefined'&&PAINT.cells&&PAINT.stands.some(st=>st.rocks)){const tries=Math.floor(26000*footprint);for(let k=0,placed=0;k<tries&&placed<12000;k++){const x=(rand()-.5)*S.width*.98,z=(rand()-.5)*S.depth*.98,L=landJ(x,z),st=L&&L.stand;
    if(!st||!st.rocks||rand()>=st.rocks.density||wDepth(x,z)>.3)continue;const [a,b]=st.rocks.size,sz=a+(b-a)*Math.pow(rand(),2.2);if(st.biome==='wavecut'&&G.rock.length>=7){
      // The large beds share a strike, with free cobbles between them.
      const loose=sz<.71,variant=loose?6:rand()<.55?5:4;
      const yaw=loose?rand()*TAU:1.12+.38*Math.sin(x*.013+z*.02)+.23*rand();
      lists[G.rock[variant]].push(x,heightAt(x,z)-.04,z,sz,yaw,rand(),rand(),0);
    }else put('rock',x,heightAt(x,z)-sz*.12,z,sz);
    placed++;}}
// Items the user placed from the model library are laid over the site's instances once those are set (applyPlaced, above).
// The channels' own pieces: cobbles and boulders on the bed, large wood across and along it, root wads at undercut banks.
// The Water Lab's recipes in use (waterlab.js, waterlab-studio.js): their rocks on the channels' beds and banks (in place of the
// channels' own stones) and round the standing water and the coast. A stone's shape picks its model (rounded, angular, slab), and
// its rock type steers its tone. With no recipe in use, nothing here changes.
const WLS=typeof waterLabScene==='function'?waterLabScene():null,labRock=(x,y,z,sc,yaw,shape,tone)=>{const gs=G.rock,vi=shape==='Slab'?4:shape==='Angular'?(rand()<.5?1:3):(rand()<.5?0:2);lists[gs[vi%gs.length]].push(x,y,z,sc,yaw,clamp(tone+.3*(rand()-.5),0,1),rand(),0);};
if(WLS)for(const r of WLS.still)labRock(r.x,heightAt(r.x,r.z)-r.size*r.sink,r.z,r.size,rand()*TAU,r.shape,r.tone);
if(CHAN.inst){const push=(name,it,lean=0)=>{const gs=G[name];lists[gs[Math.floor(rand()*gs.length)]].push(it.x,S.min+(it.y-S.min)*S.ve,it.z,it.scale,it.yaw,rand(),rand(),it.lean||lean);};
  if(WLS&&WLS.channel)for(const r of WLS.channel)labRock(r.x,S.min+(r.y-S.min)*S.ve,r.z,r.scale,r.yaw,r.shape,r.tone);else for(const r of CHAN.inst.rocks)push(rockKey(r.scale,r.x,r.z),r);if(S.deadwood){for(const w of CHAN.inst.wood)push('log',w);for(const w of CHAN.inst.rootwads)push('stump',w);}}
let logCount=0;
if(S.deadwood){
  // Coarse woody debris: fallen logs and stumps on the forest floor, where there is (or the model grows) tree cover.
  const wooded=(x,z)=>(real?canH(x,z)>=STRATA.tree:demo?!(nearStream(x,z,5)||Math.abs(z-trailZ(x))<2.5):true)&&landGate(x,z,'canopy')>.1;
  const drop=(name,count,size,sink)=>{count=Math.min(9000,Math.floor(count*footprint*(real?1:.4+.6*dens)));for(let k=0,placed=0;k<count*6&&placed<count;k++){const x=(rand()-.5)*S.width*.97,z=(rand()-.5)*S.depth*.97;
    if(!wooded(x,z)||inWater(x,z,1.5)||normalAt(x,z)[1]<.8)continue;const sc=size();put(name,x,heightAt(x,z)-sink*sc,z,sc);placed++;logCount++;}};
  drop('log',2400,()=>3+rand()*rand()*11,.006);drop('stump',900,()=>.35+rand()*.75,.04);
}
forestGroups.forEach((g,i)=>{if(g.pv)return;g.data=g.site=new Float32Array(lists[i]);g.n=lists[i].length/8;});PLACED_LAYER.rock=rockKey;applyPlaced();
{const L=placedLists();for(const [i,a] of L)for(const v of a)lists[i].push(v);} // the forest floor reads the placed wood too
if(window.Groundcover)Groundcover.forest(lists); // the forest floor: the wood goes in, and the field is worked out in the background
S.trees=treeCount;S.cover={species:speciesCount,trees:treeCount,snags:snagCount,deadwood:logCount,tallShrubs:shrubCount,low:lowCount,ground:forestGroups.reduce((s,g)=>s+(g.pv||['spruce','maple','shrub','tallshrub','alder','heath','snag','log','stump'].includes(g.name)||g.name==='rock'||g.sp.stone||VEG_TREES.includes(g.name)?0:g.n),0)};$('speciesStats').textContent=Object.entries(speciesCount).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`${SPECIES[k].name} ${Math.round(n/Math.max(1,treeCount-snagCount)*100)}%`).join(' · ');
{const ec=Object.entries(ecoCount),et=ec.reduce((t,[,n])=>t+n,0);S.cover.communities=ECO?Object.fromEntries(ec):null;if(ECO&&et)$('speciesStats').textContent='Communities: '+ec.sort((a,b)=>b[1]-a[1]).map(([k,n])=>`${VegEcology.COMMUNITIES[k]?.name||k} ${Math.round(n/et*100)}%`).join(' · ')+' — Trees: '+$('speciesStats').textContent;}
$('treeCount').textContent=treeCount.toLocaleString();S.forestRev=(S.forestRev||0)+1;if(window.VegApp)VegApp.afterForest();}
function drawForest(proj,view,time){commonUniforms(treeProgram,proj,view,time);if(!SHADOW.pass&&!SHOT)updateLOD(false);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D_ARRAY,barkTexture);gl.uniform1i(gl.getUniformLocation(treeProgram,'uBark'),1);
  gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,reliefTexture);gl.uniform1i(gl.getUniformLocation(treeProgram,'uRelief'),10);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlasTexture);gl.uniform1i(gl.getUniformLocation(treeProgram,'uAtlas'),0);
  uniform1(treeProgram,'uA2C',useA2C?1:0);gl.uniform2f(gl.getUniformLocation(treeProgram,'uAtlasSize'),treeAtlas.width,treeAtlas.height);
  const U=n=>gl.getUniformLocation(treeProgram,n),proj4=U('uProj');
  gl.disable(gl.CULL_FACE);if(useA2C&&!SHADOW.pass)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);uniform1(treeProgram,'uA2C',useA2C&&!SHADOW.pass?1:0);
  let own=null;gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,atlasTexture);gl.uniform1i(U('uOwn'),11);gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D,atlasTexture);gl.uniform1i(U('uOwnN'),12);uniform1(treeProgram,'uOwnNOn',0);
  gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.barkN||barkTexture);gl.uniform1i(U('uBarkN'),13);uniform1(treeProgram,'uBarkNOn',TEX.barkN&&TEX.barkPhoto&&!SHADOW.pass?1:0);gl.activeTexture(gl.TEXTURE0);
  const xr=!SHADOW.pass&&S.xray;uniform1(treeProgram,'uXray',xr?1:0);uniform1(treeProgram,'uXKeep',S.xrayKeep);
  const st={own:null,xr,U,proj4};
  // hero trees (HERO) first, in the main pass only: the shadow pass has them at their ordinary level
  if(!SHADOW.pass)for(const g of forestGroups){const m=g.hero;if(!m||!m.vis||(S.hideTrees&&g.tree))continue;drawGroup(g,m,m.vis,3,st);} // (lod 3: only the level-of-detail tint tells it apart)
  for(let lod=0;lod<3;lod++)for(const g of forestGroups){if(S.hideTrees&&g.tree)continue;const m=g.lods[lod],n=SHADOW.pass?m&&m.count:m&&(m.vis??m.count);if(!n)continue;drawGroup(g,m,n,lod,st);}
  if(useA2C)gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);gl.enable(gl.CULL_FACE);}
// One group's instances at one level of detail, with its species' uniforms. st carries what is already bound between calls.
function drawGroup(g,m,n,lod,st){const sp=g.sp,tt=g.pv&&window.VegApp?VegApp.tintFor(g,lod):null,U=st.U;
    if(st.xr)uniform3(treeProgram,'uXCol',xrayColor(g));
    if(sp.own!==st.own){st.own=sp.own;gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,sp.own||atlasTexture);gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D,sp.ownN||atlasTexture);gl.activeTexture(gl.TEXTURE0);uniform1(treeProgram,'uOwnNOn',sp.ownN&&!SHADOW.pass?1:0);}
    uniform3(treeProgram,'uTintA',tt?tt[0]:sp.tint[0]);uniform3(treeProgram,'uTintB',tt?tt[1]:sp.tint[1]);uniform3(treeProgram,'uLeafA',sp.leaf?sp.leaf[0]:sp.avg);uniform3(treeProgram,'uLeafB',sp.leaf?sp.leaf[1]:sp.avg);gl.uniform4fv(U('uRecolor'),sp.recolor||[0,0,0,0]);uniform3(treeProgram,'uBarkA',sp.bark[0]);uniform3(treeProgram,'uBarkB',sp.bark[1]);
    uniform1(treeProgram,'uSeaLevel',S.proc?.salt && Number.isFinite(S.proc.level) ? S.min+(S.proc.level-S.min)*S.ve : -1e6);
    uniform3(treeProgram,'uWind',sp.wind);uniform3(treeProgram,'uAvg',sp.avg);uniform1(treeProgram,'uBarkStyle',sp.barkStyle);uniform1(treeProgram,'uBarkLayer',sp.barkLayer??sp.barkStyle);uniform1(treeProgram,'uMoss',sp.moss||0);uniform3(treeProgram,'uBarkTint',sp.barkTint||[1,1,1]);uniform1(treeProgram,'uGirth',sp.girth||0);uniform1(treeProgram,'uBarkPhoto',TEX.barkPhoto?1:0);uniform1(treeProgram,'uTrans',sp.trans);
    uniform1(treeProgram,'uFade',sp.fade);uniform1(treeProgram,'uCut',SHADOW.pass||g.name==='rock'||sp.stone?0:1);uniform1(treeProgram,'uProjScale',sp.projScale);gl.uniform4fv(st.proj4,sp.proj);
    gl.bindVertexArray(m.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertexCount,n);}
/* A THUMBNAIL of a library item (builder.js): its model drawn alone, lit by the scene's sun and sky, framed to its own bounds, on
 * a transparent background, into an offscreen framebuffer. Returns a data URL, or null while the model has not arrived. */
const THUMB={fbo:null,tex:null,depth:null,size:0};
function renderThumbnail(name,px=96){const g=forestGroups.find(q=>q.name===name&&q.lods[0]&&q.lods[0].bb);if(!g)return null;const m=g.lods[0],bb=m.bb;
  if(THUMB.size!==px){for(const k of['fbo','tex','depth'])if(THUMB[k])(k==='fbo'?gl.deleteFramebuffer:k==='tex'?gl.deleteTexture:gl.deleteRenderbuffer).call(gl,THUMB[k]);
    THUMB.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,THUMB.tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,px,px,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    THUMB.depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,THUMB.depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,px,px);
    THUMB.fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,THUMB.fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,THUMB.tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,THUMB.depth);THUMB.size=px;}
  gl.bindFramebuffer(gl.FRAMEBUFFER,THUMB.fbo);gl.viewport(0,0,px,px);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  // Framed from the front, a little above, at a distance that fits the model's bounding sphere in a 28° view.
  const c=[(bb[0]+bb[3])/2,(bb[1]+bb[4])/2,(bb[2]+bb[5])/2],r=Math.max(.05,Math.hypot(bb[3]-bb[0],bb[4]-bb[1],bb[5]-bb[2])/2),d=r/Math.sin(rad(14))*1.02,el=rad(16),az=rad(-28),eye=[c[0]+Math.sin(az)*Math.cos(el)*d,c[1]+Math.sin(el)*d,c[2]+Math.cos(az)*Math.cos(el)*d];
  const proj=projection(rad(28),1,d*.05,d*4),view=lookAt(eye,c);commonUniforms(treeProgram,proj,view,0);uniform3(treeProgram,'uCamera',eye);uniform1(treeProgram,'uFog',1e9);uniform1(treeProgram,'uShadowOn',0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D_ARRAY,barkTexture);gl.uniform1i(gl.getUniformLocation(treeProgram,'uBark'),1);gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,reliefTexture);gl.uniform1i(gl.getUniformLocation(treeProgram,'uRelief'),10);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlasTexture);gl.uniform1i(gl.getUniformLocation(treeProgram,'uAtlas'),0);gl.uniform2f(gl.getUniformLocation(treeProgram,'uAtlasSize'),treeAtlas.width,treeAtlas.height);
  const U=n=>gl.getUniformLocation(treeProgram,n);gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,atlasTexture);gl.uniform1i(U('uOwn'),11);gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D,atlasTexture);gl.uniform1i(U('uOwnN'),12);uniform1(treeProgram,'uOwnNOn',0);
  gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.barkN||barkTexture);gl.uniform1i(U('uBarkN'),13);uniform1(treeProgram,'uBarkNOn',0);gl.activeTexture(gl.TEXTURE0);
  uniform1(treeProgram,'uA2C',0);uniform1(treeProgram,'uXray',0);gl.disable(gl.CULL_FACE);
  gl.bindBuffer(gl.ARRAY_BUFFER,m.ib);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,0,1,.6,.5,.5,0]),gl.DYNAMIC_DRAW);
  drawGroup(g,m,1,0,{own:null,xr:false,U,proj4:U('uProj')});
  const raw=new Uint8Array(px*px*4);gl.readPixels(0,0,px,px,gl.RGBA,gl.UNSIGNED_BYTE,raw);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);gl.enable(gl.CULL_FACE);gl.bindVertexArray(null);lodAnchor=null; // the instance buffer is refilled on the next frame
  const cv=document.createElement('canvas');cv.width=cv.height=px;const x2=cv.getContext('2d'),im=x2.createImageData(px,px);
  for(let y=0;y<px;y++)im.data.set(raw.subarray((px-1-y)*px*4,(px-y)*px*4),y*px*4);x2.putImageData(im,0,0);return cv.toDataURL('image/png');}
function rebuildWorld(){if(typeof earthNewTerrain==='function')earthNewTerrain();if(typeof layersNewTerrain==='function')layersNewTerrain();tourStop();S.tour.pts=[];tourBuild();computeHydro();buildCover();buildChannels();createTerrainMesh();buildRibbons();buildForest();buildMiniBackground();updateCameraToGround();showToast(S.source==='demo'?'Procedural environment ready · elevation is illustrative':S.proc?'Procedural world ready · generated, not a real place':S.chm&&S.canopy==='chm'?'Real terrain ready · canopy cover and heights from the DSM':'Imported elevation terrain ready · vegetation remains procedurally generated');}
function refreshHydro(){computeHydro();createTerrainMesh();buildRibbons();buildForest();buildMiniBackground();}
function resurface(){smoothSurface();if(typeof earthResurface==='function')earthResurface();buildChannels();if(S.tour.pts.length)tourBuild();uploadCloud();createTerrainMesh();buildRibbons();buildForest();buildMiniBackground();updateCameraToGround();}
function refreshThreshold(){applyWeiThreshold();buildHydroMeshes();buildForest();buildMiniBackground();}
function updateCameraToGround(){S.camera.x=clamp(S.camera.x,-S.width*.47,S.width*.47);S.camera.z=clamp(S.camera.z,-S.depth*.47,S.depth*.47);if(S.mode==='walk')S.camera.y=heightAt(S.camera.x,S.camera.z)+2.1;if(S.mode==='drive'&&typeof driveReseat==='function')driveReseat();}
function drawMesh(mesh,kind,mode=gl.TRIANGLES){if(!mesh)return;gl.uniform1i(gl.getUniformLocation(terrainProgram,'uKind'),kind);gl.bindVertexArray(mesh.vao);gl.drawElements(mode,mesh.count,gl.UNSIGNED_INT,0);}
function resize(){let w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.PERF?PERF.pixelRatio():Math.min(window.devicePixelRatio||1,2); /* perf.js: the render resolution, fixed or adaptive */let width=Math.max(1,Math.floor(w*dpr)),height=Math.max(1,Math.floor(h*dpr));if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}gl.viewport(0,0,canvas.width,canvas.height);}
function forwardVector(){return [Math.sin(S.camera.yaw)*Math.cos(S.camera.pitch),Math.sin(S.camera.pitch),-Math.cos(S.camera.yaw)*Math.cos(S.camera.pitch)];}
function getCameraView(){let c=S.camera;if(S.mode==='drive'&&typeof driveView==='function'&&!S.tour.playing)return driveView();if(S.mode==='orbit'){
  let x=S.orbit.x+Math.sin(c.yaw)*Math.cos(c.pitch)*S.orbit.dist,z=S.orbit.z+Math.cos(c.yaw)*Math.cos(c.pitch)*S.orbit.dist;
  let y=S.orbit.y+Math.sin(-c.pitch)*S.orbit.dist;const floor=heightAt(clamp(x,-S.width/2,S.width/2),clamp(z,-S.depth/2,S.depth/2))+3;
  if(y<floor&&NAVG.style==='grab'){S.orbit.y+=floor-y;y=floor;} // Grab: the ground lifts the target with the camera, so the view keeps its direction
  c.x=x;c.y=Math.max(floor,y);c.z=z;
  return lookAt([c.x,c.y,c.z],[S.orbit.x,S.orbit.y,S.orbit.z]);}
const f=forwardVector();
  if(S.mode==='walk'&&S.avatar&&!S.tour.playing){
    // Third person: the eye sits behind and above the figure on the view direction and looks at its shoulders; it is kept out of the ground.
    const near=S.avatarNear,head=[c.x,c.y-(near?.3:.55),c.z],d=near?2.2:4.6,ex=clamp(head[0]-f[0]*d,-S.width/2,S.width/2),ez=clamp(head[2]-f[2]*d,-S.depth/2,S.depth/2),ey=Math.max(heightAt(ex,ez)+.5,head[1]-f[1]*d+(near?.3:.7)); // near: the figure fills the foreground; far: it is seen whole, with the ground round it
    return lookAt([ex,ey,ez],head);}
  return lookAt([c.x,c.y,c.z],[c.x+f[0],c.y+f[1],c.z+f[2]]);}
// shot: { fbo, w, h, view, proj, ground } — draw the scene into that target with that camera instead (captureTopDown).
function draw(time,shot){if(!shot){resize();updateLOD(false);}if(shadowsOn())renderShadowMap(time);const hdr=!shot&&typeof POST!=='undefined'&&POST.begin();
  if(shot){gl.bindFramebuffer(gl.FRAMEBUFFER,shot.fbo);gl.viewport(0,0,shot.w,shot.h);gl.clearColor(0,0,0,0);}else gl.clearColor(.15,.24,.26,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);
  const view=shot?shot.view:getCameraView(),fovY=rad(70),aspect=shot?shot.w/shot.h:canvas.width/canvas.height,ground=!shot||shot.ground;
  if(!shot&&!(typeof atmosDrawSky==='function'&&atmosDrawSky(view,fovY,aspect,time))){ // the Atmosphere Studio's sky, or the simple or simulated one
  gl.useProgram(skyProgram);uniform1(skyProgram,'uHour',S.hour);uniform1(skyProgram,'uPitch',S.camera.pitch);uniform1(skyProgram,'uYaw',S.camera.yaw);uniform1(skyProgram,'uTime',time);uniform3(skyProgram,'uFogColor',getFogColor());
  uniform1(skyProgram,'uUseCube',SKY.active?1:0);uniform1(skyProgram,'uHdr',hdr&&POST.bright()?1:0);
  if(SKY.active){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_CUBE_MAP,SKY.cube);gl.uniform1i(gl.getUniformLocation(skyProgram,'uCube'),3);gl.activeTexture(gl.TEXTURE0);
    uniform3(skyProgram,'uRight',[view[0],view[4],view[8]]);uniform3(skyProgram,'uUp',[view[1],view[5],view[9]]);uniform3(skyProgram,'uFwd',[-view[2],-view[6],-view[10]]);
    gl.uniform2f(gl.getUniformLocation(skyProgram,'uTan'),Math.tan(fovY/2)*aspect,Math.tan(fovY/2));}
  gl.drawArrays(gl.TRIANGLES,0,3);}
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
  let proj=shot?shot.proj:projection(fovY,aspect,.15,Math.max(2000,Math.max(S.width,S.depth)*4,typeof surroundReach==='function'?surroundReach()*2.2:0)); // far enough for the rings round the square (surround.js)
  // The buildings and a city's streets go in first: the ground's shading, the dearest of all, is then not worked out where they hide it.
  if(typeof drawBuildings==='function'&&!S.hillshade)drawBuildings(proj,view,time);
  commonUniforms(terrainProgram,proj,view,time);
  gl.uniform1i(gl.getUniformLocation(terrainProgram,'uHydro'),S.source==='demo'?-1:S.hyd.style==='classified'?1:0);
  uniform1(terrainProgram,'uWeiThr',S.hyd.thr);const C=S.contours,fc=getFogColor();
  uniform1(terrainProgram,'uContour',C.show?C.interval:0);uniform1(terrainProgram,'uCIndex',C.index);uniform1(terrainProgram,'uCWidth',C.width);uniform1(terrainProgram,'uCIdxScale',C.idxScale);uniform1(terrainProgram,'uCAlpha',C.alpha);uniform3(terrainProgram,'uCColor',C.color);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.ground||barkTexture);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uGround'),2);uniform1(terrainProgram,'uGroundTex',TEX.ground&&S.photoGround?1:0);
  gl.activeTexture(gl.TEXTURE24);gl.bindTexture(gl.TEXTURE_2D_ARRAY,TEX.groundN||barkTexture);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uGroundN'),24);uniform1(terrainProgram,'uReliefOn',TEX.groundN&&S.photoGround?1:0);uniform3(terrainProgram,'uGroundAvg[0]',GROUND_AVG);gl.activeTexture(gl.TEXTURE0);
  gl.uniform3fv(gl.getUniformLocation(terrainProgram,'uWeiCol'),WEI_RAMPS[S.hyd.ramp].flat);uniform1(terrainProgram,'uWeiCont',S.hyd.continuous?1:0);uniform1(terrainProgram,'uWeiAlpha',S.hyd.alpha);
  gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,COVER.tex);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uCover'),5);gl.activeTexture(gl.TEXTURE0);uniform1(terrainProgram,'uCoverOn',COVER.on&&S.coverGround?1:0);uniform1(terrainProgram,'uGreen',S.green);uniform1(terrainProgram,'uTexScale',S.texScale);uniform1(terrainProgram,'uTexContrast',S.texContrast);{const av=S.mode==='walk'&&S.avatar&&!S.tour.playing,c=S.camera;gl.uniform4f(gl.getUniformLocation(terrainProgram,'uAvatar'),c.x,av?heightAt(c.x,c.z)+S.air:0,c.z,av?1:0);}gl.uniform2f(gl.getUniformLocation(terrainProgram,'uExtent'),S.width,S.depth);
  uniform1(terrainProgram,'uBare',S.bare?1:0);{const g=terrainProgram.__gridLoc||(terrainProgram.__gridLoc=gl.getUniformLocation(terrainProgram,'uGridOnly'));gl.uniform3f(g,S.groundGrid?1:0,1,10);const gl2=terrainProgram.__gridLinesLoc||(terrainProgram.__gridLinesLoc=gl.getUniformLocation(terrainProgram,'uGridLines'));gl.uniform1f(gl2,S.gridLines?1:0);}uniform1(terrainProgram,'uAlpha',1);uniform1(terrainProgram,'uVE',S.ve);uniform1(terrainProgram,'uZRef',S.min);
  uniform3(terrainProgram,'uSky',[fc[0]*.62+.08,fc[1]*.72+.1,fc[2]*.8+.16]);
  if(typeof bindLandTextures==='function')bindLandTextures(terrainProgram);else{uniform1(terrainProgram,'uLandOn',0);uniform1(terrainProgram,'uStandOn',0);}
  {const fc4=window.VegApp&&VegApp.farCanopy?VegApp.farCanopy():null;gl.uniform4fv(gl.getUniformLocation(terrainProgram,'uFarCan'),fc4||[0,0,0,0]);}
  if(typeof driveUniforms==='function')driveUniforms(terrainProgram);if(typeof paintUniforms==='function')paintUniforms(terrainProgram);if(typeof displayUniforms==='function')displayUniforms(terrainProgram);if(typeof earthUniforms==='function')earthUniforms(terrainProgram);if(typeof grassUniforms==='function')grassUniforms(terrainProgram);if(typeof floorUniforms==='function')floorUniforms(terrainProgram);
  if(ground)drawTerrain(mul4(proj,view),shot?0:undefined);
  if(ground&&S.hydro&&!S.hillshade){gl.disable(gl.CULL_FACE);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-2);
    if(S.hyd.model)drawMesh(modelMesh,1);if(S.hyd.mapped)drawMesh(mappedMesh,1);
    if(S.hyd.boundary&&S.hyd.wet){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);uniform1(terrainProgram,'uAlpha',.55);drawMesh(boundaryMesh,3);uniform1(terrainProgram,'uAlpha',.28);drawMesh(boundaryLine,3,gl.LINES);uniform1(terrainProgram,'uAlpha',1);gl.depthMask(true);gl.disable(gl.BLEND);}
    gl.disable(gl.POLYGON_OFFSET_FILL);gl.enable(gl.CULL_FACE);}
  if(ground&&S.source==='demo'&&!S.hillshade){
    gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-1);
    drawMesh(trailMesh,2);if(S.showWater)drawMesh(waterMesh,1);gl.disable(gl.POLYGON_OFFSET_FILL);}
  if(ground&&typeof earthDraw==='function')earthDraw(proj,view,time);
  if(!shot&&typeof drawSurround==='function')drawSurround(proj,view,time); // the ground beyond the square, to the horizon (surround.js)
  if(ground&&!S.bare&&!S.hillshade)drawChannels(proj,view,time);
  if(ground&&!S.bare&&!S.hillshade&&typeof drawTracks==='function')drawTracks(proj,view); // the tyre tracks (drive.js)
  if(!S.bare&&!S.hillshade)drawForest(proj,view,time);
  if(!shot&&!S.bare&&!S.hillshade&&!S.groundGrid&&typeof drawGrass==='function')drawGrass(proj,view,time); // painted grass (grass.js)
  if(!shot&&!S.bare&&!S.hillshade&&!S.groundGrid&&typeof drawFloor==='function')drawFloor(proj,view,time); // forest-floor detail (groundcover.js)
  if(!S.bare&&!S.hillshade&&S.canopy==='cloud')drawCloud(proj,view);
  if(!S.bare&&!S.hillshade)drawImported(proj,view);
  if(typeof drawGeology==='function')drawGeology(proj,view,time,!!shot); // bedrock, cliffs and boulders from the Geological Studio (geology.js)
  if(ground&&typeof drawWater==='function'&&!S.hillshade)drawWater(proj,view,time);
  if(shot){gl.bindVertexArray(null);return;} // a capture: none of what follows the viewer
  drawAvatar(proj,view,S.dt||.016);
  if(typeof drawVehicle==='function')drawVehicle(proj,view,S.dt||.016);
  if(tourLines&&!S.tour.playing){commonUniforms(terrainProgram,proj,view,time);gl.uniform1i(gl.getUniformLocation(terrainProgram,'uHydro'),1);drawMesh(tourLines,3,gl.LINES);}
  if(typeof drawBotany==='function')drawBotany(proj,view,time); // Botany Blast's badges and heat map (games/botanyblast/botany.js)
  if(typeof drawZombies==='function')drawZombies(proj,view,time); // Deadfall's dead (games/deadfall/zombie.js); they write depth, so before the see-through things
  if(typeof drawAcorn==='function')drawAcorn(proj,view,time); // Acorn Alley's acorns, squirrel and raccoons (games/acornalley/acorn.js)
  if(hdr)POST.end(proj); // resolve, ambient occlusion, bloom, tone curve: the picture, on the canvas (post.js)
  updateNavigator(view);
  if(typeof updatePins==='function')updatePins(proj,view);
  if(typeof updateToolbarOverlays==='function')updateToolbarOverlays(proj,view);
  gl.bindVertexArray(null);
}
/* THE SQUARE FROM STRAIGHT ABOVE, as the 3D view draws it (the plan view's Rendered layer, planview.js): an orthographic
 * camera looking down, north up, every plant at its finest model, no haze or sky. opts: { px (the longer side, ≤ 4096),
 * ground (false: the plants, buildings and models alone, on transparency) }. Returns a 2D canvas, or null. */
let SHOT=null;
function captureTopDown(opts={}){const W=S.width,D=S.depth,cap=Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)),px=Math.max(256,Math.min(opts.px||2048,cap)),ar=W/D,w=ar>=1?px:Math.round(px*ar),h=ar>=1?Math.round(px/ar):px;
  const top=S.min+(S.max-S.min)*S.ve+260,far=top-S.min+500,fbo=gl.createFramebuffer(),tex=gl.createTexture(),rb=gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.bindTexture(gl.TEXTURE_2D,null);
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE,cam={...S.camera},haze=S.haze,ground=opts.ground!==false;let out=null;
  try{if(!ok)throw new Error('the target could not be made at '+w+' × '+h);
    // every plant at its finest model (the LOD buckets are filled again from where the viewer is, below)
    for(const g of forestGroups){if(g.hero)g.hero.vis=g.hero.count=0;g.lods.forEach((m,i)=>{if(i===0&&g.n){gl.bindBuffer(gl.ARRAY_BUFFER,m.ib);gl.bufferData(gl.ARRAY_BUFFER,g.data.subarray(0,g.n*8),gl.DYNAMIC_DRAW);m.vis=m.count=g.n;}else m.vis=m.count=0;});}
    S.camera.x=0;S.camera.z=0;S.camera.y=top;S.haze=false;
    SHOT={fbo,w,h,ground,view:new Float32Array([1,0,0,0,0,0,1,0,0,-1,0,0,0,0,-top,1]),proj:ortho(-W/2,W/2,-D/2,D/2,1,far)};draw(performance.now()*.001,SHOT);
    const raw=new Uint8Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raw);
    // foliage drawn for alpha-to-coverage leaves a partial alpha: on the ground it is opaque; alone, a leaf is there or not
    for(let k=3;k<raw.length;k+=4)raw[k]=ground?255:raw[k]>24?255:0;
    const c=document.createElement('canvas');c.width=w;c.height=h;const g2=c.getContext('2d'),im=g2.createImageData(w,h);
    for(let j=0;j<h;j++)im.data.set(raw.subarray((h-1-j)*w*4,(h-j)*w*4),j*w*4);g2.putImageData(im,0,0);out=c;
  }catch(e){console.warn('[plan] the view from above could not be drawn:',e);}
  finally{SHOT=null;Object.assign(S.camera,cam);S.haze=haze;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fbo);gl.deleteTexture(tex);gl.deleteRenderbuffer(rb);gl.viewport(0,0,canvas.width,canvas.height);lodAnchor=null;updateLOD(true);}
  return out;}
// Tobler's hiking function: walking pace against slope, as a share of the pace on the level (fastest on a gentle downgrade).
function toblerFactor(x,z,dx,dz){const l=Math.hypot(dx,dz)||1,g=(rawHeightAt(x+dx/l*2,z+dz/l*2)-rawHeightAt(x,z))/2;return Math.exp(-3.5*Math.abs(g+.05))/Math.exp(-3.5*.05);}
/* A gamepad in Studio (gamepad.js, through controls.js): read once a frame while Studio is in front. Its right stick turns
 * the view exactly as the mouse does (setMouseLook), its bumpers step through the ways of travelling. Without the module,
 * or with another environment in front, every axis is zero. */
const PAD_IDLE=Object.freeze({forward:0,side:0,lift:0,turn:0,pitch:0,fast:false,brake:false,jump:false,step:0,active:false});
function studioPad(dt){
  const GP=window.OzoneGamepad,C=window.OzoneControls,env=document.body.dataset.env;
  if(!GP||!C||!C.padInput||(env&&env!=='studio')||window.IslandFlight?.active)return S.pad=PAD_IDLE;
  const g=S.pad=GP.read(S.mode,S.frame);if(!g.active&&!g.step)return g;
  if(g.turn||g.pitch){const sc=S.mode==='orbit'?.004:.00225;setMouseLook(g.turn*C.PAD_LOOK*dt/sc,-g.pitch*C.PAD_LOOK*C.PAD_PITCH*dt/sc);}
  if(g.step){const next=C.cycleMode(C.modesOf('studio'),S.mode,g.step);if(next!==S.mode)navigateStudio(next);}
  return g;
}
/* Places kept for this terrain (bookmarks.js), by its source id: a pose is { mode, x, y, z, yaw, pitch } and, in orbit, the
 * point orbited and the distance from it. Going to one is eased; any key, the stick or a gamepad takes over. */
let STUDIO_GLIDE=null;
const studioPlaceKey=()=>(window.OzoneBookmarks&&S.source?OzoneBookmarks.worldKey('studio',S.source+'|'+Math.round(S.width)+'x'+Math.round(S.depth)):'');
function studioPose(){const c=S.camera,o={mode:S.mode,x:c.x,y:c.y,z:c.z,yaw:c.yaw,pitch:c.pitch};if(S.mode==='orbit'){o.ox=S.orbit.x;o.oy=S.orbit.y;o.oz=S.orbit.z;o.dist=S.orbit.dist;}return o;}
function studioPoseSet(q){const c=S.camera,fin=Number.isFinite;if(!q||!fin(q.x)||!fin(q.z))return;
  c.x=clamp(q.x,-S.width*.485,S.width*.485);c.z=clamp(q.z,-S.depth*.485,S.depth*.485);if(fin(q.y))c.y=Math.max(q.y,heightAt(c.x,c.z)+1.2);if(fin(q.yaw))c.yaw=q.yaw;if(fin(q.pitch))c.pitch=q.pitch;
  if(S.mode==='orbit'&&fin(q.ox)&&fin(q.oz)){S.orbit.x=clamp(q.ox,-S.width*.48,S.width*.48);S.orbit.z=clamp(q.oz,-S.depth*.48,S.depth*.48);if(fin(q.oy))S.orbit.y=q.oy;if(fin(q.dist))S.orbit.dist=Math.max(12,q.dist);}}
function studioGoPose(q){
  const B=window.OzoneBookmarks;if(!B||!q)return;if(S.tour.playing)tourStop();
  const orbit=q.mode==='orbit'&&Number.isFinite(q.ox);
  if(orbit){if(S.mode!=='orbit')setMode('orbit');}else if(S.mode!=='fly')setMode('fly'); // travel through the air (or round the orbit), then arrive as it was kept
  const from=studioPose(),to={...q,mode:orbit?'orbit':'fly'};
  if(orbit){from.ox=S.orbit.x;from.oy=S.orbit.y;from.oz=S.orbit.z;from.dist=S.orbit.dist;}
  STUDIO_GLIDE={g:B.glide(from,to),mode:q.mode};
}
function studioGlide(dt){
  const G=STUDIO_GLIDE,k=S.keys,n=S.nav;if(!G)return false;studioPad(dt);
  if(k.size||n.jx||n.jy||n.hold||(S.pad&&S.pad.active)||S.tour.playing||S.mode==='drive'){STUDIO_GLIDE=null;return false;}
  studioPoseSet(G.g.step(dt));
  if(G.g.done){STUDIO_GLIDE=null;if((G.mode==='walk'||G.mode==='drive')&&S.mode!==G.mode){const yaw=S.camera.yaw,pitch=S.camera.pitch;setMode(G.mode);S.camera.yaw=yaw;if(G.mode==='walk')S.camera.pitch=clamp(pitch,-1,1);}}
  return true;
}
function update(dt){const c=S.camera,k=S.keys,n=S.nav,was=[c.x,c.z];dt=Math.min(dt,.07);navFrame(dt);
  if(S.tour.playing){tourStep(dt);return;}
  if(STUDIO_GLIDE&&studioGlide(dt))return; // on the way to a bookmark (bookmarks.js)
  const GP=studioPad(dt); // a gamepad's axes for this frame, beside the keys' and the stick's (gamepad.js; all zero without one)
  if(S.mode==='drive'&&typeof driveUpdate==='function'){driveUpdate(dt);return;}
  // The arrow keys mean what controls.js says they mean: left and right turn; up and down move, or tilt the view in flight.
  const AR=OzoneControls.arrows(S.mode,(k.has('arrowright')?1:0)-(k.has('arrowleft')?1:0),(k.has('arrowup')?1:0)-(k.has('arrowdown')?1:0));
  let front=(k.has('w')?1:0)-(k.has('s')?1:0)+AR.forward-n.jy+GP.forward;
  let side=(k.has('d')?1:0)-(k.has('a')?1:0)+n.jx+GP.side;
  // Q and E turn; under cruise control A and D turn too, so one hand steers.
  let turn=(S.mode==='fly'?0:(k.has('e')?1:0)-(k.has('q')?1:0))+AR.turn; // in flight E and Q climb and descend, as on an island and a planet (controls.js)
  if(AR.pitch)c.pitch=clamp(c.pitch+AR.pitch*dt,-1.38,1.38);
  // Space in flight brakes, as on an island and a planet; this flight has no momentum, so it stops (controls.js SPACE).
  const halt=S.mode==='fly'&&(k.has(' ')||k.has('space')||GP.brake);if(halt)front=side=0;
  if(S.mode==='walk'&&S.cruise){if(k.has('s')||k.has('arrowdown'))setCruise(false);else{turn+=side;side=0;front=1;}}
  if(turn)c.yaw+=turn*dt*1.6*(S.mode==='orbit'?-1:1);
  const hold=n.hold,sprint=k.has('shift')||GP.fast?2.5:1,step=dt*S.speed*sprint;
  if(hold==='tiltup')c.pitch=clamp(c.pitch+dt*.8,S.mode==='orbit'?-1.4:-1.38,S.mode==='orbit'?-.04:1.38);
  if(hold==='tiltdown')c.pitch=clamp(c.pitch-dt*.8,S.mode==='orbit'?-1.4:-1.38,S.mode==='orbit'?-.04:1.38);
  if(S.mode==='orbit'){
    if(hold==='in')S.orbit.dist=Math.max(12,S.orbit.dist*Math.exp(-dt*1.2));if(hold==='out')S.orbit.dist=Math.min(Math.max(S.width,S.depth)*2.2,S.orbit.dist*Math.exp(dt*1.2));
    if(hold==='up')c.pitch=clamp(c.pitch-dt*.8,-1.4,-.04);if(hold==='down')c.pitch=clamp(c.pitch+dt*.8,-1.4,-.04);
    if(NAVG.style==='grab'){navKeyPan(front,side,dt,k.has('shift'));return;}
    if(front||side){const sp=step*Math.max(1.5,S.orbit.dist/60);S.orbit.x+=(-Math.sin(c.yaw)*front+Math.cos(c.yaw)*side)*sp;S.orbit.z+=(-Math.cos(c.yaw)*front-Math.sin(c.yaw)*side)*sp;S.orbit.x=clamp(S.orbit.x,-S.width*.48,S.width*.48);S.orbit.z=clamp(S.orbit.z,-S.depth*.48,S.depth*.48);S.orbit.y=heightAt(S.orbit.x,S.orbit.z)+22;}
    return;
  }
  if(S.mode==='fly'){if(hold==='in')front+=1.5;if(hold==='out')front-=1.5;}
  let moved=0;
  if(front||side){let length=Math.max(1,Math.hypot(front,side));front/=length;side/=length;
    const dx=(Math.sin(c.yaw)*front)+(Math.cos(c.yaw)*side),dz=(-Math.cos(c.yaw)*front)+(Math.sin(c.yaw)*side);
    const pace=S.mode==='walk'&&S.tobler?toblerFactor(c.x,c.z,dx,dz):1;moved=step*pace;
    // Flight may leave the square, over the rings of ground round it (surround.js); walking stays on the square.
    const out=S.mode==='fly'&&typeof surroundReach==='function'?surroundReach()*.6:0;
    c.x=clamp(c.x+dx*moved,-S.width*.485-out,S.width*.485+out);c.z=clamp(c.z+dz*moved,-S.depth*.485-out,S.depth*.485+out);
    if(S.mode==='fly')c.y+=Math.sin(c.pitch)*front*step;
    // The figure turns to face the way it is going.
    const want=Math.atan2(dx,-dz);let d=((want-S.facing+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;S.facing+=d*Math.min(1,dt*10);}
  if(S.mode==='walk'){c.x=clamp(c.x,-S.width*.485,S.width*.485);c.z=clamp(c.z,-S.depth*.485,S.depth*.485);} // back onto the square, if flight had left it
  const away=Math.abs(c.x)>S.width/2||Math.abs(c.z)>S.depth/2,sg=away&&typeof surroundGround==='function'?surroundGround(c.x,c.z):null;let ground=sg!=null?sg:heightAt(c.x,c.z);
  // Rock from the Geological Studio (geology.js) is solid: the walker stands on an outcrop, and a step up more than ~1.4 m (a cliff) is refused.
  if(!away&&typeof geologyGround==='function'){const rg=geologyGround(c.x,c.z);if(rg!=null&&rg>ground){if(S.mode==='walk'&&rg-(c.y-2.05)>1.4&&S.air<=0){c.x=was[0];c.z=was[1];ground=Math.max(heightAt(c.x,c.z),geologyGround(c.x,c.z)??-1e9);}else ground=rg;}}
  if(S.mode==='walk'){
    // Jump: a simple ballistic hop; the eye otherwise follows the ground with a little easing, and bobs with the stride in first person.
    if((k.has(' ')||k.has('space')||GP.jump)&&S.air<=0&&S.vy<=0)S.vy=4.4;
    if(S.air>0||S.vy>0){S.vy-=9.81*dt;S.air=Math.max(0,S.air+S.vy*dt);if(S.air===0)S.vy=0;}
    moved=Math.hypot(c.x-was[0],c.z-was[1]);
    S.stride+=Math.PI*OzoneControls.advanceGait(S.gait,moved,dt,window.OzoneFigure?.current);
    const bob=!S.avatar?Math.sin(S.stride*4)*.024*S.gait.amp:0;
    c.y=lerp(c.y,ground+2.05+S.air+bob,S.air>0?1:Math.min(1,dt*13));}
  else{if(!halt)c.y+=clamp((k.has('e')||hold==='up'?1:0)-(k.has('control')||k.has('c')||k.has('q')||hold==='down'?1:0)+GP.lift,-1,1)*step;c.y=Math.max(ground+2.1,c.y);c.y=Math.min(c.y,ground+600);}
}
function setCruise(on){S.cruise=on;$('cruiseToggle').checked=on;$('cruiseBadge').hidden=!on||S.mode!=='walk';}

/* ===================================================================== FLIGHT PATHS
 * A path is a list of points on the ground, each with a height above ground. The camera flies a smooth curve through
 * them (Catmull–Rom), holding each point's height above the terrain it passes over and easing between them. */
function tourBuild(){const T=S.tour,P=T.pts;T.samples=null;if(P.length<2){tourMesh();return;}
  const n=P.length,at=i=>T.loop?P[((i%n)+n)%n]:P[clamp(i,0,n-1)],segs=T.loop?n:n-1,out=[];
  for(let sg=0;sg<segs;sg++){const p0=at(sg-1),p1=at(sg),p2=at(sg+1),p3=at(sg+2),steps=Math.max(8,Math.ceil(Math.hypot(p2.x-p1.x,p2.z-p1.z)/3));
    for(let q=0;q<steps;q++){const t=q/steps,t2=t*t,t3=t2*t,cr=(a,b,c2,d)=>.5*((2*b)+(-a+c2)*t+(2*a-5*b+4*c2-d)*t2+(-a+3*b-3*c2+d)*t3);
      out.push({x:clamp(cr(p0.x,p1.x,p2.x,p3.x),-S.width*.49,S.width*.49),z:clamp(cr(p0.z,p1.z,p2.z,p3.z),-S.depth*.49,S.depth*.49),agl:Math.max(1.5,p1.agl+(p2.agl-p1.agl)*smooth(t))});}}
  if(!T.loop)out.push({x:P[n-1].x,z:P[n-1].z,agl:P[n-1].agl});else out.push({...out[0]});
  // Height: the ground under the curve, smoothed over ~12 m so the camera rides the terrain's shape and not every bump, plus the height above ground.
  const g=out.map(o=>heightAt(o.x,o.z));let acc=0;
  out.forEach((o,i)=>{let sum=0,cnt=0;for(let q=-4;q<=4;q++){const j=T.loop?((i+q)%(out.length-1)+out.length-1)%(out.length-1):clamp(i+q,0,out.length-1);sum+=g[j];cnt++;}o.y=Math.max(g[i]+1.5,sum/cnt+o.agl);
    if(i)acc+=Math.hypot(o.x-out[i-1].x,o.y-out[i-1].y,o.z-out[i-1].z);o.s=acc;});
  T.samples=out;T.length=acc;T.centre=[P.reduce((a,p)=>a+p.x,0)/n,P.reduce((a,p)=>a+p.z,0)/n];tourMesh();}
let tourLines=null;
function tourMesh(){destroyMesh(tourLines);tourLines=null;const T=S.tour,v=[],i=[];
  if(T.samples)T.samples.forEach((o,q)=>{v.push(o.x,o.y,o.z,0,1,0,0,0);if(q)i.push(q-1,q);});
  for(const p of T.pts){const b=v.length/8,g=heightAt(p.x,p.z);v.push(p.x,g,p.z,0,1,0,0,0,p.x,g+p.agl,p.z,0,1,0,0,0);i.push(b,b+1);}   // a post from the ground to each point
  if(v.length)tourLines=makeStaticMesh(v,i);tourList();}
function tourAt(sd){const A=S.tour.samples;let lo=0,hi=A.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(A[m].s<=sd)lo=m;else hi=m;}const a=A[lo],b=A[hi],t=b.s>a.s?(sd-a.s)/(b.s-a.s):0;return[a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t];}
function tourStep(dt){const T=S.tour,c=S.camera;T.s+=T.speed*dt;
  if(T.s>=T.length){if(T.loop)T.s%=T.length;else{tourStop(true);return;}}
  const p=tourAt(T.s),ahead=tourAt(T.loop?(T.s+14)%T.length:Math.min(T.length,T.s+14));c.x=p[0];c.y=p[1];c.z=p[2];
  let tgt=T.look==='centre'?[T.centre[0],heightAt(T.centre[0],T.centre[1])+2,T.centre[1]]:T.look==='down'?[ahead[0],heightAt(ahead[0],ahead[2]),ahead[2]]:ahead;
  const dx=tgt[0]-c.x,dy=tgt[1]-c.y,dz=tgt[2]-c.z,l=Math.hypot(dx,dy,dz)||1,yaw=Math.atan2(dx,-dz),pitch=Math.asin(clamp(dy/l,-1,1));
  // Ease the view round, the short way, so corners and the start are not a snap.
  let d=((yaw-c.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;const e=T.fresh?1:Math.min(1,dt*3.5);c.yaw+=d*e;c.pitch+=(pitch-c.pitch)*e;T.fresh=false;
  $('tourStats').textContent=`Flying · ${Math.round(T.s)} of ${Math.round(T.length)} m`;}
function tourPlay(){const T=S.tour;if(T.pts.length<2){showToast('Add at least two points to make a path');return;}tourBuild();setMode('fly');T.s=0;T.fresh=true;T.playing=true;document.exitPointerLock?.();
  if($('tourRec').checked&&canvas.captureStream&&window.MediaRecorder){try{const chunks=[],mr=new MediaRecorder(canvas.captureStream(30),{mimeType:MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm',videoBitsPerSecond:12e6});
      mr.ondataavailable=e=>e.data.size&&chunks.push(e.data);mr.onstop=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(chunks,{type:'video/webm'}));a.download='terrain-flight-'+new Date().toISOString().slice(0,10)+'.webm';a.click();showToast('Flight video saved');};mr.start();T.rec=mr;}
    catch(e){console.warn(e);showToast('Video recording is not available in this browser');}}
  showToast('Flying the path · any movement key or STOP ends it');}
function tourStop(finished){const T=S.tour;if(!T.playing)return;T.playing=false;if(T.rec){try{T.rec.stop();}catch(e){}T.rec=null;}$('tourStats').textContent=finished?'Path complete':'Stopped';}
function tourList(){const T=S.tour,el=$('tourList');el.innerHTML=T.pts.map((p,i)=>`<div class="tour-row"><b>${i+1}</b><span>${p.x>=0?'+':''}${p.x.toFixed(0)}, ${p.z>=0?'+':''}${p.z.toFixed(0)} m</span><input type="number" min="1.5" max="600" step="1" value="${p.agl}" data-tour-agl="${i}" title="Height above ground at this point (m)" /><button data-tour-del="${i}" title="Remove this point">×</button></div>`).join('');
  if(!T.playing)$('tourStats').textContent=T.pts.length>1&&T.samples?`${T.pts.length} points · ${Math.round(T.length)} m · about ${Math.round(T.length/T.speed)} s at ${T.speed} m/s`:T.pts.length?'Add another point to make a path':'';}
function tourAddPoint(x,z,agl){S.tour.pts.push({x:clamp(x,-S.width*.49,S.width*.49),z:clamp(z,-S.depth*.49,S.depth*.49),agl:Math.round(agl??S.tour.agl)});tourBuild();}

/* The walking figure: a jointed person built from rounded segments (stretched spheres), drawn with the model renderer.
 * The feet are planted on the ground where they actually fall: each ankle is placed on the terrain under it (lifted while it
 * swings forward), the hips sit as high as the lower foot allows, and the knees bend to fit — so the figure stands on slopes. */
let BALL=null;const makeBall=()=>{const v=[],ix=[],A=14,B=9;for(let j=0;j<=B;j++){const ph=j/B*Math.PI,y=Math.cos(ph),r=Math.sin(ph);for(let i=0;i<=A;i++){const th=i/A*TAU,x=r*Math.cos(th),z=r*Math.sin(th);v.push(x,y,z,x,y,z,i/A,j/B);}}
  for(let j=0;j<B;j++)for(let i=0;i<A;i++){const a=j*(A+1)+i,b=a+A+1;ix.push(a,b,a+1,a+1,b,b+1);}
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);
  for(const [nm,cnt,o] of[['aPos',3,0],['aNorm',3,12],['aUV',2,24]]){const loc=gl.getAttribLocation(modelProgram,nm);if(loc<0)continue;gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,cnt,gl.FLOAT,false,32,o);}
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);gl.bindVertexArray(null);return{vao,count:ix.length};};
const AV={breath:0,look:0};
/* Proportions of a 1.78 m adult (in metres, from the ground): ankle 0.085, knee 0.52, hip 0.95, waist 1.10, shoulder 1.46,
 * chin 1.56, crown 1.78. The body is drawn from tapered segments — each limb an upper bulk and a slimmer lower part, so a
 * thigh narrows to the knee and a calf swells behind the shin — around joints placed by the walk cycle:
 *  - feet are planted where they fall on the terrain and ROLL through each step (heel strike, flat stance, toe-off, toes up in swing);
 *  - the pelvis turns with the stepping leg and the shoulders counter-turn against it; the arms swing opposite the legs;
 *  - the body leans into its speed and into the slope, breathes when standing, and the head turns toward where you look. */
function drawAvatar(proj,view,dt=.016){const on=S.mode==='walk'&&S.avatar&&!S.tour.playing;$('reticle').style.visibility=on||S.mode==='drive'||(typeof PAINT!=='undefined'&&PAINT.active)?'hidden':'';if(!on)return;if(window.drawModelFigure&&drawModelFigure(proj,view,dt))return; // a rigged character in the surveyor's place (figure.js)
  const c=S.camera;commonUniforms(modelProgram,proj,view,0);const U=n=>gl.getUniformLocation(modelProgram,n);gl.uniform1f(U('uHasTex'),0);if(!BALL)BALL=makeBall();gl.bindVertexArray(BALL.vao);gl.disable(gl.CULL_FACE);
  const V3={add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len:a=>Math.hypot(a[0],a[1],a[2]),norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l];},lerp:(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]};
  const {add,sub,mul,dot,cross,norm}=V3;
  const h=S.facing,F=[Math.sin(h),0,-Math.cos(h)],R=[Math.cos(h),0,Math.sin(h)];
  const {amp,run}=S.gait,ph=S.gait.phase*Math.PI*2,stepLen=lerp(.27,.48,run)*amp,thigh=.44,shin=.435,LEG=thigh+shin;
  AV.breath+=dt*(1.4+2.2*run*amp);const breath=Math.sin(AV.breath)*(1-amp*.6);
  // The head turns toward the view (within what a neck allows); the eye is behind the figure, so the view yaw is the look direction.
  let dl=((c.yaw-h+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;AV.look=lerp(AV.look,clamp(dl,-1,1)*.55,Math.min(1,dt*4));
  // Rotations about the vertical: pelvis turns with the stride, shoulders against it.
  const yawV=(v,a)=>[v[0]*Math.cos(a)-v[2]*Math.sin(a),v[1],v[0]*Math.sin(a)+v[2]*Math.cos(a)];
  const hipTurn=Math.sin(ph)*.07*amp,shTurn=-Math.sin(ph)*.11*amp*(1+run*.5);
  const Rh=yawV(R,hipTurn),Fh=yawV(F,hipTurn),Rs=yawV(R,shTurn),Fs=yawV(F,shTurn),Rk=yawV(R,AV.look),Fk=yawV(F,AV.look);
  // Lean: forward with speed, into the slope underfoot.
  const fwdSlope=(heightAt(c.x+F[0]*.5,c.z+F[2]*.5)-heightAt(c.x-F[0]*.5,c.z-F[2]*.5));
  const leanF=lerp(.02,.16,run)*amp+clamp(fwdSlope*.18,-.06,.12);
  // An ellipsoid between two points: rw across (along `side`), rd front to back.
  const ell=(a,b,rw,rd,col,pad=.45,side=R)=>{const d=sub(b,a),l=V3.len(d),Y=l>1e-5?mul(d,1/l):[0,1,0];let X=sub(side,mul(Y,dot(side,Y)));if(V3.len(X)<.05)X=sub(F,mul(Y,dot(F,Y)));X=norm(X);const Z=cross(X,Y),m=mul(add(a,b),.5),hl=l/2+Math.min(rw,rd)*pad;
    gl.uniformMatrix4fv(U('uModel'),false,new Float32Array([X[0]*rw,X[1]*rw,X[2]*rw,0,Y[0]*hl,Y[1]*hl,Y[2]*hl,0,Z[0]*rd,Z[1]*rd,Z[2]*rd,0,m[0],m[1],m[2],1]));gl.uniform4fv(U('uColor'),col);gl.drawElements(gl.TRIANGLES,BALL.count,gl.UNSIGNED_SHORT,0);};
  const ball=(p,r,col,rd=r,side=R)=>ell(add(p,[0,-r*.01,0]),add(p,[0,r*.01,0]),r,rd,col,1,side);
  // A segment drawn as two overlapping ellipsoids: bulk near `a` (rw0), slimmer toward `b` (rw1); the bulk may sit off-axis (`off`).
  const limb=(a,b,rw0,rw1,rd0,rd1,col,off=[0,0,0],side=R)=>{const m=V3.lerp(a,b,.42);ell(add(a,off),add(m,off),rw0,rd0,col,.5,side);ell(V3.lerp(a,b,.3),b,rw1,rd1,col,.45,side);};
  const vest=[.95,.42,.07,1],band=[.86,.88,.74,1],shirt=[.24,.34,.43,1],pants=[.21,.23,.22,1],skin=[.82,.63,.51,1],boots=[.20,.14,.10,1],sole=[.07,.06,.05,1],
    pack=[.24,.31,.21,1],packDark=[.17,.22,.15,1],strap=[.12,.13,.12,1],hair=[.22,.16,.11,1],cap=[.80,.76,.62,1],capDark=[.62,.58,.45,1],bottle=[.30,.55,.62,1];
  // ---- feet: where each ankle goes this instant, and how the foot is pitched (heel strike → flat → toe-off → toes up in swing)
  const feet=[-1,1].map(sd=>{const p=ph+(sd>0?Math.PI:0),fwd=Math.sin(p)*stepLen,swing=Math.max(0,Math.cos(p)),lift=swing*lerp(.1,.23,run)*amp;
    const x=c.x+Rh[0]*sd*.115+F[0]*fwd,z=c.z+Rh[2]*sd*.115+F[2]*fwd,g=heightAt(x,z);
    const gs=Math.atan2(heightAt(x+F[0]*.15,z+F[2]*.15)-heightAt(x-F[0]*.15,z-F[2]*.15),.3);
    // pitch (+ toes up): toes up while swinging forward and at heel strike, heel up at toe-off
    const pitch=gs+amp*(swing>.05?(.25*Math.sin(p)+.15)*Math.min(1,swing*4):-Math.max(0,-Math.sin(p))*.55*Math.max(0,-Math.cos(p)+.3));
    return{sd,fwd,lift,pitch,a:[x,g+.085+lift+S.air,z]};});
  let hipY=Infinity;for(const f of feet)hipY=Math.min(hipY,f.a[1]+Math.sqrt(Math.max(.04,LEG*LEG*.955-f.fwd*f.fwd)));hipY-=.014*amp*Math.abs(Math.sin(ph));
  const sway=Math.sin(ph)*.014*amp+(1-amp)*Math.sin(AV.breath*.23)*.006;
  const P=(rr,ff,side,up,fw=0)=>[c.x+rr[0]*side+ff[0]*fw,hipY+up,c.z+rr[2]*side+ff[2]*fw];
  const Ph=(side,up,fw=0)=>P(Rh,Fh,side+sway,up,fw),Ps=(side,up,fw=0)=>P(Rs,Fs,side+sway*.4,up,fw+leanF*up*1.4);
  // ---- legs
  for(const f of feet){const hip=Ph(f.sd*.092,-.01),d=sub(f.a,hip),dl2=Math.min(V3.len(d),LEG*.999),u=norm(d),half=dl2/2,off=Math.sqrt(Math.max(0,thigh*thigh-half*half));
    let fp=sub(Fh,mul(u,dot(Fh,u)));fp=norm(fp);const knee=add(add(hip,mul(u,half)),mul(fp,off+.012)),ank=add(hip,mul(u,dl2));
    // thigh: quadriceps bulk forward and out at the top, narrowing to the knee
    limb(hip,knee,.092,.068,.098,.072,pants,add(mul(Fh,.012),mul(Rh,f.sd*.006)),Rh);ball(knee,.06,pants,.064,Rh);
    // shin with the calf swelling behind its upper half, slim at the ankle; a trouser cuff over the boot
    const sh=norm(sub(ank,knee)),back=norm(cross(sh,Rh));ell(knee,V3.lerp(knee,ank,.55),.058,.068,pants,.45,Rh);ell(add(V3.lerp(knee,ank,.18),mul(back,-.018)),add(V3.lerp(knee,ank,.55),mul(back,-.012)),.052,.06,pants,.5,Rh);
    ell(V3.lerp(knee,ank,.5),add(ank,[0,.05,0]),.046,.05,pants,.4,Rh);ell(add(ank,[0,.035,0]),add(ank,[0,.085,0]),.058,.062,pants,.3,Rh);
    // boot: the foot is a rigid body pitched about the ankle; upper, toe cap, heel and a darker sole
    const fd=norm([F[0]*Math.cos(f.pitch),Math.sin(f.pitch),F[2]*Math.cos(f.pitch)]),fu=norm(cross(R,fd)).map(v=>-v),up=fu[1]<0?mul(fu,-1):fu;
    const heel=add(add(ank,mul(fd,-.06)),mul(up,-.05)),toe=add(add(ank,mul(fd,.16)),mul(up,-.055)),ball2=add(add(ank,mul(fd,.09)),mul(up,-.045));
    ell(add(ank,mul(up,.02)),add(ank,mul(up,-.03)),.06,.065,boots,.6,R);ell(heel,ball2,.052,.05,boots,.55,R);ell(ball2,toe,.048,.036,boots,.5,R);
    ell(add(heel,mul(up,-.028)),add(toe,mul(up,-.024)),.054,.014,sole,.35,R);}
  // ---- trunk: pelvis and seat, abdomen, rib cage (breathing), shoulder girdle; the vest over it with reflective bands
  const pel=Ph(0,.03),waist=Ps(0,.2),chest=Ps(0,.38),neckB=Ps(0,.51),neckT=P(Rk,Fk,0,.6,leanF*1.25+.005),head=P(Rk,Fk,0,.715,leanF*1.3+.012);
  ell(Ph(-.085,.005),Ph(.085,.005),.105,.11,pants,.9,Rh);ell(Ph(-.05,-.005,-.045),Ph(.05,-.005,-.045),.085,.075,pants,.9,Rh); // hips and seat
  ell(pel,waist,.142,.105,shirt,.5,Rh);
  const br=1+breath*.012;ell(waist,chest,.168*br,.118*br,vest,.55,Rs);ell(V3.lerp(chest,neckB,.1),neckB,.15,.105,vest,.5,Rs);
  for(const t of[.25,.62])ell(V3.lerp(waist,chest,t),add(V3.lerp(waist,chest,t),[0,.03,0]),.172*br,.122*br,band,.05,Rs); // reflective bands
  const shL=Ps(-.178,.455),shR=Ps(.178,.455);ell(add(neckB,mul(Rs,-.02)),shL,.06,.075,vest,.6,Rs);ell(add(neckB,mul(Rs,.02)),shR,.06,.075,vest,.6,Rs); // trapezius slope
  // ---- pack: rounded body, lid, side bottle, shoulder straps over the shoulders to the chest, hip belt and sternum strap
  const pb=-.17,pBot=Ps(0,.13,pb),pTop=Ps(0,.47,pb-.01);
  ell(pBot,pTop,.14,.085,pack,.75,Rs);ell(Ps(0,.47,pb+.01),Ps(0,.51,pb-.005),.13,.085,packDark,.4,Rs);ell(Ps(0,.22,pb-.07),Ps(0,.36,pb-.075),.09,.03,packDark,.6,Rs);
  ell(Ps(.13,.16,pb+.01),Ps(.13,.3,pb+.01),.035,.035,bottle,.6,Rs);
  for(const sd of[-1,1]){const top=Ps(sd*.11,.49,-.1),over=Ps(sd*.13,.5,.02),front=Ps(sd*.1,.22,.105);ell(top,over,.024,.012,strap,.3,Rs);ell(over,front,.024,.013,strap,.3,Rs);}
  ell(Ps(-.09,.33,.118),Ps(.09,.33,.118),.012,.01,strap,.2,Rs);
  ell(Ph(-.16,.13,.01),Ph(.16,.13,.01),.026,.115,strap,.25,Rh);
  // ---- neck and head: skull, jaw, nose, ears, hair at the back, cap with its peak
  ell(neckB,neckT,.052,.056,skin,.5,Rk);
  ell(add(head,[0,-.075,0]),add(head,[0,.07,0]),.083,.098,skin,.55,Rk);ell(add(head,add(mul(Fk,.035),[0,-.075,0])),add(head,add(mul(Fk,.045),[0,-.02,0])),.062,.055,skin,.5,Rk); // skull, jaw
  ell(add(head,add(mul(Fk,.09),[0,-.012,0])),add(head,add(mul(Fk,.1),[0,-.04,0])),.014,.016,skin,.6,Rk); // nose
  for(const sd of[-1,1])ell(add(head,add(mul(Rk,sd*.082),[0,-.02,-.0])),add(head,add(mul(Rk,sd*.084),[0,.018,0])),.01,.022,skin,.6,Rk); // ears
  ell(add(head,add(mul(Fk,-.05),[0,-.07,0])),add(head,add(mul(Fk,-.045),[0,.02,0])),.084,.068,hair,.4,Rk);
  ell(add(head,add(mul(Fk,-.012),[0,.025,0])),add(head,add(mul(Fk,-.012),[0,.088,0])),.092,.104,cap,.4,Rk);ell(add(head,[0,.083,0]),add(head,[0,.092,0]),.04,.04,capDark,.3,Rk);
  ell(add(head,add(mul(Fk,.075),[0,.05,0])),add(head,add(mul(Fk,.16),[0,.04,0])),.068,.012,capDark,.6,Rk);
  // ---- arms swing against the legs; the elbow bends more the faster the pace; relaxed hands with a thumb
  for(const sd of[-1,1]){const p=ph+(sd>0?0:Math.PI),sw=Math.sin(p)*lerp(.42,.95,run)*amp,sh=sd<0?shL:shR,bend=lerp(.2,1.25,run)*amp+.14+Math.max(0,sw)*.35;
    const dirU=norm(add(add(mul(Fs,Math.sin(sw)),[0,-Math.cos(sw),0]),mul(Rs,sd*(.2+.07*run)))),el=add(sh,mul(dirU,.29)),a2=sw+bend,dirF=norm(add(add(mul(Fs,Math.sin(a2)),[0,-Math.cos(a2),0]),mul(Rs,-sd*.03))),wr=add(el,mul(dirF,.25));
    ball(add(sh,mul(Rs,sd*.006)),.056,shirt,.062,Rs);limb(sh,el,.048,.039,.052,.041,shirt,mul(Fs,.006),Rs);ball(el,.037,shirt,.039,Rs);limb(el,wr,.041,.03,.039,.028,shirt,[0,0,0],Rs);
    const palm=add(wr,mul(dirF,.05)),tip=add(wr,mul(dirF,.11)),inward=mul(Rs,-sd);
    ell(add(wr,mul(dirF,.005)),palm,.036,.017,skin,.6,Rs);ell(palm,add(tip,mul(inward,.012)),.034,.016,skin,.5,Rs);ell(add(wr,add(mul(dirF,.02),mul(inward,.022))),add(wr,add(mul(dirF,.065),add(mul(inward,.03),mul(Fs,.012)))),.011,.011,skin,.6,Rs);}
  gl.enable(gl.CULL_FACE);}
function loop(t){if(window.OzonePlanetView?.active||window.IslandFlight?.active||(document.body.dataset.env==='lab'&&document.body.dataset.lab)){ // the full-screen Vegetation Lab covers the terrain: drawing it under the Lab only spends the GPU (and on an iPad, the memory the Lab's view needs)
  S.lastTime=t;requestAnimationFrame(loop);return;
} // A separate regional view is rendering the screen.
  if(window.PERF&&PERF.skip(t)){requestAnimationFrame(loop);return;} // perf.js: a frame cap, or power saving while nothing moves
  if(!S.lastTime)S.lastTime=t;let dt=clamp((t-S.lastTime)/1000,0,.12);S.lastTime=t;S.frame++;
  S.dt=dt;const c0=performance.now();update(dt);draw(t*.001);if(window.PERF)PERF.frame(t,performance.now()-c0);
  if(S.frame%15===0){let fps=dt>0?1/dt:60;S.fps=lerp(S.fps,fps,.22);updateInstruments();}
  if(t-S.lastMini>200){drawMinimap();S.lastMini=t;}
  requestAnimationFrame(loop);
}
function updateInstruments(){
  const tips=$('navKeys');
  if(tips&&tips.dataset.mode!==S.mode){
    tips.dataset.mode=S.mode;
    tips.textContent=OzoneControls.tips('studio',S.mode);
  }
  let c=S.camera,ground=rawHeightAt(clamp(c.x,-S.width*.5,S.width*.5),clamp(c.z,-S.depth*.5,S.depth*.5));
  $('elevValue').textContent=ground.toFixed(1);
  let bearing=((c.yaw*180/Math.PI)%360+360)%360;$('bearingValue').textContent=String(Math.round(bearing)).padStart(3,'0')+'°';
  $('posX').textContent=(c.x>=0?'+':'')+c.x.toFixed(1)+' m';$('posZ').textContent=(c.z>=0?'+':'')+c.z.toFixed(1)+' m';
  $('fpsValue').textContent=Math.round(S.fps);$('frameLabel').textContent=S.source==='demo'?'ILLUSTRATIVE TERRAIN':S.proc?'GENERATED TERRAIN':'IMPORTED DTM';
  studioHud(c,ground,bearing);}
/* The exploration bar every environment shares (hud.js), shown in Explore (body.oz-explore; shell.js): put up the first time
 * Explore is entered and fed from here, a few times a second. Without hud.js, or on a game's own page, there is none. */
let STUDIO_HUD=null,STUDIO_HUD_TRIED=false;const HUD_WAS={x:0,y:0,z:0,t:0,v:0};
function studioHud(c,ground,bearing){
  if(!document.body.classList.contains('oz-explore')||document.body.dataset.play)return;
  if(!STUDIO_HUD&&!STUDIO_HUD_TRIED){STUDIO_HUD_TRIED=true;
    if(window.OzoneHud&&OzoneHud.mount){try{STUDIO_HUD=OzoneHud.mount($('app'),{env:'studio',modes:OzoneControls.modesOf('studio'),onMode:m=>navigateStudio(m),
      onHome:window.OzoneShell&&OzoneShell.home?()=>OzoneShell.home():null,refocus:()=>{try{canvas.focus({preventScroll:true});}catch(e){}},
      bookmarks:window.OzoneBookmarks?{key:studioPlaceKey,pose:studioPose,go:studioGoPose}:null});}catch(e){console.warn('[studio] exploration bar',e);}}}
  if(!STUDIO_HUD)return;
  const t=performance.now(),veh=S.mode==='drive'&&typeof DRIVE!=='undefined'?DRIVE:null,at=S.mode==='orbit'?S.orbit:c,W=HUD_WAS;
  if(W.t&&t-W.t>30)W.v=Math.hypot(at.x-W.x,at.y-W.y,at.z-W.z)/((t-W.t)/1000);W.x=at.x;W.y=at.y;W.z=at.z;W.t=t;
  const geo=S.georef&&Array.isArray(S.origin)&&Number.isFinite(S.origin[0])&&Number.isFinite(S.origin[1]),lat=geo?S.origin[0]-c.z/111320:null;
  STUDIO_HUD.update({mode:S.mode,running:S.mode==='walk'&&S.keys.has('shift')&&W.v>.5,heading:bearing,elevation:S.mode==='fly'||S.mode==='orbit'?c.y:ground,agl:c.y-ground,speed:veh?Math.abs(veh.vf):W.v<.05?0:W.v,
    lat:geo?lat:undefined,lon:geo?S.origin[1]+c.x/(111320*Math.max(.05,Math.cos(lat*Math.PI/180))):undefined,x:c.x,z:c.z,
    status:STUDIO_GLIDE?'Going to the bookmark':S.cruise&&S.mode==='walk'?'Cruise':'',hour:S.hour,looking:document.pointerLockElement===canvas});
}
const mapCanvas=$('minimap'),mc=mapCanvas.getContext('2d');let mapBackground=null;
function buildMiniBackground(){let off=document.createElement('canvas');off.width=180;off.height=180;let ctx=off.getContext('2d'),im=ctx.createImageData(180,180);for(let py=0;py<180;py++)for(let px=0;px<180;px++){
  let x=(px/179-.5)*S.width,z=(py/179-.5)*S.depth,h=heightAt(x,z);let v=clamp((h-S.min)/Math.max(1,S.max-S.min),0,1);let n=normalAt(x,z);let brightness=(.5+.5*n[1])*(.89+.12*(n[0]-n[2]));let p=(py*180+px)*4;
  let r=(23+73*v)*brightness,g=(65+91*v)*brightness,b=(50+53*v)*brightness;
  if(S.source==='demo'&&Math.abs(z-riverZ(x))<4){r=48;g=122;b=124;}
  if(S.hydro){const k=gridIndex(x,z),H=S.hydro,wk=H.waterKind[k];if((wk===1&&S.hyd.mapped)||(wk===2&&S.hyd.model)){r=50;g=120;b=190;}
    else if(S.hyd.wet&&H.cand[k]){r=lerp(r,60,.55);g=lerp(g,150,.55);b=lerp(b,150,.55);}}
  im.data[p]=r;im.data[p+1]=g;im.data[p+2]=b;im.data[p+3]=255;}
ctx.putImageData(im,0,0);if(typeof waterMiniOverlay==='function')waterMiniOverlay(ctx,180);if(typeof paintMiniOverlay==='function')paintMiniOverlay(ctx,180);
  if(S.hydro){const H=S.hydro,X=p=>(p[0]/S.width+.5)*179,Y=p=>(p[1]/S.depth+.5)*179,stroke=(ls,col,w,dash)=>{ctx.strokeStyle=col;ctx.lineWidth=w;ctx.setLineDash(dash||[]);ctx.beginPath();for(const l of ls){ctx.moveTo(X(l[0]),Y(l[0]));for(let q=1;q<l.length;q++)ctx.lineTo(X(l[q]),Y(l[q]));}ctx.stroke();};
    if(S.hyd.model)stroke(H.lines,'#7fd6ee',1);if(S.hyd.mapped)stroke(H.mappedLines,'#1f4fb8',1.6);if(S.hyd.wet&&S.hyd.boundary)stroke(H.boundary,'#ffd84a',.8);ctx.setLineDash([]);}
  mapBackground=off;}
function drawMinimap(){mc.clearRect(0,0,180,180);if(mapBackground)mc.drawImage(mapBackground,0,0);
  mc.strokeStyle='#d5f5de35';mc.lineWidth=.5;for(let x=45;x<180;x+=45){mc.beginPath();mc.moveTo(x,0);mc.lineTo(x,180);mc.stroke();mc.beginPath();mc.moveTo(0,x);mc.lineTo(180,x);mc.stroke();}
  const veh=S.mode==='drive'&&typeof DRIVE!=='undefined'?DRIVE:null,x=90+((veh?veh.x:S.camera.x)/S.width)*180,z=90+((veh?veh.z:S.camera.z)/S.depth)*180;
  mc.save();mc.translate(x,z);mc.rotate(veh?veh.heading:S.camera.yaw);mc.fillStyle='#dfffa4';mc.strokeStyle='#10251b';mc.lineWidth=2;
  mc.beginPath();mc.moveTo(0,-10);mc.lineTo(7,8);mc.lineTo(0,4);mc.lineTo(-7,8);mc.closePath();mc.fill();mc.stroke();mc.restore();
  const T=S.tour;if(T.pts.length){const X=v=>90+v/S.width*180,Z=v=>90+v/S.depth*180;mc.strokeStyle='#ff5aa0';mc.lineWidth=1.5;mc.beginPath();
    (T.samples||T.pts).forEach((p,i)=>i?mc.lineTo(X(p.x),Z(p.z)):mc.moveTo(X(p.x),Z(p.z)));mc.stroke();
    T.pts.forEach((p,i)=>{mc.fillStyle='#ff5aa0';mc.beginPath();mc.arc(X(p.x),Z(p.z),5,0,TAU);mc.fill();mc.fillStyle='#fff';mc.font='bold 7px sans-serif';mc.textAlign='center';mc.fillText(String(i+1),X(p.x),Z(p.z)+2.5);});}
  mc.strokeStyle='#d0efd955';mc.strokeRect(.5,.5,179,179);}
// The plan view is clickable: it adds a path point while that is armed, and otherwise takes you there.
mapCanvas.addEventListener('click',e=>{const r=mapCanvas.getBoundingClientRect(),x=((e.clientX-r.left)/r.width-.5)*S.width,z=((e.clientY-r.top)/r.height-.5)*S.depth;
  if(typeof PAINT!=='undefined'&&PAINT.active)return; // the plan view is painted on while the biome brush is out (paint.js)
  if(S.tour.adding){tourAddPoint(x,z);return;}tourStop();
  if(S.mode==='orbit'){const h0=heightAt(S.orbit.x,S.orbit.z);S.orbit.x=clamp(x,-S.width*.48,S.width*.48);S.orbit.z=clamp(z,-S.depth*.48,S.depth*.48);S.orbit.y=NAVG.style==='grab'?S.orbit.y+heightAt(S.orbit.x,S.orbit.z)-h0:heightAt(S.orbit.x,S.orbit.z)+22;NAVG.tween=null;}
  else if(S.mode==='drive'&&typeof driveTo==='function')driveTo(x,z);
  else{const agl=S.camera.y-heightAt(S.camera.x,S.camera.z);S.camera.x=clamp(x,-S.width*.485,S.width*.485);S.camera.z=clamp(z,-S.depth*.485,S.depth*.485);S.camera.y=heightAt(S.camera.x,S.camera.z)+(S.mode==='walk'?2.05:agl);}
  lodAnchor=null;});
let toastTimeout=null;
function showToast(msg){let el=$('toast');el.textContent=msg;el.classList.add('visible');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>el.classList.remove('visible'),4000);}
// Explicit navigation commands can leave Studio. Internal camera changes
// (project restore, scripted tours and saved views) still use setMode.
let islandTravelRequest=0;
function navigateStudio(mode){
  const request=++islandTravelRequest;
  if(mode!=='fly'||!S.source.startsWith('proc:island:')){
    setMode(mode);
    return;
  }
  const source=S.source,terrain=S.demInput;
  const current=()=>request===islandTravelRequest&&S.source===source&&S.demInput===terrain;
  const view=S.mode==='orbit'?S.orbit:S.camera;
  const camera={x:view.x,z:view.z,yaw:S.camera.yaw,pitch:S.camera.pitch,
    agl:Math.max(18,S.camera.y-heightAt(view.x,view.z))};
  S.keys.clear();
  document.exitPointerLock?.();
  showToast('Opening whole-island flight…');
  if(!window.IslandUI?.openStudioTravel){
    showToast('Island Travel is unavailable. Reload OZONE and try again.');
    return;
  }
  IslandUI.openStudioTravel(source,S.width,camera,current).catch(error=>{
    if(current())showToast('Island Travel could not open: '+error.message);
  });
}
function setMode(mode){setTimeout(()=>{window.OzoneNightUI&&OzoneNightUI.sync();window.OzoneStick&&OzoneStick.sync();},0);const prev=S.mode;if(mode==='drive'&&typeof driveEnter!=='function')mode='walk';if(S.tour.playing&&mode!=='fly')tourStop();if(prev==='drive'&&mode!=='drive')driveExit();S.mode=mode;$('navigator').hidden=mode==='walk'||mode==='drive';$('cruiseBadge').hidden=!S.cruise||mode!=='walk';document.querySelectorAll('.mode-button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  $('spaceHelp').textContent=mode==='fly'?'BRAKE / STOP':mode==='orbit'?'ORBIT':mode==='drive'?'HANDBRAKE':'JUMP / UP';
  if(mode==='drive')driveEnter(prev);if(typeof driveHud==='function')driveHud();
  if(mode==='walk'){S.camera.y=heightAt(S.camera.x,S.camera.z)+2.05;S.camera.pitch=clamp(S.camera.pitch,-1,1);}
  if(mode==='fly'){S.camera.y=Math.max(S.camera.y,heightAt(S.camera.x,S.camera.z)+8);}
  if(mode==='orbit'){S.orbit.x=clamp(S.camera.x,-S.width*.45,S.width*.45);S.orbit.z=clamp(S.camera.z,-S.depth*.45,S.depth*.45);S.orbit.y=heightAt(S.orbit.x,S.orbit.z)+(NAVG.style==='grab'?0:18);S.camera.pitch=-.47;}
  navReset();if(navHint(mode==='orbit'&&NAVG.style==='grab'))return;
  showToast(({drive:'Driving · W S throttle and brake · A D steer · SPACE handbrake · V cab view',walk:'Walking mode · follow terrain',fly:'Flight mode · E climbs, Q descends · SPACE stops',orbit:NAVG.style==='grab'?'Orbit · drag to move, right-drag to look, wheel to zoom':'Orbit mode · drag to rotate, wheel to zoom'})[mode]);}
function setMouseLook(dx,dy){if(S.mode==='drive'&&typeof driveLook==='function'){driveLook(dx,dy);return;}let scale=S.mode==='orbit'?.004:.00225;S.camera.yaw-=dx*scale;
  S.camera.pitch=clamp(S.camera.pitch-dy*scale,S.mode==='orbit'?-1.4:-1.38,S.mode==='orbit'?-.04:1.38);}
function setRangeBackground(el){let a=Number(el.min),b=Number(el.max),v=Number(el.value);el.style.background=`linear-gradient(90deg,#bde99a ${(v-a)/(b-a)*100}%,#546b62 ${(v-a)/(b-a)*100}%)`;}
function bindRange(id,output,unit,cb){const el=$(id);setRangeBackground(el);el.addEventListener('input',()=>{let v=Number(el.value);setRangeBackground(el);$(output).textContent=typeof unit==='function'?unit(v):v+unit;cb(v);});}
let surfDebounce;
bindRange('speedSlider','speedValue',v=>v+' m/s',v=>S.speed=v);
let forestDebounce;
bindRange('densitySlider','densityValue','%',v=>{S.density=v;clearTimeout(forestDebounce);forestDebounce=setTimeout(buildForest,130);});
bindRange('mixSlider','mixValue','%',v=>{S.deciduous=v;clearTimeout(forestDebounce);forestDebounce=setTimeout(buildForest,130);});
bindRange('sunSlider','sunValue',v=>String(Math.floor(v)).padStart(2,'0')+':'+(v%1?'30':'00'),v=>{S.hour=v;if(SKY.mode==='atmosphere')skyLater();});
bindRange('fogSlider','fogValue',' m',v=>S.fog=v);
$('understoreyToggle').addEventListener('change',e=>{S.understorey=e.target.checked;buildForest();});
$('waterToggle').addEventListener('change',e=>{S.showWater=e.target.checked;if(S.source!=='demo')S.showWater=false;});
/* ===================================================================== MODEL LIBRARY AND IMPORTED MODELS
 * The library is the explorer's own generated natural items — stones, deadwood, ground plants, shrubs, trees — placed one
 * at a time by clicking the ground, or scattered. Imported models are glTF binary (.glb) files the user supplies, drawn
 * by a small renderer of their own with the scene's sun, shadows and haze. Placed items live in this session only. */
const LIBRARY=[
  ['Stones',[['Small rock','rock',.35],['Rock','rock',.8],['Boulder','rock',2],['Large boulder','rock',4]]],
  ['Deadwood',[['Stump','stump',.7],['Small log (3 m)','log',3],['Log (7 m)','log',7],['Large log (12 m)','log',12],['Standing dead tree','snag',14]]],
  ['Grasses and ground plants',[['Grass tuft','grass',.35],['Sedge','sedge',.4],['Rush','rush',.6],['Cattail','cattail',1.8],['Fern','fern',.7],['Tall fern','tallfern',1.1],['Bunchberry','forb',.2]]],
  ['Shrubs',[['Heath (low, twiggy)','heath',.6],['Low shrub','shrub',1.2],['Shrub','shrub',2.5],['Alder clump','alder',4],['Tall shrub','tallshrub',5]]],
  ['Trees',VEG_TREES.map(k=>[SPECIES[k].name,k,16])],
];
const IMPORTED=[]; // {id,name,prims:[{vao,count,tex,color}],height,radius}
const modelV=`#version 300 es
in vec3 aPos;in vec3 aNorm;in vec2 aUV;uniform mat4 uProjection;uniform mat4 uView;uniform mat4 uModel;
out vec3 vWorld;out vec3 vNorm;out vec2 vUV;
void main(){vec4 w=uModel*vec4(aPos,1.);vWorld=w.xyz;mat3 m=mat3(uModel);vNorm=m*(aNorm/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));vUV=aUV;gl_Position=uProjection*uView*w;}`;
const modelF=`#version 300 es
${commonFrag}
in vec2 vUV;uniform sampler2D uTex;uniform float uHasTex;uniform vec4 uColor;uniform vec4 uMat;
// uMat (vehicles, drive.js): x specular strength, y gloss exponent, z reflectivity (Fresnel-weighted sky and ground), w self-lit.
void main(){vec4 b=uColor;if(uHasTex>.5)b*=texture(uTex,vUV);if(b.a<.5)discard;
 vec3 n=normalize(vNorm),V=normalize(uCamera-vWorld),L=normalize(uSunDir);if(uMat.x+uMat.z>0.&&dot(n,V)<0.)n=-n;
 float sh=sunShadow(vWorld+n*.1,.0015),d=max(dot(n,L),0.)*mix(.12,1.,sh);
 float skyLight=atSky(vWorld,L)*uSunPower;
 vec3 c=b.rgb*ozLight(n,max(dot(n,L),0.),sh*atSky(vWorld,L),1.);
 if(uMat.x+uMat.z>0.){
  vec3 R=reflect(-V,n);
  float gloss=smoothstep(8.,125.,uMat.y),blur=mix(.32,.035,gloss);
  vec3 sky=mix(atHaze(R,uFogColor,uFogSun,L),vec3(.30,.47,.72)*mix(.08,1.,uSunPower),sqrt(max(R.y,0.)));
  if(gloss>.2&&R.y>.04&&uClouds.x>0.&&uCloudB.z<.5){
   float cloud=atCloud(vWorld.xz+R.xz/R.y*max(uClouds.y-vWorld.y,0.),3);
   sky=mix(sky,vec3(.94,.95,.97)*uSunPower,cloud*gloss*smoothstep(.04,.3,R.y));
  }
  vec3 ground=mix(uFogColor*.43,vec3(.16,.15,.11)*uSunPower,clamp(-R.y*3.,0.,1.));
  vec3 env=mix(ground,sky,smoothstep(-blur,blur,R.y));
  float edge=pow(1.-clamp(dot(n,V),0.,1.),5.);
  c=mix(c,env*mix(.75,1.,sh),mix(.31*uMat.z,min(.94,uMat.z+.38*gloss),edge));
  float spec=clamp(dot(R,L),0.,1.);
  c+=(1.+uSunTint)*(.7*pow(spec,uMat.y*1.65)+.14*pow(spec,uMat.y*.16))*uMat.x*skyLight*sh*smoothstep(0.,.14,d);}
 c=mix(c,b.rgb*1.25,uMat.w);frag=vec4(addFog(c),1.);}`;
const modelProgram=makeProgram(modelV,modelF);
// A minimal glTF 2.0 binary reader: triangle meshes, node transforms, base colour factor and texture. No Draco, meshopt or KTX2.
const MESHOPT_LIB='https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_decoder.module.js';
async function parseGLB(buf,name,opts){const dv=new DataView(buf);if(dv.getUint32(0,true)!==0x46546C67)throw new Error('not a .glb file (glTF binary)');
  let off=12,json=null,bin=null;while(off<buf.byteLength){const len=dv.getUint32(off,true),type=dv.getUint32(off+4,true);if(type===0x4E4F534A)json=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,off+8,len)));else if(type===0x004E4942)bin=buf.slice(off+8,off+8+len);off+=8+len;}
  if(!json||!bin)throw new Error('the file has no embedded geometry (external .bin files are not supported — export as a single .glb)');
  const need=json.extensionsRequired||[],bad=need.filter(e=>/draco|basisu/i.test(e));if(bad.length)throw new Error('uses '+bad.join(', ')+' compression, which this reader does not decode — re-export without it (meshopt compression is read)');
  // EXT_meshopt_compression (gltfpack -c / -cc): each compressed buffer view is decoded once, by meshoptimizer's own decoder
  // (MIT; loaded on demand from jsDelivr, like the other optional readers). Quantised attributes (KHR_mesh_quantization)
  // and the texture transform that goes with quantised UVs are read below.
  let views=null;if((json.bufferViews||[]).some(b=>b.extensions&&b.extensions.EXT_meshopt_compression)){let D;try{D=(await import(MESHOPT_LIB)).MeshoptDecoder;await D.ready;}catch(e){throw new Error('this file is meshopt-compressed and the decoder could not be loaded (it needs a connection)');}
    views=json.bufferViews.map(bv=>{const e=bv.extensions&&bv.extensions.EXT_meshopt_compression;if(!e)return null;const out=new Uint8Array(e.count*e.byteStride);D.decodeGltfBuffer(out,e.count,e.byteStride,new Uint8Array(bin,e.byteOffset||0,e.byteLength),e.mode,e.filter||'NONE');out.stride=e.byteStride;return out;});}
  const T={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array},NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
  const read=i=>{const a=json.accessors[i],bv=json.bufferViews[a.bufferView],C=T[a.componentType],nc=NC[a.type],dec=views&&views[a.bufferView],stride=(dec?dec.stride:bv.byteStride)||C.BYTES_PER_ELEMENT*nc,base=(dec?0:bv.byteOffset||0)+(a.byteOffset||0),out=new Float32Array(a.count*nc),d=dec?new DataView(dec.buffer):new DataView(bin);
    const get={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType],div=a.normalized?{5120:127,5121:255,5122:32767,5123:65535}[a.componentType]||1:1;
    for(let k=0;k<a.count;k++)for(let c=0;c<nc;c++)out[k*nc+c]=d[get](base+k*stride+c*C.BYTES_PER_ELEMENT,true)/div;return out;};
  const textures=await Promise.all((json.textures||[]).map(async t=>{if(opts&&opts.noTextures)return null;try{const im=json.images[t.source],bv=json.bufferViews[im.bufferView],bmp=await createImageBitmap(new Blob([new Uint8Array(bin,bv.byteOffset||0,bv.byteLength)],{type:im.mimeType}));
      const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bmp);gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);return tex;}catch(e){return null;}}));
  const mat4=(n)=>{if(n.matrix)return Float32Array.from(n.matrix);const t=n.translation||[0,0,0],q=n.rotation||[0,0,0,1],sc=n.scale||[1,1,1],[x,y,z,w]=q;
    return new Float32Array([(1-2*(y*y+z*z))*sc[0],2*(x*y+z*w)*sc[0],2*(x*z-y*w)*sc[0],0,2*(x*y-z*w)*sc[1],(1-2*(x*x+z*z))*sc[1],2*(y*z+x*w)*sc[1],0,2*(x*z+y*w)*sc[2],2*(y*z-x*w)*sc[2],(1-2*(x*x+y*y))*sc[2],0,t[0],t[1],t[2],1]);};
  const raw=[];let lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],rootNo=-1;
  const walk=(ni,parent)=>{const n=json.nodes[ni],M=mul4(parent,mat4(n));
    if(n.mesh!=null)for(const pr of json.meshes[n.mesh].primitives){if(pr.mode!=null&&pr.mode!==4)continue;const tt=json.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorTexture?.extensions?.KHR_texture_transform||{},uvS=tt.scale||[1,1],uvO=tt.offset||[0,0];const P=read(pr.attributes.POSITION),cnt=P.length/3,Nn=pr.attributes.NORMAL!=null?read(pr.attributes.NORMAL):null,UV=pr.attributes.TEXCOORD_0!=null?read(pr.attributes.TEXCOORD_0):null,CO=pr.attributes.COLOR_0!=null?read(pr.attributes.COLOR_0):null,coN=CO?NC[json.accessors[pr.attributes.COLOR_0].type]:0;
        const idx=pr.indices!=null?Uint32Array.from(read(pr.indices)):Uint32Array.from({length:cnt},(_,k)=>k),v=new Float32Array(cnt*8);
        for(let k=0;k<cnt;k++){const x=P[k*3],y=P[k*3+1],z=P[k*3+2],wx=M[0]*x+M[4]*y+M[8]*z+M[12],wy=M[1]*x+M[5]*y+M[9]*z+M[13],wz=M[2]*x+M[6]*y+M[10]*z+M[14];v[k*8]=wx;v[k*8+1]=wy;v[k*8+2]=wz;
          lo=[Math.min(lo[0],wx),Math.min(lo[1],wy),Math.min(lo[2],wz)];hi=[Math.max(hi[0],wx),Math.max(hi[1],wy),Math.max(hi[2],wz)];
          if(Nn){const a=Nn[k*3],b=Nn[k*3+1],c=Nn[k*3+2];v[k*8+3]=M[0]*a+M[4]*b+M[8]*c;v[k*8+4]=M[1]*a+M[5]*b+M[9]*c;v[k*8+5]=M[2]*a+M[6]*b+M[10]*c;}if(UV){v[k*8+6]=UV[k*2]*uvS[0]+uvO[0];v[k*8+7]=UV[k*2+1]*uvS[1]+uvO[1];}}
        if(!Nn)for(let t=0;t<idx.length;t+=3){const a=idx[t]*8,b=idx[t+1]*8,c=idx[t+2]*8,ux=v[b]-v[a],uy=v[b+1]-v[a+1],uz=v[b+2]-v[a+2],wx=v[c]-v[a],wy=v[c+1]-v[a+1],wz=v[c+2]-v[a+2],nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;for(const q of[a,b,c]){v[q+3]+=nx;v[q+4]+=ny;v[q+5]+=nz;}}
        const m=json.materials?.[pr.material]||{},pbr=m.pbrMetallicRoughness||{};raw.push({v,idx,root:rootNo,col:CO,colN:coN,node:n.name||'',material:m.name||'',image:pbr.baseColorTexture?json.textures[pbr.baseColorTexture.index].source:null,color:pbr.baseColorFactor||[1,1,1,1],tex:pbr.baseColorTexture?textures[pbr.baseColorTexture.index]:null,ntex:m.normalTexture?textures[m.normalTexture.index]:null});}
    for(const c of n.children||[])walk(c,M);};
  const I=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),scene=json.scenes?.[json.scene||0];for(const r of scene?scene.nodes:json.nodes.map((_,i)=>i).filter(i=>!json.nodes.some(n=>(n.children||[]).includes(i)))){rootNo++;walk(r,I);}
  if(!raw.length)throw new Error('no triangle meshes found in the file');
  if(opts&&opts.split)return{parts:raw, // the plant library (library.js) and the model vehicles (drive.js) take the geometry itself
    image:k=>{const im=json.images[k],bv=json.bufferViews[im.bufferView];return new Blob([new Uint8Array(bin,bv.byteOffset||0,bv.byteLength)],{type:im.mimeType});}};
  // Stand the model on the ground at its own centre.
  const cx=(lo[0]+hi[0])/2,cz=(lo[2]+hi[2])/2,prims=raw.map(r=>{for(let k=0;k<r.v.length;k+=8){r.v[k]-=cx;r.v[k+1]-=lo[1];r.v[k+2]-=cz;}
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,r.v,gl.STATIC_DRAW);
    for(const [n,c,o] of[['aPos',3,0],['aNorm',3,12],['aUV',2,24]]){const loc=gl.getAttribLocation(modelProgram,n);if(loc<0)continue;gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,c,gl.FLOAT,false,32,o);}
    const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,r.idx,gl.STATIC_DRAW);gl.bindVertexArray(null);return{vao,count:r.idx.length,tex:r.tex,color:r.color};});
  return{id:'glb:'+IMPORTED.length,name,prims,height:hi[1]-lo[1],radius:Math.max(hi[0]-lo[0],hi[2]-lo[2])/2,triangles:raw.reduce((t,r)=>t+r.idx.length/3,0)};}
function drawImported(proj,view){if(window.OzoneStructures&&OzoneStructures.draw)OzoneStructures.draw(proj,view); // structures (structures.js), at their level of detail
  const items=S.placed.filter(it=>!it.hidden&&(it.item.startsWith('glb:')||it.item.startsWith('wk:')));if(!items.length)return;const cam=S.camera,far=1100*1100; // imported models and the wacky library (wacky.js)
  commonUniforms(modelProgram,proj,view,0);const U=n=>gl.getUniformLocation(modelProgram,n);gl.disable(gl.CULL_FACE);
  gl.uniform1i(U('uTex'),0);gl.activeTexture(gl.TEXTURE0);
  for(const it of items){if((it.x-cam.x)**2+(it.z-cam.z)**2>far)continue;const m=it.item.charCodeAt(0)===119?WackyLibrary.model(it.item):IMPORTED.find(q=>q.id===it.item);if(!m)continue;const c=Math.cos(it.yaw)*it.scale,sn=Math.sin(it.yaw)*it.scale;
    gl.uniformMatrix4fv(U('uModel'),false,new Float32Array([c,0,-sn,0,0,it.scale,0,0,sn,0,c,0,it.x,heightAt(it.x,it.z),it.z,1]));
    for(const p of m.prims){gl.uniform4fv(U('uColor'),p.color);gl.uniform1f(U('uHasTex'),p.tex?1:0);if(p.tex)gl.bindTexture(gl.TEXTURE_2D,p.tex);gl.bindVertexArray(p.vao);gl.drawElements(gl.TRIANGLES,p.count,gl.UNSIGNED_INT,0);}}
  gl.enable(gl.CULL_FACE);}
// The view ray through a point of the screen (nx, ny in −1…1, y up), for a view matrix.
function rayDir(nx,ny,v=getCameraView()){const t=Math.tan(rad(35)),a=canvas.width/canvas.height,d=[-v[2]+v[0]*nx*t*a+v[1]*ny*t,-v[6]+v[4]*nx*t*a+v[5]*ny*t,-v[10]+v[8]*nx*t*a+v[9]*ny*t],n=Math.hypot(...d);return[d[0]/n,d[1]/n,d[2]/n];}
// Where a screen point's view ray meets the surface, as [x, y, z] (null if it leaves the square first). o.surface 'dsm'
// meets the canopy where a canopy height model stands, so a crown is taken hold of and not the ground under it; o.far is
// how far (m) the ray is followed.
function surfaceHit(nx,ny,o={}){const v=o.view||getCameraView(),d=rayDir(nx,ny,v),c=S.camera,top=o.surface==='dsm'?(x,z)=>heightAt(x,z)+canH(x,z):heightAt,far=o.far||3000;
  let prev=0;for(let s=.5;s<far;s*=1.04){const x=c.x+d[0]*s,y=c.y+d[1]*s,z=c.z+d[2]*s;if(Math.abs(x)>S.width/2||Math.abs(z)>S.depth/2){if(s>10&&y<S.min)return null;prev=s;continue;}
    if(y<=top(x,z)){let lo=prev,hi=s;for(let q=0;q<12;q++){const m=(lo+hi)/2;(c.y+d[1]*m<=top(c.x+d[0]*m,c.z+d[2]*m))?hi=m:lo=m;}const hx=c.x+d[0]*hi,hz=c.z+d[2]*hi;return[hx,top(hx,hz),hz];}prev=s;}
  return null;}
// Where a screen point's view ray meets the ground, as [x, z] (null if it leaves the square first).
function groundAt(nx,ny){const h=surfaceHit(nx,ny);return h&&[h[0],h[2]];}
function currentItem(){const v=$('modelItem').value,sz=Number($('modelSize').value);if(v.startsWith('glb:')||v.startsWith('wk:')||v.startsWith('st:'))return{item:v,scale:sz};const [g,i]=v.split('.').map(Number),e=LIBRARY[g][1][i];return{item:e[1],scale:e[2]*sz};}
let placeSeq=0;const placedId=()=>'p'+Date.now().toString(36)+(placeSeq++).toString(36)+Math.floor(Math.random()*1296).toString(36); // a placed item's stable id (sceneobjects.js: selection, the hierarchy, undo)
function placeItem(x,z,quiet,what){const it=what||currentItem(),o={...it,id:placedId(),x,z,yaw:Math.random()*TAU,variant:Math.floor(Math.random()*1000),c1:Math.random(),c2:Math.random()};S.placed.push(o);if(!quiet)afterPlacing();return o;}
let placeDebounce,placeSig='0|0',placeGrow=false;function afterPlacing(){window.dispatchEvent(new Event('ozone-placed-changed')); // structures.js keeps a planet's structures in step
  $('modelStats').textContent=S.placed.length?S.placed.length+' item'+(S.placed.length===1?'':'s')+' placed · saved with the project':'';
  // The placed items are laid out again only when something of them changed (a structure is drawn on its own and is no part
  // of the forest's groups). The site's own forest is NOT grown again: placed instances are a layer over it (applyPlaced).
  {let n=0,q=0;for(const it of S.placed)if(!it.item.startsWith('st:')){n++;q+=it.x*1.37+it.z+(it.yaw||0)*.31+(it.scale||0)*.73+(it.hidden?3.1:0);}const sig=n+'|'+q;if(sig!==placeSig){placeSig=sig;placeGrow=true;}}
  clearTimeout(placeDebounce);placeDebounce=setTimeout(()=>{if(placeGrow){placeGrow=false;applyPlaced();S.forestRev=(S.forestRev||0)+1;}SHADOW.dirty=true;},60);}
function fillModelList(){$('modelItem').innerHTML=LIBRARY.map(([g,items],gi)=>`<optgroup label="${g}">${items.map((e,i)=>`<option value="${gi}.${i}">${e[0]}</option>`).join('')}</optgroup>`).join('')
  +(window.WackyLibrary?WackyLibrary.groups().map(([g,items])=>`<optgroup label="${g}">${items.map(e=>`<option value="${e[1]}">${e[0]}</option>`).join('')}</optgroup>`).join(''):'')
  +(window.OzoneStructures&&OzoneStructures.groups?OzoneStructures.groups().map(([g,items])=>`<optgroup label="${g}">${items.map(e=>`<option value="${e[1]}">${e[0]}</option>`).join('')}</optgroup>`).join(''):'')
  +(IMPORTED.length?`<optgroup label="Imported models">${IMPORTED.map(m=>`<option value="${m.id}"></option>`).join('')}</optgroup>`:'');
  IMPORTED.forEach(m=>{$('modelItem').querySelector(`[value="${m.id}"]`).textContent=m.name+' ('+m.height.toFixed(1)+' m tall)';});}
fillModelList();
bindRange('modelSize','modelSizeValue',v=>v.toFixed(2)+'×',()=>{});
bindRange('rockSlider','rockValue','%',v=>{S.rocks=v;clearTimeout(forestDebounce);forestDebounce=setTimeout(buildForest,160);});
$('placeToggle').addEventListener('change',e=>{S.placing=e.target.checked;if(S.placing){document.exitPointerLock?.();showToast('Click the ground to place · turn off to look around by click');}});
$('scatterButton').addEventListener('click',()=>{const SC=window.OzoneScene&&OzoneScene.begin?OzoneScene:null;if(SC)SC.begin();const c=groundAt(0,0)||[S.camera.x,S.camera.z];const n=clamp(Math.round(Number($('scatterCount').value)||20),1,500),R=clamp(25*Math.sqrt(n/20),8,120);$('scatterCount').value=n;for(let k=0;k<n;k++){const a=Math.random()*TAU,r=Math.sqrt(Math.random())*R,x=clamp(c[0]+Math.cos(a)*r,-S.width*.48,S.width*.48),z=clamp(c[1]+Math.sin(a)*r,-S.depth*.48,S.depth*.48);placeItem(x,z,true);}afterPlacing();if(SC)SC.commit('Scatter');showToast(n+' scattered within '+Math.round(R)+' m of the view centre');});
// Undo and Clear go through the Scene Designer's history where it is there (sceneobjects.js), so they can be undone and redone.
$('undoPlace').addEventListener('click',()=>{if(window.OzoneScene&&OzoneScene.undo){OzoneScene.undo();return;}S.placed.pop();afterPlacing();});
$('clearPlaced').addEventListener('click',()=>{if(window.OzoneScene&&OzoneScene.clear){OzoneScene.clear();return;}S.placed.length=0;afterPlacing();});
$('glbButton').addEventListener('click',()=>$('glbFile').click());
$('glbFile').addEventListener('change',async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{const m=await parseGLB(await f.arrayBuffer(),f.name.replace(/\.glb$/i,''));IMPORTED.push(m);fillModelList();$('modelItem').value=m.id;
    showToast(`Imported ${m.name}: ${Math.round(m.triangles).toLocaleString()} triangles, ${m.height.toFixed(2)} m tall · place it with the size slider as a multiplier`);}catch(err){console.error(err);showToast('Model import failed: '+err.message);}});
/* ===================================================================== TABS, NAVIGATOR, WALK AND PATH CONTROLS */
function showTab(name){document.querySelectorAll('#tabStrip button').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));document.querySelectorAll('.control-section[data-tab]').forEach(sec=>{sec.hidden=sec.dataset.tab!==name;});
  document.querySelector('.panel-content').scrollTop=0;try{localStorage.setItem('hrdem.tab',name);}catch(e){}}
document.querySelectorAll('#tabStrip button').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));
showTab((()=>{try{return localStorage.getItem('hrdem.tab');}catch(e){return null;}})()||'terrain');
/* Navigator (fly and orbit): the outer ring is a compass that turns with the view — drag it to turn; the centre pad is a
 * joystick that moves you (or the orbit target); the round buttons rise and descend, move in and out, and tilt. */
function updateNavigator(view){if(S.mode==='walk')return;const hd=Math.atan2(-view[2],view[10]);const deg=(hd*180/Math.PI).toFixed(1);$('navDial').setAttribute('transform',`rotate(${-deg})`);
  // The letters ride the ring but stay upright.
  for(const t of $('navDial').querySelectorAll('text'))t.setAttribute('transform',`rotate(${deg} ${t.getAttribute('x')||0} ${(Number(t.getAttribute('y'))||0)-4})`);}
(()=>{const svg=$('navSvg'),knob=$('navKnob');let drag=null;
  const pt=e=>{const r=svg.getBoundingClientRect();return[((e.clientX-r.left)/r.width-.5)*200,((e.clientY-r.top)/r.height-.5)*200];};
  svg.addEventListener('pointerdown',e=>{const [x,y]=pt(e),d=Math.hypot(x,y);if(d>100)return;svg.setPointerCapture(e.pointerId);tourStop();drag={ring:d>48,a:Math.atan2(y,x)};if(!drag.ring)move(e);e.preventDefault();});
  const move=e=>{if(!drag)return;const [x,y]=pt(e);if(drag.ring){const a=Math.atan2(y,x);let d=a-drag.a;d=((d+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;drag.a=a;S.camera.yaw-=d;}
    else{const l=Math.hypot(x,y),m=Math.min(1,l/40),ux=l?x/l:0,uy=l?y/l:0;S.nav.jx=ux*m;S.nav.jy=uy*m;knob.setAttribute('cx',(ux*m*30).toFixed(1));knob.setAttribute('cy',(uy*m*30).toFixed(1));}};
  svg.addEventListener('pointermove',move);
  const end=()=>{drag=null;S.nav.jx=S.nav.jy=0;knob.setAttribute('cx',0);knob.setAttribute('cy',0);};svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);svg.addEventListener('lostpointercapture',end);
  document.querySelectorAll('[data-nav]').forEach(b=>{const on=e=>{e.preventDefault();tourStop();S.nav.hold=b.dataset.nav;},off=()=>{if(S.nav.hold===b.dataset.nav)S.nav.hold=null;};
    b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off);});
  $('navNorth').addEventListener('click',()=>navNorthGo());
  $('navHome').addEventListener('click',()=>{tourStop();setMode('orbit');S.orbit.x=0;S.orbit.z=0;S.orbit.y=heightAt(0,0)+10;S.orbit.dist=Math.max(S.width,S.depth)*.95;S.camera.pitch=-.75;S.camera.yaw=Math.PI;});})();
document.querySelectorAll('[data-pace]').forEach(b=>b.addEventListener('click',()=>{const el=$('speedSlider');el.value=b.dataset.pace;el.dispatchEvent(new Event('input'));document.querySelectorAll('[data-pace]').forEach(x=>x.classList.toggle('active',x===b));}));
{const v=$('avatarView');if(v){let k='far';try{k=localStorage.getItem('ozone.figureView')||'far';}catch(e){}S.avatarNear=k==='near';v.value=S.avatarNear?'near':'far';v.addEventListener('change',e=>{S.avatarNear=e.target.value==='near';try{localStorage.setItem('ozone.figureView',e.target.value);}catch(e2){}});}}
$('avatarToggle').addEventListener('change',e=>{S.avatar=e.target.checked;if(S.avatar&&S.mode!=='walk')setMode('walk');});
$('cruiseToggle').addEventListener('change',e=>{setCruise(e.target.checked);if(S.cruise&&S.mode!=='walk')setMode('walk');});
$('toblerToggle').addEventListener('change',e=>{S.tobler=e.target.checked;});
$('tourAdd').addEventListener('change',e=>{S.tour.adding=e.target.checked;if(S.tour.adding)showToast('Click the plan view (bottom right) to add path points');});
$('tourAddCam').addEventListener('click',()=>{const c=S.camera;tourAddPoint(c.x,c.z,Math.max(2,c.y-heightAt(c.x,c.z)));});
$('tourCircle').addEventListener('click',()=>{const g=groundAt(0,0)||[0,0],r=clamp(S.mode==='orbit'?S.orbit.dist*.6:60,25,Math.min(S.width,S.depth)*.45);S.tour.pts=[];
  for(let k=0;k<8;k++){const a=k/8*TAU;S.tour.pts.push({x:clamp(g[0]+Math.cos(a)*r,-S.width*.49,S.width*.49),z:clamp(g[1]+Math.sin(a)*r,-S.depth*.49,S.depth*.49),agl:S.tour.agl});}
  S.tour.loop=true;$('tourLoop').checked=true;S.tour.look='centre';$('tourLook').value='centre';tourBuild();showToast('Circular path made · press Play');});
bindRange('tourAgl','tourAglValue',' m',v=>{S.tour.agl=v;});
bindRange('tourSpeed','tourSpeedValue',' m/s',v=>{S.tour.speed=v;tourList();});
$('tourLook').addEventListener('change',e=>{S.tour.look=e.target.value;});
$('tourLoop').addEventListener('change',e=>{S.tour.loop=e.target.checked;tourBuild();});
$('tourPlay').addEventListener('click',tourPlay);$('tourStop').addEventListener('click',()=>tourStop());
$('tourClear').addEventListener('click',()=>{tourStop();S.tour.pts=[];tourBuild();});
$('tourList').addEventListener('change',e=>{const i=e.target.dataset.tourAgl;if(i!=null){S.tour.pts[i].agl=clamp(Number(e.target.value)||2,1.5,600);tourBuild();}});
$('tourList').addEventListener('click',e=>{const i=e.target.dataset.tourDel;if(i!=null){S.tour.pts.splice(Number(i),1);tourBuild();}});
// Hydrology & canopy controls
const CHANNEL_HA=[.1,.25,.5,1,2,3,5,7.5,10];
function updateHydroPanel(){const on=S.source!=='demo'&&!!S.hydro;$('hydroSection').classList.toggle('disabled',!on);
  $('hydroNote').textContent=on?'Wet areas are the Wetland Evidence Index (terrain only: depth to water, height above drainage, wetness index, depressions, landform position). An index of evidence, not a delineation: soils and vegetation are not observed.':'Load real HRDEM terrain to model drainage and wet areas.';
  const R=WEI_RAMPS[S.hyd.ramp].hex,sw=c=>`<i style="background:${c}"></i>`;
  $('hydroLegend').innerHTML=S.hyd.style==='classified'?
    (S.hyd.continuous?`<div><span class="hl-ramp" style="background:linear-gradient(90deg,${R.join(',')})"></span></div><div class="hl-ends"><span>0.25 low</span><span>index</span><span>1.0 very likely</span></div>`
      :`<div>${sw(R[3])}Very likely · index ≥ 0.85</div><div>${sw(R[2])}Likely · 0.65–0.85</div><div>${sw(R[1])}Possible · 0.45–0.65</div><div>${sw(R[0])}Low · 0.25–0.45</div>`)+
    `<div class="hl-lines"><i style="background:#0a216b"></i>Mapped watercourse</div><div><i style="background:#174da8"></i>Mapped waterbody <i style="background:#73b8db;margin-left:8px"></i>Detected open water</div>
     <div class="hl-lines"><i style="background:#8ce6ed"></i>1 <i style="background:#40c2db"></i>2 <i style="background:#1a94c2"></i>3 <i style="background:#0a6b9e"></i>4+ modelled channel order</div><div class="hl-lines"><i class="hl-line" style="color:#ff408c"></i>Potential wetland boundary</div>`
    :`<div><i style="background:#4a4a20"></i>Wet ground (index ≥ threshold)</div><div><i style="background:#2f6f7a"></i>Water: mapped (deeper tone) and modelled</div><div class="hl-lines"><i class="hl-line" style="color:#ffdb40"></i>Potential wetland boundary</div>`;
  $('weiStyleBox').style.display=S.hyd.style==='classified'?'':'none';
  if(on){const st=S.hydro.stats;$('hydroStats').textContent=`Potential wetland ${st.wetlandHa.toFixed(2)} ha (${st.wetlandPct.toFixed(1)}%) in ${st.wetlandPatches} patch${st.wetlandPatches===1?'':'es'} at index ≥ ${st.threshold.toFixed(2)} · `
    +(st.mapped?`${(st.mappedWatercourseM/1000).toFixed(2)} km mapped watercourse · `:'')+`${(st.modelledChannelM/1000).toFixed(2)} km modelled channel beyond mapped water · ${st.openWaterPct.toFixed(1)}% open water`+(st.haloM?` · modelled with a ${Math.round(st.haloM)} m halo`:' · no halo: drainage from outside the area is not counted')+(st.globeRivers?` · ${st.globeRivers} of the planet's rivers kept by id, ${st.inflowRivers} bringing in what they drain beyond the halo`:'');}else $('hydroStats').textContent='';
  $('mappedToggle').disabled=!S.mapped;$('mappedToggle').parentElement.style.opacity=S.mapped||!on?'':'.42';}
/* The Vegetation tab's source: procedural forest, forest on the DSM canopy heights, plant communities (veg engine, vegapp.js)
 * or the LiDAR point cloud. Each shows only its own controls. */
const VEG_SOURCE_NOTE={procedural:'Trees placed by slope, elevation and wetness, with species and growth form inferred from the site. Load HRDEM with its surface model to stand them on the measured canopy.',
  chm:'Trees stand where the DSM − DTM canopy height model shows canopy, at its measured height; species are inferred from crown shape, wetness and openness, not from an inventory.',
  communities:'Canopy, understorey and fern layers by community and site suitability, streamed around you. Composition, density and suitability are below.',
  cloud:'The classified LiDAR returns themselves, in place of generated vegetation.'};
function vegSource(){const com=!!(window.VegApp&&VegApp.communitiesOn());return S.canopy==='cloud'&&S.cloud?'cloud':com?'communities':S.canopy==='chm'&&S.chm?'chm':'procedural';}
function updateCanopyPanel(){const sel=$('canopySelect'),eff=vegSource();
  sel.querySelector('[value=cloud]').disabled=!S.cloud;sel.querySelector('[value=chm]').disabled=!S.chm;sel.value=eff;
  $('cloudBox').style.display=eff==='cloud'?'':'none';
  document.querySelectorAll('#vegSection .forest-only').forEach(e=>e.hidden=eff!=='procedural'&&eff!=='chm');
  $('vegSourceNote').textContent=VEG_SOURCE_NOTE[eff];if(window.VegApp)VegApp.syncSource(eff);
}
let hydroDebounce;const later=fn=>{clearTimeout(hydroDebounce);hydroDebounce=setTimeout(()=>{if(S.source!=='demo')fn();else updateHydroPanel();},200);};
bindRange('channelSlider','channelValue',v=>CHANNEL_HA[v]+' ha',v=>{S.hyd.channelHa=CHANNEL_HA[v];later(refreshHydro);});
bindRange('weiSlider','weiValue',v=>v.toFixed(2),v=>{S.hyd.thr=v;later(refreshThreshold);});
$('mappedToggle').addEventListener('change',e=>{S.hyd.mapped=e.target.checked;buildMiniBackground();});
$('channelToggle').addEventListener('change',e=>{S.hyd.model=e.target.checked;buildMiniBackground();});
$('wetToggle').addEventListener('change',e=>{S.hyd.wet=e.target.checked;createTerrainMesh();buildMiniBackground();});
$('boundaryToggle').addEventListener('change',e=>{S.hyd.boundary=e.target.checked;buildMiniBackground();});
// Watercourse channels: cutting them again (geometry) or only moving the water (level), then the forest around them.
let chanDebounce;const rechannel=(full)=>{clearTimeout(chanDebounce);chanDebounce=setTimeout(()=>{if(full||!CHAN.net){buildChannels();createTerrainMesh();buildHydroMeshes();}else restageChannels();buildChannelMeshes();buildForest();buildMiniBackground();updateCameraToGround();SHADOW.dirty=true;},200);};
function restageChannels(){if(!CHAN.net)return;CHAN.net.o.stage=chanStage();for(const r of CHAN.net.reaches)HRDEMChannel.setWater(r,CHAN.net.o);CHAN.summary=HRDEMChannel.summary(CHAN.net);CHAN.field=riparianField(CHAN.net);}
window.onVegSeason=()=>{if(S.chan.stage==null)rechannel(false);};
$('chanToggle').addEventListener('change',e=>{S.chan.on=e.target.checked;rechannel(true);});
bindRange('chanIncision','chanIncisionValue',v=>v.toFixed(2)+'×',v=>{S.chan.incision=v;rechannel(true);});
bindRange('chanStage','chanStageValue',v=>Math.round(v*100)+'%',v=>{S.chan.stage=v;rechannel(false);});
bindRange('chanUndercut','chanUndercutValue',v=>v.toFixed(2)+'×',v=>{S.chan.undercut=v;rechannel(true);});
bindRange('chanMeander','chanMeanderValue',v=>v.toFixed(2)+'×',v=>{S.chan.meander=v;rechannel(true);});
bindRange('chanSubstrate','chanSubstrateValue',v=>v<-.05?'finer':v>.05?'coarser':'as the reach',v=>{S.chan.substrate=v;rechannel(true);});
$('chanStageAuto').addEventListener('click',()=>{S.chan.stage=null;const e=$('chanStage');e.value=chanStage();setRangeBackground(e);$('chanStageValue').textContent='season';rechannel(false);});
$('chanMinHa').addEventListener('change',e=>{S.chan.minHa=+e.target.value;rechannel(true);});
for(const k of['bed','banks','water'])$('chan_'+k).addEventListener('change',e=>{S.chan[k]=e.target.checked;});
$('contourToggle').addEventListener('change',e=>{S.contours.show=e.target.checked;});
$('contourIndexSelect').addEventListener('change',e=>{S.contours.index=Number(e.target.value);});
$('contourColor').addEventListener('input',e=>{S.contours.color=hexRgb(e.target.value);});
bindRange('contourWidthSlider','contourWidthValue',v=>v.toFixed(1)+' px',v=>{S.contours.width=v/2;});
bindRange('contourIdxSlider','contourIdxValue',v=>v.toFixed(1)+'×',v=>{S.contours.idxScale=v;});
bindRange('contourAlphaSlider','contourAlphaValue','%',v=>{S.contours.alpha=v/100;});
$('weiRampSelect').innerHTML=Object.entries(WEI_RAMPS).map(([k,r])=>`<option value="${k}">${r.label}</option>`).join('');
$('weiRampSelect').addEventListener('change',e=>{S.hyd.ramp=e.target.value;updateHydroPanel();});
$('weiContToggle').addEventListener('change',e=>{S.hyd.continuous=e.target.checked;updateHydroPanel();});
bindRange('weiAlphaSlider','weiAlphaValue','%',v=>{S.hyd.alpha=v/100;});
bindRange('groundSlider','groundValue','%',v=>{S.groundDensity=v;clearTimeout(forestDebounce);forestDebounce=setTimeout(buildForest,160);});
bindRange('veSlider','veValue',v=>v.toFixed(1)+'×',v=>{S.ve=v;clearTimeout(surfDebounce);surfDebounce=setTimeout(resurface,180);});
$('bareToggle').addEventListener('change',e=>{S.bare=e.target.checked;SHADOW.dirty=true;});
if($('lodToggle')){$('lodToggle').checked=TLOD.on;$('lodToggle').addEventListener('change',e=>{TLOD.on=e.target.checked;try{localStorage.setItem('ozone.terrainlod',TLOD.on?'1':'0');}catch(_){}});}
$('shadowToggle').addEventListener('change',e=>{S.shadows=e.target.checked;SHADOW.dirty=true;if($('cascadeToggle'))$('cascadeToggle').disabled=!S.shadows;});
if($('cascadeToggle')){try{S.cascades=localStorage.getItem('ozone.cascades')!=='0';}catch(e){S.cascades=true;}$('cascadeToggle').checked=S.cascades;$('cascadeToggle').addEventListener('change',e=>{S.cascades=e.target.checked;SHADOW.dirty=true;try{localStorage.setItem('ozone.cascades',S.cascades?'1':'0');}catch(_){}});}
$('cloudButton').addEventListener('click',loadPointCloud);
$('cloudProject').addEventListener('change',loadPointCloud);
$('cloudColor').addEventListener('change',e=>{CLOUD.mode=Number(e.target.value);});
bindRange('cloudSizeSlider','cloudSizeValue',v=>v.toFixed(2)+' m',v=>{CLOUD.size=v;});
for(const [id,i] of[['cloudVeg',0],['cloudGround',1],['cloudBld',2]])$(id).addEventListener('change',e=>{CLOUD.show[i]=e.target.checked?1:0;});
$('coverToggle').addEventListener('change',e=>{S.coverGround=e.target.checked;});
$('photoGroundToggle').addEventListener('change',e=>{S.photoGround=e.target.checked;});
bindRange('texScaleSlider','texScaleValue',v=>v.toFixed(1)+' m',v=>{S.texScale=v;});
bindRange('texContrastSlider','texContrastValue',v=>Math.round(v*100)+'%',v=>{S.texContrast=v;});
bindRange('hollowSlider','hollowValue',v=>Math.round(v*100)+'%',v=>{S.hollowShade=v;clearTimeout(surfDebounce);surfDebounce=setTimeout(createTerrainMesh,150);});
$('groundTexFile').addEventListener('change',e=>{const f=e.target.files[0],l=+e.target.dataset.layer;if(!f)return;const r=new FileReader();r.onload=()=>setGroundLayer(l,r.result,true).then(()=>showToast(GROUND_LAYERS[l].label+' texture replaced')).catch(()=>showToast('That image could not be read'));r.readAsDataURL(f);e.target.value='';});
$('deadwoodToggle').addEventListener('change',e=>{S.deadwood=e.target.checked;buildForest();});
bindRange('greenSlider','greenValue',v=>Math.round(v)+'%',v=>{S.green=v/100;});
bindRange('reliefSlider','reliefValue',v=>v.toFixed(1)+'×',v=>{S.relief=v;clearTimeout(surfDebounce);surfDebounce=setTimeout(()=>{if(S.detail)createTerrainMesh();},150);});
bindRange('smoothSlider','smoothValue',v=>v?v.toFixed(2)+' m':'None',v=>{S.smoothM=v;clearTimeout(surfDebounce);surfDebounce=setTimeout(()=>{if(S.detail)resurface();},180);});
$('hazeToggle').addEventListener('change',e=>{S.haze=e.target.checked;$('fogSlider').disabled=!S.haze;});
$('contourSelect').addEventListener('change',e=>{S.contours.interval=Number(e.target.value);});
document.querySelectorAll('[data-hstyle]').forEach(b=>b.addEventListener('click',()=>{S.hyd.style=b.dataset.hstyle;document.querySelectorAll('[data-hstyle]').forEach(x=>x.classList.toggle('active',x===b));updateHydroPanel();if(S.hydro)buildHydroMeshes();}));
$('canopySelect').addEventListener('change',e=>{const v=e.target.value;if(window.VegApp)VegApp.setCommunities(v==='communities');if(v!=='communities')S.canopy=v;else if(S.canopy==='cloud')S.canopy=S.chm?'chm':'procedural';
  updateCanopyPanel();buildForest();showToast(v==='cloud'?'LiDAR returns shown in place of generated vegetation':v==='chm'?'Canopy cover and heights from the DSM':v==='communities'?'Plant communities: canopy, understorey and ferns by community and site':'Procedural forest');SHADOW.dirty=true;});
$('telemetryToggle').addEventListener('change',e=>{$('telemetry').style.display=e.target.checked?'':'none';});
$('regenButton').addEventListener('click',()=>{S.seed+=61;if(window.VegApp&&VegApp.communitiesOn())VegApp.reseed();buildForest();showToast('Vegetation regenerated · seed '+S.seed);});
$('resetDemo').addEventListener('click',()=>{S.seed=437;buildDemo();});
$('importButton').addEventListener('click',()=>$('demFile').click());
$('captureButton').addEventListener('click',()=>{draw(performance.now()*.001);let a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='terrain-explorer-'+new Date().toISOString().slice(0,10)+'.png';a.click();showToast('Screenshot saved');});
$('fullscreenButton').addEventListener('click',()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.();});
$('helpButton').addEventListener('click',()=>{if(document.pointerLockElement)document.exitPointerLock?.();$('helpModal').hidden=false;});
$('closeHelp').addEventListener('click',()=>$('helpModal').hidden=true);
$('startExploring').addEventListener('click',()=>{$('helpModal').hidden=true;canvas.requestPointerLock?.();});
$('collapsePanel').addEventListener('click',()=>{$('sidePanel').classList.add('collapsed');$('sidePanel').classList.remove('mobile-open');$('expandPanel').classList.add('visible');});
$('expandPanel').addEventListener('click',()=>{$('sidePanel').classList.remove('collapsed');$('sidePanel').classList.add('mobile-open');$('expandPanel').classList.remove('visible');});
document.querySelectorAll('.mode-button').forEach(b=>b.addEventListener('click',()=>navigateStudio(b.dataset.mode)));
// A click (or a tap) on the scene. A press that became a drag (orbiting, panning) is not a click.
function canvasTap(e){const used=canvasTapTool(e);if(used)NAVG.tapUsed=performance.now();return used;}
function canvasTapTool(e){if(!$('helpModal').hidden)return true;
  if(typeof earthClick==='function'&&earthClick(e))return true;
  if(typeof geologyClick==='function'&&geologyClick(e))return true; // the Geological Studio's tools (geology.js)
  if(typeof paintClick==='function'&&paintClick(e))return true;
  if(window.VegApp&&VegApp.onCanvasClick(e))return true;
  if(typeof identifyClick==='function'&&identifyClick(e))return true;
  if(typeof pinClick==='function'&&pinClick(e))return true;
  if(typeof sceneClick==='function'&&sceneClick(e))return true; // the Scene Designer's Select and Erase tools, and an asset armed from the library (sceneobjects.js)
  if(S.placing){const locked=document.pointerLockElement===canvas,r=canvas.getBoundingClientRect(),g=groundAt(locked?0:(e.clientX-r.left)/r.width*2-1,locked?0:1-(e.clientY-r.top)/r.height*2);if(g){if(window.OzoneScene&&OzoneScene.placeAt)OzoneScene.placeAt(g[0],g[1]);else placeItem(g[0],g[1]);}else showToast('That point is off the terrain');return true;}
  if(!matchMedia('(pointer:coarse)').matches&&S.mode!=='orbit')canvas.requestPointerLock?.();else $('centerPrompt').classList.add('hidden');return false;}
canvas.addEventListener('click',e=>{if(S.downAt&&Math.hypot(e.clientX-S.downAt[0],e.clientY-S.downAt[1])>6)return;canvasTap(e);});
document.addEventListener('pointerlockchange',()=>{$('centerPrompt').classList.toggle('hidden',document.pointerLockElement===canvas||S.clicked);});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas)setMouseLook(e.movementX,e.movementY);else navMouse(e);});
/* ORBIT NAVIGATION, in one of two styles (Move tab).
 * GRAB (see below): every gesture takes hold of the point under the cursor.
 * CLASSIC. Mouse: drag turns, Shift-drag or middle-drag pans, the wheel zooms. Touch: one finger turns; two fingers
 * pinch to zoom, drag to pan and twist to turn. Panning moves the point orbited with the fingers, so the ground follows them. */
function orbitMpp(){return S.orbit.dist*2*Math.tan(rad(35))/Math.max(1,canvas.clientHeight);}
function orbitPan(dx,dy){const c=S.camera,m=orbitMpp(),side=-dx*m,front=dy*m/Math.max(.35,Math.sin(-c.pitch));
  S.orbit.x=clamp(S.orbit.x+(-Math.sin(c.yaw)*front+Math.cos(c.yaw)*side),-S.width*.48,S.width*.48);S.orbit.z=clamp(S.orbit.z+(-Math.cos(c.yaw)*front-Math.sin(c.yaw)*side),-S.depth*.48,S.depth*.48);S.orbit.y=heightAt(S.orbit.x,S.orbit.z)+22;}
function orbitZoom(f){S.orbit.dist=clamp(S.orbit.dist*f,12,Math.max(S.width,S.depth)*2.2);}
/* GRAB NAVIGATION (nav.js has the arithmetic and the constants). Each press picks the point of the surface under the cursor:
 * a drag moves the camera so that point stays under the cursor; a right-drag (or a drag with Shift, Ctrl, ⌘ or Space held)
 * turns the view about it; the wheel closes on whatever is under the cursor, and glides; a double-click flies there. On a
 * touch screen one finger takes hold of the ground, two fingers turn about the point between them, pinch towards it and
 * twist. While a brush or a drawing tool has the left button, the middle button moves and the right one turns.
 * S.orbit stays the state — the target T (x, y, z), the distance and the camera's yaw and pitch, C = T − F · dist — so saved
 * views, the navigator and every caller that sets S.orbit work as before. T need not lie on the ground: after a gesture it
 * is put where the middle of the view meets the surface, so the navigator and the keys turn about what is looked at. */
const grabNav=()=>S.mode==='orbit'&&NAVG.style==='grab';
const navLocked=()=>typeof viewLocked==='function'&&viewLocked();
const navToolHasLeft=()=>typeof PAINT!=='undefined'&&PAINT.active||typeof earthBrushing==='function'&&earthBrushing()||typeof viewDrawing==='function'&&viewDrawing()||typeof sceneHolding==='function'&&sceneHolding(); // sceneobjects.js: a finger moving, turning or resizing objects
const navMod=e=>!!(e&&(e.shiftKey||e.ctrlKey||e.metaKey))||S.keys.has(' ');
const navNdc=(cx,cy)=>{const r=canvas.getBoundingClientRect();return[(cx-r.left)/r.width*2-1,1-(cy-r.top)/r.height*2];};
const navFar=()=>Math.max(3000,Math.max(S.width,S.depth)*3),navMaxOut=()=>Math.max(S.width,S.depth)*2.2;
function navCam(){const v=getCameraView(),c=S.camera;return{C:[c.x,c.y,c.z],R:[v[0],v[4],v[8]],U:[v[1],v[5],v[9]],F:[-v[2],-v[6],-v[10]],view:v};}
// The point under a place on the screen: the surface (the canopy, where one is drawn over a canopy height model); failing
// that the level plane through the target; failing that a point along the ray at the working distance.
function navPick(cx,cy){const [nx,ny]=navNdc(cx,cy),k=navCam(),hit=surfaceHit(nx,ny,{view:k.view,far:navFar(),surface:S.chm&&!S.bare&&!S.hillshade?'dsm':'dtm'});
  if(hit)return{P:hit,kind:'surface'};const d=rayDir(nx,ny,k.view),t=Math.abs(d[1])>1e-3?(S.orbit.y-k.C[1])/d[1]:-1,r=t>0&&t<Math.max(50,S.orbit.dist)*OzoneNav.K.PAN_REACH?t:0;
  return{P:[k.C[0]+d[0]*(r||S.orbit.dist),k.C[1]+d[1]*(r||S.orbit.dist),k.C[2]+d[2]*(r||S.orbit.dist)],kind:r?'plane':'ray'};}
// Put the camera at C, looking along F, working at a distance: the target is that far ahead. The CAMERA is kept within
// reach of the square (the target may be anywhere: a far hill held near the horizon puts it well outside).
function navSetCam(C,F,dist){const o=S.orbit,bx=S.width*.6+navMaxOut(),bz=S.depth*.6+navMaxOut();o.dist=Math.max(OzoneNav.K.MIN_DIST,dist);o.x=clamp(C[0],-bx,bx)+F[0]*o.dist;o.y=C[1]+F[1]*o.dist;o.z=clamp(C[2],-bz,bz)+F[2]*o.dist;lodAnchor=null;}
// The target goes to where the middle of the view meets the surface; the camera does not move.
function navReseat(){if(!grabNav())return;const k=navCam(),hit=surfaceHit(0,0,{view:k.view,far:navFar()});if(hit){const o=S.orbit;o.x=hit[0];o.y=hit[1];o.z=hit[2];o.dist=Math.max(OzoneNav.K.MIN_DIST,Math.hypot(hit[0]-k.C[0],hit[1]-k.C[1],hit[2]-k.C[2]));}}
function navBegin(kind,cx,cy,button=0,tool=false){if(!grabNav()||navLocked())return false;tourStop();NAVG.tween=null;NAVG.zoom.wheel=0;NAVG.zoom.delta=[0,0,0];
  const k=navCam();NAVG.g={kind,button,tool,P:navPick(cx,cy).P,cam0:k,x:cx,y:cy};navMark();return true;}
function navMove(cx,cy,e){const g=NAVG.g;if(!g)return;if(!grabNav()||navLocked()){navEnd();return;}
  if(e&&!g.tool&&g.button===0&&!g.touch){const want=navMod(e)?'turn':'pan';if(want!==g.kind){navBegin(want,cx,cy);return;}} // a modifier pressed or let go in mid-drag changes what the drag does
  if(g.kind==='pan'){const [nx,ny]=navNdc(cx,cy),C=OzoneNav.grabPan(g.P,OzoneNav.ray(g.cam0,nx,ny,Math.tan(rad(35)),canvas.width/canvas.height),g.cam0.C[1],Math.max(50,Math.hypot(g.P[0]-g.cam0.C[0],g.P[1]-g.cam0.C[1],g.P[2]-g.cam0.C[2]))*OzoneNav.K.PAN_REACH);
    if(C)navSetCam(C,g.cam0.F,Math.hypot(C[0]-g.P[0],C[1]-g.P[1],C[2]-g.P[2]));}
  else navTurn(cx-g.x,cy-g.y,0);
  g.x=cx;g.y=cy;navMark();}
function navTurn(dx,dy,twist){const g=NAVG.g,c=S.camera,k=navCam(),r=canvas.getBoundingClientRect(),o=OzoneNav.turn(k.C,g.P,c.yaw,c.pitch,dx,dy,r.width,r.height,twist);
  c.yaw=o.yaw;c.pitch=o.pitch;navSetCam(o.C,OzoneNav.frame(o.yaw,o.pitch).F,Math.hypot(o.C[0]-g.P[0],o.C[1]-g.P[1],o.C[2]-g.P[2]));}
function navEnd(){if(!NAVG.g)return;NAVG.g=null;navMark();navReseat();}
function navReset(){NAVG.g=null;NAVG.tween=null;NAVG.zoom.wheel=0;NAVG.zoom.delta=[0,0,0];navMark();}
// The mark on the point in hand: a small ring that keeps its size on the screen.
function navMark(){const g=NAVG.g;let m=NAVG.marker;if(!g){if(m)m.style.display='none';return;}
  if(!m||m.ownerDocument!==canvas.ownerDocument||!m.isConnected){m?.remove();m=NAVG.marker=canvas.ownerDocument.createElement('div');m.setAttribute('aria-hidden','true');m.style.cssText='position:fixed;width:10px;height:10px;margin:-6px 0 0 -6px;border:1.5px solid #fff;border-radius:50%;background:#c9ee9d88;box-shadow:0 0 0 1px #0009;pointer-events:none;display:none';canvas.after(m);}
  const k=navCam(),p=OzoneNav.project(k.C,k,g.P,Math.tan(rad(35)),canvas.width/canvas.height),r=canvas.getBoundingClientRect();
  if(!p||Math.abs(p[0])>1||Math.abs(p[1])>1){m.style.display='none';return;}m.style.left=(r.left+(p[0]+1)/2*r.width).toFixed(1)+'px';m.style.top=(r.top+(1-p[1])/2*r.height).toFixed(1)+'px';m.style.display='block';}
// A flight of the view: the target, the distance, the yaw and the pitch each ease to where they are going.
function navTween(to,ms){const o=S.orbit,c=S.camera,a={x:o.x,y:o.y,z:o.z,dist:o.dist,yaw:c.yaw,pitch:c.pitch};NAVG.g=null;NAVG.zoom.wheel=0;NAVG.zoom.delta=[0,0,0];NAVG.tween={a,b:{...a,...to},t0:performance.now(),ms,at:null};}
function navFlyTo(P){const k=navCam();navTween({x:P[0],y:P[1],z:P[2],dist:OzoneNav.flyDist(Math.hypot(P[0]-k.C[0],P[1]-k.C[1],P[2]-k.C[2]))},OzoneNav.K.FLYTO_MS);}
function navNorthGo(){tourStop();if(grabNav())navTween({yaw:0},OzoneNav.K.PRESET_MS);else S.camera.yaw=0;}
function navPreset(i){const p=OzoneNav.PRESETS[i];if(!p||!grabNav()||navLocked())return;navReseat();navTween({yaw:p.yaw,pitch:p.pitch},OzoneNav.K.PRESET_MS);showToast(p.name+' view');}
function navKeyPan(front,side,dt,shift){const moving=!!(front||side);if(!moving){if(NAVG.keyMove){NAVG.keyMove=false;navReseat();}return;}
  const c=S.camera,k=navCam(),sp=OzoneNav.keySpeed(S.orbit.dist,shift)*dt;NAVG.tween=null;NAVG.keyMove=true;
  navSetCam([k.C[0]+(-Math.sin(c.yaw)*front+Math.cos(c.yaw)*side)*sp,k.C[1],k.C[2]+(-Math.cos(c.yaw)*front-Math.sin(c.yaw)*side)*sp],k.F,S.orbit.dist);}
// Each frame: a flight in progress, the zoom and its glide, and the cursor.
function navFrame(dt){const grab=grabNav(),cur=NAVG.g?(NAVG.g.kind==='pan'?'grabbing':'move'):grab&&!navToolHasLeft()&&!S.placing?'grab':'';if(cur!==NAVG.cursor){NAVG.cursor=cur;canvas.style.cursor=cur;}
  if(!grab)return;const T=NAVG.tween,z=NAVG.zoom,o=S.orbit,c=S.camera;
  if(T){if(T.at&&(Math.abs(o.x-T.at[0])+Math.abs(o.z-T.at[1])+Math.abs(o.dist-T.at[2])+Math.abs(c.yaw-T.at[3])>1e-6)){NAVG.tween=null;} // something else moved the view: the flight is off
    else{const u=Math.min(1,(performance.now()-T.t0)/T.ms),e=OzoneNav.ease(u);o.x=lerp(T.a.x,T.b.x,e);o.y=lerp(T.a.y,T.b.y,e);o.z=lerp(T.a.z,T.b.z,e);o.dist=lerp(T.a.dist,T.b.dist,e);c.yaw=OzoneNav.lerpAngle(T.a.yaw,T.b.yaw,e);c.pitch=lerp(T.a.pitch,T.b.pitch,e);T.at=[o.x,o.z,o.dist,c.yaw];lodAnchor=null;if(u>=1)NAVG.tween=null;}
    z.wheel=0;return;}
  if(NAVG.g&&NAVG.g.kind==='pan'||navLocked()){z.wheel=0;z.delta=[0,0,0];return;}
  if(!z.wheel&&!z.delta[0]&&!z.delta[1]&&!z.delta[2])return;
  const k=navCam();let I=null;if(z.wheel){const pk=navPick(z.at[0],z.at[1]);if(pk.kind!=='ray')I=pk.P;}
  const r=OzoneNav.zoomStep(z,k.C,I,k.F,o.dist,dt,OzoneNav.K.MIN_DIST,navMaxOut());navSetCam(r.C,k.F,r.radius);if(!r.active&&!NAVG.g)navReseat();if(NAVG.g)navMark();}
// The hint shown on coming to the Orbit view in the Grab style, until it is dismissed (true if it is showing).
function navHint(show){const el=$('navHint');let done=false;try{done=localStorage.getItem('ozone.grabHint')==='1';}catch(e){}el.hidden=!show||done;
  if(!el.hidden)$('navHintText').textContent=matchMedia('(pointer:coarse)').matches?'Move: drag · Look: two-finger drag or twist · Zoom: pinch · Fly to: double-tap':'Move: drag/arrows · Look: right-drag or Shift-drag · Zoom: wheel/pinch · Fly to: double-click';return!el.hidden;}
$('navHintClose').addEventListener('click',()=>{try{localStorage.setItem('ozone.grabHint','1');}catch(e){}$('navHint').hidden=true;});
$('orbitStyle').value=NAVG.style;
$('orbitStyle').addEventListener('change',e=>{NAVG.style=e.target.value==='classic'?'classic':'grab';try{localStorage.setItem('ozone.orbitStyle',NAVG.style);}catch(err){}navReset();if(S.mode==='orbit'){if(NAVG.style==='grab')navReseat();navHint(NAVG.style==='grab');}S.dragging=S.panning=false;});
canvas.addEventListener('pointerdown',e=>{S.downAt=[e.clientX,e.clientY];S.dragAt=[e.clientX,e.clientY];
  if(typeof earthPointerDown==='function'&&earthPointerDown(e)||typeof geologyPointerDown==='function'&&geologyPointerDown(e)||typeof paintPointerDown==='function'&&paintPointerDown(e)||typeof scenePointerDown==='function'&&scenePointerDown(e)){ // a tool has the press; what it leaves to the view (middle, right, Alt) moves and turns it
    if(S.dragging&&e.pointerType==='mouse'&&grabNav()){S.dragging=false;navBegin(e.button===1?'pan':'turn',e.clientX,e.clientY,e.button,true);}return;}
  if(e.pointerType==='mouse'&&S.mode==='orbit'){
    if(NAVG.style==='grab'){navBegin(e.button===2||e.button===0&&navMod(e)?'turn':'pan',e.clientX,e.clientY,e.button);if(e.button===1)e.preventDefault();}
    else if(e.button===1||e.shiftKey&&e.button===0){S.panning=true;e.preventDefault();}else S.dragging=true;S.clicked=true;$('centerPrompt').classList.add('hidden');}});
window.addEventListener('pointerup',e=>{S.dragging=false;S.panning=false;if(NAVG.g&&e.pointerType!=='touch')navEnd();});
// A drag with the mouse held down. It is heard as a mouse move AND as a pointer move — a press that was cancelled (the middle
// button, a Shift-drag) sends no mouse moves in some browsers, and a view in another window sends only those — so it goes
// by where the cursor is, not by how far each event says it moved: the second hearing of a move finds nothing left to do.
function navMouse(e){if(NAVG.g){if(!NAVG.g.touch)navMove(e.clientX,e.clientY,e);return;}if(!S.panning&&!S.dragging)return;
  const L=S.dragAt||[e.clientX,e.clientY],dx=e.clientX-L[0],dy=e.clientY-L[1];S.dragAt=[e.clientX,e.clientY];if(S.panning)orbitPan(dx,dy);else setMouseLook(dx,dy);}
window.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'&&document.pointerLockElement!==canvas)navMouse(e);});
canvas.addEventListener('contextmenu',e=>{if(grabNav())e.preventDefault();});
canvas.addEventListener('dblclick',e=>{if(!grabNav()||e.button!==0||navLocked()||navToolHasLeft()||performance.now()-NAVG.tapUsed<700)return;const pk=navPick(e.clientX,e.clientY);if(pk.kind!=='ray'){e.preventDefault();navFlyTo(pk.P);}});
canvas.addEventListener('wheel',e=>{if(typeof viewLocked==='function'&&viewLocked()){e.preventDefault();return;}if(grabNav()){e.preventDefault();tourStop();NAVG.tween=null;NAVG.zoom.wheel+=OzoneNav.wheelStep(e.deltaY,e.deltaMode);NAVG.zoom.at=[e.clientX,e.clientY];}else if(S.mode==='orbit'){e.preventDefault();orbitZoom(Math.exp((e.deltaMode===1?e.deltaY*33:e.deltaY)*.0015));}}, {passive:false});
const ignored=new Set(['input','textarea','select','button']);
document.addEventListener('keydown',e=>{if(window.IslandFlight?.active||ignored.has((document.activeElement?.tagName||'').toLowerCase()))return;let k=e.key.toLowerCase();if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();S.keys.add(k);if(S.tour.playing&&['w','a','s','d','escape','arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))tourStop();
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&/^Digit[1-5]$/.test(e.code||'')&&grabNav()){e.preventDefault();navPreset(Number(e.code[5])-1);return;} // Alt+1…5: the view from above and from the four sides
  if(e.altKey)return;
  if(k==='n'&&!e.ctrlKey&&!e.metaKey&&S.mode==='orbit')navNorthGo();
  if(k==='1')navigateStudio('walk');if(k==='2'&&!e.repeat)navigateStudio('fly');if(k==='3')navigateStudio('orbit');if(k==='4')navigateStudio('drive');if(k==='r'&&S.mode==='walk')setCruise(!S.cruise);if(k==='v'){if(S.mode==='drive'&&typeof driveToggleView==='function')driveToggleView();else{S.avatar=!S.avatar;$('avatarToggle').checked=S.avatar;}}});
document.addEventListener('keyup',e=>S.keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>S.keys.clear());
// Mobile: left-side buttons move; a touch/drag anywhere on the canvas looks around.
// Touch. One finger looks (turns, in orbit); two fingers pinch, pan and twist (orbit) or pinch to fly in and out (fly). A short
// still tap is a click (identify, pins, placing). While the biome brush is out, one finger paints and two navigate.
const TOUCH={pts:new Map(),two:null,tap:null};
const twoOf=()=>{const [a,b]=[...TOUCH.pts.values()];return{span:Math.hypot(b.x-a.x,b.y-a.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2,ang:Math.atan2(b.y-a.y,b.x-a.x)};};
canvas.addEventListener('touchstart',e=>{e.preventDefault();S.clicked=true;$('centerPrompt').classList.add('hidden');
  for(const t of e.changedTouches)TOUCH.pts.set(t.identifier,{x:t.clientX,y:t.clientY});
  TOUCH.tap=TOUCH.pts.size===1?{x:e.changedTouches[0].clientX,y:e.changedTouches[0].clientY,t:e.timeStamp}:null;
  if(TOUCH.pts.size>=2){if(typeof paintCancelStroke==='function')paintCancelStroke();if(typeof earthCancelStroke==='function')earthCancelStroke();TOUCH.two=twoOf();}
  navTouchBegin();},{passive:false});
// Grab on a touch screen: one finger takes hold of the ground (unless a brush has it); two turn about the point between them.
function navTouchBegin(){if(!grabNav())return;const n=TOUCH.pts.size;if(n>=2){const t=twoOf();if(navBegin('turn',t.mx,t.my))NAVG.g.touch=true;}
  else if(n===1&&!navToolHasLeft()){const p=[...TOUCH.pts.values()][0];if(navBegin('pan',p.x,p.y))NAVG.g.touch=true;}else navEnd();}
canvas.addEventListener('touchmove',e=>{e.preventDefault();const prev=new Map(TOUCH.pts);
  for(const t of e.changedTouches)if(TOUCH.pts.has(t.identifier))TOUCH.pts.set(t.identifier,{x:t.clientX,y:t.clientY});
  if(TOUCH.tap){const p=[...TOUCH.pts.values()][0];if(p&&Math.hypot(p.x-TOUCH.tap.x,p.y-TOUCH.tap.y)>9)TOUCH.tap=null;}
  if(typeof viewLocked==='function'&&viewLocked()){if(TOUCH.pts.size>=2)TOUCH.two=twoOf();return;} // the view is locked (watercourse-studio.js): fingers draw, the camera stays
  if(TOUCH.pts.size>=2&&TOUCH.two){const n=twoOf(),o=TOUCH.two;
    if(grabNav()){if(!NAVG.g||NAVG.g.kind!=='turn')navTouchBegin();if(NAVG.g){let da=n.ang-o.ang;da=((da+Math.PI)%TAU+TAU)%TAU-Math.PI;
      if(Math.abs(n.span-o.span)>.5){NAVG.zoom.wheel+=OzoneNav.pinchWheel(o.span,n.span);NAVG.zoom.at=[n.mx,n.my];}navTurn(n.mx-o.mx,n.my-o.my,da);NAVG.g.x=n.mx;NAVG.g.y=n.my;navMark();}}
    else if(S.mode==='orbit'){orbitZoom(o.span/Math.max(n.span,1));orbitPan(n.mx-o.mx,n.my-o.my);let da=n.ang-o.ang;da=((da+Math.PI)%TAU+TAU)%TAU-Math.PI;S.camera.yaw+=da;}
    else if(S.mode==='fly'){const f=forwardVector(),d=(n.span-o.span)*.08*Math.max(1,S.speed/4);S.camera.x=clamp(S.camera.x+f[0]*d,-S.width*.485,S.width*.485);S.camera.z=clamp(S.camera.z+f[2]*d,-S.depth*.485,S.depth*.485);S.camera.y=Math.max(heightAt(S.camera.x,S.camera.z)+2.1,S.camera.y+f[1]*d);setMouseLook(0,0);}
    TOUCH.two=n;return;}
  if(navToolHasLeft())return; // one finger paints (pointer events, paint.js) or sculpts (earthworks.js)
  if(grabNav()){const p=[...TOUCH.pts.values()][0];if(p&&NAVG.g&&NAVG.g.kind==='pan')navMove(p.x,p.y);return;}
  for(const t of e.changedTouches){const p=prev.get(t.identifier);if(p)setMouseLook((t.clientX-p.x)*1.3,(t.clientY-p.y)*1.3);}},{passive:false});
const touchEnd=e=>{for(const t of e.changedTouches)TOUCH.pts.delete(t.identifier);if(TOUCH.pts.size<2)TOUCH.two=null;else TOUCH.two=twoOf();
  if(grabNav()||NAVG.g){if(TOUCH.pts.size)navTouchBegin();else navEnd();} // the fingers left take hold afresh
  const tap=TOUCH.tap;TOUCH.tap=null;if(e.type==='touchend'&&tap&&!TOUCH.pts.size&&e.timeStamp-tap.t<500){ // by the events' own times: a busy frame does not turn a tap into a hold
   S.downAt=null;const used=canvasTap({clientX:tap.x,clientY:tap.y,button:0}),L=NAVG.lastTap;NAVG.lastTap=used?null:{x:tap.x,y:tap.y,t:e.timeStamp};
   if(!used&&L&&grabNav()&&!navLocked()&&e.timeStamp-L.t<350&&Math.hypot(tap.x-L.x,tap.y-L.y)<30){NAVG.lastTap=null;const pk=navPick(tap.x,tap.y);if(pk.kind!=='ray')navFlyTo(pk.P);}}};
canvas.addEventListener('touchend',touchEnd);canvas.addEventListener('touchcancel',touchEnd);
document.querySelectorAll('[data-move]').forEach(button=>{
  const key=button.dataset.move==='space'?' ':button.dataset.move;
  // Walk: two taps on ▲ in quick succession keep walking (cruise) until ▼, or ▲ twice again; steer with ◀ ▶ meanwhile.
  const down=e=>{e.preventDefault();S.keys.add(key);S.clicked=true;$('centerPrompt').classList.add('hidden');
    if(key==='w'&&S.mode==='walk'){const t=performance.now();if(t-(button._tap||0)<380){button._tap=0;setCruise(!S.cruise);showToast(S.cruise?'Walking on — ◀ ▶ steer, ▼ or double-tap ▲ to stop':'Stopped walking');}else button._tap=t;}};
  const up=e=>{e.preventDefault();S.keys.delete(key);};
  button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('lostpointercapture',up);
});
function loadScript(src){return new Promise((resolve,reject)=>{let sc=document.createElement('script');sc.src=src;sc.async=true;sc.onload=resolve;sc.onerror=()=>reject(new Error('Cannot load GeoTIFF decoder from CDN; check connectivity or use .asc instead'));document.head.appendChild(sc);});}
function parseAsc(txt){let lines=txt.trim().split(/\r?\n/),header={},start=0;for(let i=0;i<Math.min(12,lines.length);i++){
 let m=lines[i].trim().match(/^([a-zA-Z_]+)\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(!m)break;
 let k=m[1].toLowerCase();if(!['ncols','nrows','xllcorner','xllcenter','yllcorner','yllcenter','cellsize','nodata_value'].includes(k))break;
 header[k]=Number(m[2]);start=i+1;}
 const cols=header.ncols,rows=header.nrows,cell=header.cellsize;if(!(cols>1&&rows>1&&cell>0))throw new Error('Invalid ESRI ASCII grid header');
 let values=lines.slice(start).join(' ').trim().split(/\s+/).map(Number);if(values.length<cols*rows)throw new Error('ASCII grid is incomplete');
 return {values,width:cols,height:rows,resX:cell,resY:cell,nodata:header.nodata_value,epsg:null};}
function resampleGrid(src,w,h,nodata){let out=new Float32Array(N*N),good=[];for(let i=0;i<src.length;i++){let t=src[i];if(Number.isFinite(t)&&t!==nodata&&Math.abs(t)<100000)good.push(t);}if(!good.length)throw new Error('DEM contains no valid elevations');
 // Avoid large sort on full-resolution inputs; a stable overall mean is sufficient for sparse NoData replacement.
 let fallback=good.reduce((s,v)=>s+v,0)/good.length;
 const get=(i,j)=>{let t=src[clamp(j,0,h-1)*w+clamp(i,0,w-1)];return Number.isFinite(t)&&t!==nodata&&Math.abs(t)<100000?t:fallback;};
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){let px=i/(N-1)*(w-1),py=j/(N-1)*(h-1),x=Math.floor(px),y=Math.floor(py),u=px-x,v=py-y;
 out[j*N+i]=lerp(lerp(get(x,y),get(x+1,y),u),lerp(get(x,y+1),get(x+1,y+1),u),v);}
 return out;}
async function importDEM(file){$('engineStatus').textContent='DECODING ELEVATION';showToast('Reading '+file.name+'…');let raster;
 if(/\.(asc|txt)$/i.test(file.name)){raster=parseAsc(await file.text());}
 else if(/\.tiff?$/i.test(file.name)){
   if(!window.GeoTIFF)await loadScript('https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js');
   let tiff=await GeoTIFF.fromBlob(file),image=await tiff.getImage(),w=image.getWidth(),h=image.getHeight();
   let res=image.getResolution();if(!res||!Number.isFinite(res[0])||!Number.isFinite(res[1]))throw new Error('GeoTIFF lacks pixel size/georeferencing. Export a projected DTM from QGIS.');
   let keys=image.getGeoKeys()||{};if(keys.GeographicTypeGeoKey&&!keys.ProjectedCSTypeGeoKey)throw new Error('GeoTIFF uses geographic degrees. Reproject to a metre-based CRS (e.g. EPSG:26920) first.');
   if(Math.abs(res[0])>100||Math.abs(res[1])>100||Math.abs(res[0])<.01)throw new Error('Pixel resolution does not appear to be in metres. Reproject the DEM.');
   const dw=Math.min(w,700),dh=Math.min(h,700),values=await image.readRasters({samples:[0],width:dw,height:dh,resampleMethod:'bilinear',interleave:true});
   raster={values,width:dw,height:dh,resX:Math.abs(res[0])*w/(dw-1),resY:Math.abs(res[1])*h/(dh-1),nodata:image.getGDALNoData()==null?NaN:Number(image.getGDALNoData()),epsg:keys.ProjectedCSTypeGeoKey||keys.GeographicTypeGeoKey||null};
 }else throw new Error('Supported formats: .tif, .tiff, .asc');
 if(raster.width<3||raster.height<3)throw new Error('DEM is too small');
 let metersX=Math.abs(raster.resX)*(raster.width-1),metersZ=Math.abs(raster.resY)*(raster.height-1);
 if(!(metersX>=20&&metersZ>=20))throw new Error('DEM extent too small; choose a 200–1000 m clip');
 if(metersX>3000||metersZ>3000)throw new Error('For this prototype, clip the DEM to at most 3 km across (ideally ~500 m).');
 let heights=resampleGrid(raster.values,raster.width,raster.height,raster.nodata);
 const detail=raster.width>N&&raster.width<=1100&&raster.height<=1100?{values:cleanDetail(raster.values,raster.nodata),w:raster.width,h:raster.height}:null;
 applyDEM(heights,metersX,metersZ,{detail,name:file.name,details:`${Math.round(metersX)} × ${Math.round(metersZ)} m · elevations {min}–{max} m`+(raster.epsg?' · EPSG:'+raster.epsg:' · projected CRS not verified'),badge:'IMPORTED ELEVATION',location:'IMPORTED DEM',sub:'USER DATA'});
}
function cleanDetail(src,nodata){const out=new Float32Array(src.length);let sum=0,n=0;for(let i=0;i<src.length;i++){const t=src[i];if(Number.isFinite(t)&&t!==nodata&&Math.abs(t)<100000){sum+=t;n++;}}const fb=n?sum/n:0;for(let i=0;i<src.length;i++){const t=src[i];out[i]=Number.isFinite(t)&&t!==nodata&&Math.abs(t)<100000?t:fb;}return out;}
// Shared by the file importer and the map loader (maploader.js): heights is an N×N grid, row 0 = north.
function applyDEM(heights,metersX,metersZ,info){
 if(!(heights instanceof Float32Array)||heights.length!==N*N)heights=resampleGrid(heights,N,N,NaN);
 if(!heights.every(Number.isFinite))throw new Error('DEM contained invalid elevations');
 S.heights=heights;S.width=metersX;S.depth=metersZ;S.source=info.source||'imported';S.demInput={heights,metersX,metersZ,info};/* a game level (games/levelkit.js) carries these */S.seed+=17;if(info.origin)S.origin=info.origin;S.georef=!!info.origin&&info.georef!==false;S.proc=info.proc||null;
 S.cloud=null;CLOUD.count=0;if(S.canopy==='cloud')S.canopy='chm';$('cloudStats').textContent='';$('cloudProject').innerHTML='';$('cloudProjectRow').style.display='none';S.detail=info.detail||null;if(window.LidarGroundUI)LidarGroundUI.newTerrain();smoothSurface();S.chm=info.chm||null;S.hgrid=info.hgrid||null;S.mapped=info.mapped||null;updateCanopyPanel();
 computeStats();S.showWater=false;$('waterToggle').checked=false;$('waterToggle').disabled=true;$('waterToggle').parentElement.style.opacity='.42';
 $('sourceName').textContent=info.name;$('sourceDetails').textContent=info.details.replace('{min}',S.min.toFixed(1)).replace('{max}',S.max.toFixed(1));
 $('dataBadge').innerHTML='<span class="tiny-dot"></span><span></span>';$('dataBadge').lastChild.textContent=info.badge;$('dataBadge').style.borderColor='#80b3d499';
 $('locationName').textContent=info.location;$('mapSize').textContent=Math.round(metersX)+' × '+Math.round(metersZ)+' M';
 S.camera.x=-S.width*.18;S.camera.z=S.depth*.29;S.camera.y=heightAt(S.camera.x,S.camera.z)+2.05;S.camera.yaw=0;S.camera.pitch=-.08;
 S.orbit={x:0,z:0,y:heightAt(0,0)+20,dist:Math.min(S.width,S.depth)*.34};
 $('locationSub').textContent=info.sub||'USER DATA';
 rebuildWorld();updateInstruments();$('engineStatus').textContent=S.proc?'WORLD GENERATED':'DTM LOADED';if(SKY.mode==='atmosphere')skyLater();
}
$('demFile').addEventListener('change',async(e)=>{let file=e.target.files?.[0];if(!file)return;try{await importDEM(file);}catch(error){console.error(error);showToast('Import failed: '+error.message);$('engineStatus').textContent='IMPORT FAILED';}finally{e.target.value='';}});
window.addEventListener('error',e=>{console.error(e.error||e.message);});

/* How a newly opened area is vegetated (the start screen's choice; the Vegetation tab changes it afterwards). */
const VEG_MODES={communities:{com:true,density:70,ground:100,under:true,dead:true},forest:{canopy:'procedural',density:70,ground:100,under:true,dead:true},
  canopy:{canopy:'chm',density:70,ground:100,under:true,dead:true},open:{canopy:'procedural',density:22,ground:150,under:true,dead:true},
  ground:{canopy:'procedural',density:0,ground:130,under:true,dead:false},none:{canopy:'procedural',density:0,ground:0,under:false,dead:false},
  // Blank: the generator runs only where a biome has been painted (S.paintOnly); elsewhere the ground is bare.
  blank:{canopy:'procedural',density:70,ground:100,under:true,dead:true,paint:true},
  // Ecological: the community forest — on the DSM's measured canopy where there is one.
  ecoforest:{canopy:'chm',density:70,ground:100,under:true,dead:true,eco:true}};
/* PROJECT MODES — how a project is vegetated, chosen when it is created and changeable in the Vegetation tab:
 *   procedural  a forest grown on the site (the procedural forest, or one on the DSM's measured canopy)
 *   ecological  plant communities by site (the vegetation engine): as a forest over the whole square, or — the vegetation
 *               'communities' — streamed around you, which is what a large generated world opens with (procworld.js)
 *   blank       bare terrain to design on: vegetation grows only where biomes are painted, models are placed by hand, and the
 *               build toolbar (builder.js) is out
 * The panel shows what the mode uses: body[data-mode] hides the rest (styles.css). */
const PROJECT_MODES={procedural:'forest',ecological:'ecoforest',blank:'blank'};
function modeOfVeg(v){return v==='communities'||v==='ecoforest'?'ecological':v==='blank'||v==='none'?'blank':'procedural';}
function setProjectMode(mode,veg){mode=PROJECT_MODES[mode]?mode:'procedural';S.projectMode=mode;document.body.dataset.mode=mode;
  setVegetation(mode==='procedural'&&veg&&modeOfVeg(veg)==='procedural'?veg:mode==='ecological'&&veg==='communities'?'communities':PROJECT_MODES[mode]);
  document.querySelectorAll('[data-pmode]').forEach(b=>{const on=b.dataset.pmode===mode;b.classList.toggle('active',on);b.setAttribute('aria-checked',on?'true':'false');});
  const LBL={procedural:['Procedural forest','Community forest'],chm:['Forest on DSM canopy heights','Community forest on DSM canopy'],communities:['Plant communities','Plant communities · streamed, editable'],cloud:['LiDAR point cloud','LiDAR point cloud']};
  for(const o of $('canopySelect').options){o.hidden=mode==='procedural'&&o.value==='communities';if(LBL[o.value])o.textContent=LBL[o.value][mode==='ecological'?1:0];}
  if(mode==='blank'&&S.mode==='walk'){setMode('orbit');S.orbit.dist=Math.min(S.orbit.dist,Math.max(S.width,S.depth)*.55);}
  if(typeof builderShow==='function')builderShow(mode==='blank');
  window.dispatchEvent(new CustomEvent('ozone-mode',{detail:mode}));}
function setVegetation(mode){const m=VEG_MODES[mode]||VEG_MODES.forest;S.vegMode=mode in VEG_MODES?mode:'forest';S.paintOnly=!!m.paint;S.eco=!!m.eco;
  if(window.VegApp)VegApp.setCommunities(!!m.com,m.com?'mosaic':null);
  S.canopy=m.com?(S.chm?'chm':'procedural'):m.canopy==='chm'&&S.chm?'chm':'procedural';
  S.density=m.density;S.groundDensity=m.ground;S.understorey=m.under;S.deadwood=m.dead;
  const sl=(id,out,v,u)=>{const e=$(id);e.value=v;setRangeBackground(e);$(out).textContent=v+u;};sl('densitySlider','densityValue',m.density,'%');sl('groundSlider','groundValue',m.ground,'%');
  $('understoreyToggle').checked=m.under;$('deadwoodToggle').checked=m.dead;updateCanopyPanel();buildForest();SHADOW.dirty=true;}
function setProject(name){if(name)$('locationName').textContent=String(name).toUpperCase();}
/* The OZONE splash: progress while the engine starts, then the start screen (projects and areas) unless the address asks for
 * the demonstration terrain (?demo). The demonstration terrain is always built underneath, so the engine has a world at once. */
const SPLASH={t0:performance.now(),gone:false};
function splash(msg,frac){if(SPLASH.gone)return;const st=$('ozStatus'),bar=$('ozBar');if(st&&msg)st.textContent=msg;if(bar&&frac!=null){bar.style.transform=`scaleX(${clamp(frac,.04,1)})`;bar.parentElement.setAttribute('aria-valuenow',Math.round(frac*100));}}
function finishSplash(){if(SPLASH.gone)return;SPLASH.gone=true;splash('Ready',1);const wait=Math.max(0,2300-(performance.now()-SPLASH.t0));
  setTimeout(()=>{$('loading').classList.add('hidden');const q=new URLSearchParams(location.search);if(!q.has('demo')&&location.hash!=='#demo'&&window.HRDEMMapLoader){if(window.OzoneLaunchUI&&OzoneLaunchUI.kiosk)OzoneLaunchUI.open();else if(window.OzoneShell&&OzoneShell.home)OzoneShell.home();else HRDEMMapLoader.open({start:true});}},wait);}
(function splashProgress(){if(SPLASH.gone)return;const T=VEGLOAD.total||1,D=VEGLOAD.done;
  if(D<T)splash(`Growing trees and ferns · ${D} of ${T}`,.3+.65*D/T);else return finishSplash();
  if(performance.now()-SPLASH.t0>15000)return finishSplash(); // trees go on arriving behind the start screen
  setTimeout(splashProgress,250);})();
// Initialize scene, then publish a small diagnostic object for browser smoke tests.
/* VERSION and UPDATES (set up before the engine starts, so an update can be offered even if the start fails). The running build's version (version.js) is shown on the splash and in the panel. A newer build is
   * noticed two ways — the browser finds a changed service worker, or the server's version.js (asked for uncached, at start,
   * every 20 minutes and when the tab is shown again) names a different version — and then "Update available" appears. Clicking
   * it drops this app's cached files and reloads; nothing kept in this browser (projects, pins, paint, edits) is touched. */
  {const VER=self.OZONE_VERSION||'dev',BUILT=self.OZONE_BUILT||'',label='v'+VER+(BUILT&&BUILT!=='local'?' · '+BUILT:BUILT==='local'?' · local':'');
   for(const id of['ozVersion','versionTag']){const el=$(id);if(el)el.textContent=id==='versionTag'?'V'+VER.toUpperCase():label;if(el&&id==='versionTag')el.title='Version '+VER+(BUILT?' · built '+BUILT:'');}
   const btn=$('updateButton');let reg=null,offered=false;
   // Every UPDATE AVAILABLE button (.oz-update: the project's top bar, the start screen's, the globe's) shows at once, by html[data-update].
   const offer=v=>{if(offered)return;offered=true;if(btn)btn.hidden=false;document.documentElement.dataset.update='1';for(const b of document.querySelectorAll('.oz-update')){b.hidden=false;if(v)b.title='Version '+v+' has been published (this is '+VER+'). Click to load it';}showToast('A newer version is available'+(v?' ('+v+')':'')+' · use UPDATE AVAILABLE');};
   const check=()=>{if(offered||location.protocol==='file:')return;if(reg)reg.update().catch(()=>{});
     fetch('version.js',{cache:'no-store'}).then(r=>r.ok?r.text():'').then(t=>{const v=/OZONE_VERSION\s*=\s*'([^']+)'/.exec(t),b=/OZONE_BUILT\s*=\s*'([^']+)'/.exec(t);if(v&&(v[1]!==VER||(b&&b[1]!==BUILT)))offer(v[1]+(b&&b[1]!=='local'?' · '+b[1]:''));}).catch(()=>{});};
   document.addEventListener('click',async e=>{const b=e.target&&e.target.closest&&e.target.closest('.oz-update');if(!b||b.disabled)return;for(const x of document.querySelectorAll('.oz-update')){x.disabled=true;x.lastChild.textContent='UPDATING…';}try{if(self.caches)for(const k of await caches.keys())if(k.startsWith('ozone-terrain-'))await caches.delete(k);if(reg)await reg.update();}catch(e){}location.reload();});
   if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').then(r=>{reg=r;r.addEventListener('updatefound',()=>{const w=r.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)offer();});});}).catch(()=>{});
   setTimeout(check,4000);setInterval(check,20*60*1000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
   window.OzoneVersion={version:VER,built:BUILT,check,offer};}
try{splash('Building the demonstration terrain',.2);loadPhotoTextures();buildDemo();updateInstruments();requestAnimationFrame(loop);
  // The community forest's own controls (Ecological mode).
{const sel=$('ecoCommunity');if(sel&&window.VegEcology){sel.innerHTML='<option value="mosaic">Mosaic by site (automatic)</option>'+Object.entries(VegEcology.COMMUNITIES).filter(([k])=>k!=='demo').map(([k,c])=>`<option value="${k}">${c.name}</option>`).join('');
  sel.addEventListener('change',e=>{S.ecoCommunity=e.target.value;buildForest();SHADOW.dirty=true;});}
 if($('ecoFit'))bindRange('ecoFit','ecoFitValue',v=>v.toFixed(1)+'×',v=>{S.ecoFit=v;clearTimeout(forestDebounce);forestDebounce=setTimeout(()=>{buildForest();SHADOW.dirty=true;},200);});}
document.querySelectorAll('[data-pmode]').forEach(b=>b.addEventListener('click',()=>{setProjectMode(b.dataset.pmode);showToast({procedural:'Procedural: a forest grown on the site',ecological:'Ecological: plant communities by site',blank:'Blank: paint biomes and place models — nothing grows unpainted'}[b.dataset.pmode]);}));
  document.body.dataset.mode=S.projectMode='procedural';
  window.TerrainExplorer={setVegetation,setProjectMode,modeOfVeg,setProject,place:(x,z)=>placeItem(x,z),importGLB:async(buf,name)=>{const m=await parseGLB(buf,name);IMPORTED.push(m);fillModelList();$('modelItem').value=m.id;return{name:m.name,height:m.height,triangles:m.triangles};},tour:{add:(x,z,agl)=>tourAddPoint(x,z,agl),play:tourPlay,stop:()=>tourStop()},getState:()=>({mode:S.mode,tour:{points:S.tour.pts.length,length:S.tour.length,playing:S.tour.playing,s:S.tour.s},avatar:S.avatar,cruise:S.cruise,placed:S.placed.length,imported:IMPORTED.map(m=>m.name),cloud:S.cloud?{project:S.cloud.projectId,dz:S.cloud.dz,alternatives:S.cloud.alternatives.length,count:S.cloud.count,classes:S.cloud.classes,depth:S.cloud.depth,maxDepth:S.cloud.maxDepth,top:CLOUD.top}:null,coverSource:COVER.on?COVER.source:null,sky:{mode:SKY.mode,active:SKY.active,sunDir:SKY.sunDir,power:SKY.power,horizon:SKY.horizon},textures:{bark:TEX.barkPhoto,ground:!!TEX.ground},surface:S.surf?{w:S.surf.w,h:S.surf.h,smoothM:S.smoothM}:null,source:S.source,width:S.width,depth:S.depth,min:S.min,max:S.max,trees:S.trees,hydro:S.hydro?.stats||null,canopy:S.chm?{mode:S.canopy}:null,cover:S.cover,fps:S.fps,camera:{...S.camera}}),reset:buildDemo,setWalkView:(x,z,yaw,pitch)=>{setMode('walk');S.camera.x=x;S.camera.z=z;S.camera.y=heightAt(x,z)+2.05;S.camera.yaw=yaw;S.camera.pitch=pitch;},setOrbitView:(pitch,dist,yaw=0,x=0,z=0)=>{setMode('orbit');S.camera.pitch=pitch;S.camera.yaw=yaw;S.orbit.dist=dist;S.orbit.x=x;S.orbit.z=z;S.orbit.y=heightAt(x,z)+2;},applyDEM,resampleGrid,N,showToast,loadAscii:txt=>{const r=parseAsc(txt);S.heights=resampleGrid(r.values,r.width,r.height,r.nodata);S.width=r.resX*(r.width-1);S.depth=r.resY*(r.height-1);S.source='imported';computeStats();rebuildWorld();}};
}catch(e){console.error(e);$('loading').innerHTML=`<div class="loading-title">Engine startup failed</div><div class="loading-sub">${String(e.message).replace(/[<>]/g,'')}</div>`;}
