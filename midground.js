/* OZONE — the MID-GROUND: what open ground looks like between where the blades of grass stop being drawn (some tens of
 * metres) and where the land is only its broad colour (a kilometre or more).
 *
 * Near the eye the ground has its photographs, its grass and its plants; far off it has the biome's colour. Between the
 * two it was one flat colour. Seen from there, real ground cover is neither: it is a mosaic a few metres across — drifts
 * of drier and greener growth, dark clumps of low shrubs each with a shaded edge, russet patches of heath, pale patches of
 * lichen and dead sedge — over a grain of tussocks and tufts. This file draws that mosaic, ONCE, for both views: the
 * planet's ground (planetview.js) and the studio's (app.js) take the same GLSL from here, with the same table of tones,
 * so a place looks the same on the globe and landed in the studio.
 *
 *   OzoneMidground.GLSL            the shader chunk: mgCover(colour, where, footprint, shares, gamma, near, det)
 *   OzoneMidground.MIRROR          a second chunk: mgMirror, what the water reflects (see below)
 *   OzoneMidground.cover(...)      the same sum in JavaScript (for the tests, and for anything that needs the colour)
 *   OzoneMidground.TONES, MEANS    the table both are made from, and what each patch's mask averages to
 *
 * The shares say what grows there: [herb (grass, meadow), shrub (heath, barrens), lichen, forest floor]; rock, sand, snow,
 * soil and water have none, and are left as they are. Every layer is filtered by the footprint of a pixel on the ground
 * (m): drawn in full while its patches span 5 pixels, gone by 1.5, and what fades goes to its MEAN (the area its mask
 * covers, worked out here from the same noise), never to nothing: going away simplifies the ground and does not change
 * its colour. gamma: 1 where the colour is a display colour (the studio), 2.2 where it is linear light (the planet), so
 * the tints are the same strength to the eye in both. near: 0..1, how much finer detail (photographs, blades) is already
 * drawn here; the finest grain gives way to it. det: the grain of a ground photograph laid on many times its size (each
 * view's own lookup: its brightness over its mean, 1 where there is none): real tufts and stems, which a noise is not; it
 * roughens the growth and the patches' edges, and fades to 1 with the photograph's own mipmaps. */
(function (root) {
  'use strict';
  const TONES = {
    drift: { size: 22, lo: 0.36, hi: 0.64, dry: [0.9, 0.84, 0.62], lush: [0.55, 0.73, 0.62], share: [1, 0.5, 0, 0.25] },   // drier and greener country, a stone's throw across
    shrub: { size: 4.2, fine: 1.3, lo: 0.55, hi: 0.62, tint: [0.5, 0.64, 0.48], rim: 0.78, share: [0.6, 1, 0.35, 0.3] },   // clumps of low shrubs: darker, and darker still at the edge (their own shade)
    russet: { size: 5.6, lo: 0.6, hi: 0.7, tint: [1.12, 0.74, 0.6], share: [0.3, 0.9, 0.3, 0] },                           // heath: dwarf shrubs gone red-brown
    pale: { size: 3.1, lo: 0.63, hi: 0.72, tone: [0.6, 0.6, 0.5], mix: 0.6, share: [0.22, 0.45, 1, 0] },                   // lichen, dead sedge, bleached grass
    tussock: { size: 2.3, amp: 0.18, share: [1, 0.8, 0.4, 0.3] },                                                          // the ground's own lumps
    tuft: { size: 0.9, amp: 0.2, share: [1, 0.8, 0.4, 0.3] },                                                              // and the tufts on them
  };
  const fract = (x) => x - Math.floor(x), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // The shader's own noise, to the letter (mgH, mgN below).
  function hash(x, y, z) { x = fract(x * 0.3183099 + 0.1) * 17; y = fract(y * 0.3183099 + 0.1) * 17; z = fract(z * 0.3183099 + 0.1) * 17; return fract(x * y * z * (x + y + z)); }
  function noise(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const h = (a, b, c) => hash(ix + a, iy + b, iz + c);
    return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), fx), mix(h(0, 1, 0), h(1, 1, 0), fx), fy), mix(mix(h(0, 0, 1), h(1, 0, 1), fx), mix(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
  }
  const vis = (lam, fp) => sstep(1.5, 5, lam / Math.max(fp, 1e-4));
  // The masks, each from its own noise (the offsets keep them apart): the same expressions as the shader's.
  const T = TONES;
  const nDrift = (P) => noise(P[0] / T.drift.size + 2, P[1] / T.drift.size + 2, P[2] / T.drift.size + 2);
  const nShrub = (P) => 0.7 * noise(P[0] / T.shrub.size + 7, P[1] / T.shrub.size + 7, P[2] / T.shrub.size + 7) + 0.3 * noise(P[0] / T.shrub.fine + 3, P[1] / T.shrub.fine + 3, P[2] / T.shrub.fine + 3);
  const nRusset = (P) => noise(P[0] / T.russet.size + 19, P[1] / T.russet.size + 19, P[2] / T.russet.size + 19);
  const nPale = (P) => noise(P[0] / T.pale.size + 31, P[1] / T.pale.size + 31, P[2] / T.pale.size + 31);
  const nTus = (P) => noise(P[0] / T.tussock.size + 13, P[1] / T.tussock.size + 13, P[2] / T.tussock.size + 13);
  const nTuft = (P) => noise(P[0] / T.tuft.size + 5, P[1] / T.tuft.size + 5, P[2] / T.tuft.size + 5);
  const RIMW = 0.06; // the shaded edge of a clump: the band of the noise just under the clump's own
  const RAG = [0.22, 0.2]; // the patches' edges are ragged: the tufts' and the tussocks' own noise pushes each edge in and out
  const DRAG = 0.12, masks = (P, det) => { const rg = (nTuft(P) - 0.5) * RAG[0] + (nTus(P) - 0.5) * RAG[1] + ((det == null ? 1 : det) - 1) * DRAG, s = nShrub(P) + rg * 0.5, shrub = sstep(T.shrub.lo, T.shrub.hi, s); return { drift: sstep(T.drift.lo, T.drift.hi, nDrift(P)), shrub, rim: sstep(T.shrub.lo - RIMW, T.shrub.lo, s) - shrub, russet: sstep(T.russet.lo, T.russet.hi, nRusset(P) + rg), pale: sstep(T.pale.lo, T.pale.hi, nPale(P) - rg) }; };
  // What each mask averages to over the ground: taken over a fixed scatter of points, the same on every machine.
  const MEANS = (() => { const m = { drift: 0, shrub: 0, rim: 0, russet: 0, pale: 0 }, N = 6000; for (let i = 0; i < N; i++) { const q = masks([i * 7.31 + 0.37, (i % 77) * 5.93 + 0.11, (i % 131) * 3.77 + 0.59]); for (const k in m) m[k] += q[k] / N; } for (const k in m) m[k] = Math.round(m[k] * 1e4) / 1e4; return m; })();
  const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  /** The ground's colour with its mid-ground cover: col [r, g, b], P where (m), fp a pixel's footprint there (m), sh the
   *  shares [herb, shrub, lichen, forest floor], g the gamma (1 display, 2.2 linear), near 0..1. The shader's sum. */
  function cover(col, P, fp, sh, g, near, det) {
    g = g || 1; near = near || 0; det = det == null ? 1 : det; const V = sh[0] + sh[1] + sh[2] + sh[3]; if (V < 0.02) return col.slice();
    const wd = clamp(dot4(sh, T.drift.share), 0, 1), ws = clamp(dot4(sh, T.shrub.share), 0, 1), wr = clamp(dot4(sh, T.russet.share), 0, 1), wp = clamp(dot4(sh, T.pale.share), 0, 1), wt = clamp(dot4(sh, T.tuft.share), 0, 1);
    const kd = vis(T.drift.size, fp), kc = vis(T.shrub.size * 0.6, fp), ku = vis(T.tussock.size, fp), kt = vis(T.tuft.size, fp) * (1 - 0.6 * near);
    const M = kc > 0 || kd > 0 ? masks(P, det) : null, f = (k, key) => (k > 0 ? mix(MEANS[key], M[key], k) : MEANS[key]);
    const drift = f(kd, 'drift'), shrub = f(kc, 'shrub'), rim = f(kc, 'rim'), russet = f(kc, 'russet'), pale = f(kc, 'pale');
    const grain = (1 + T.tussock.amp * 2 * ((ku > 0 ? nTus(P) : 0.5) - 0.5) * ku * wt) * (1 + T.tuft.amp * 2 * ((kt > 0 ? nTuft(P) : 0.5) - 0.5) * kt * wt);
    return col.map((c0, i) => { const tp = (t) => Math.pow(t, g); let c = c0 * mix(1, mix(tp(T.drift.lush[i]), tp(T.drift.dry[i]), drift), wd);
      c = mix(c, c * tp(T.russet.tint[i]), russet * wr); c = mix(c, mix(c, tp(T.pale.tone[i]), T.pale.mix), pale * wp * (1 - shrub));
      c = mix(c, c * tp(T.shrub.tint[i]), shrub * ws); c *= 1 - rim * (1 - Math.pow(T.shrub.rim, g)) * ws; return c * grain * mix(1, det, wt); });
  }
  const v3 = (a) => `vec3(${a.map((x) => x.toFixed(3)).join(',')})`, v4 = (a) => `vec4(${a.map((x) => x.toFixed(3)).join(',')})`, fl = (x) => { const s = String(Math.round(x * 1e4) / 1e4); return s.indexOf('.') < 0 ? s + '.' : s; };
  const GLSL = `
// THE MID-GROUND (midground.js): one mosaic of ground cover for the planet and the studio. See that file.
float mgH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float mgN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(mgH(i),mgH(i+vec3(1,0,0)),f.x),mix(mgH(i+vec3(0,1,0)),mgH(i+vec3(1,1,0)),f.x),f.y),mix(mix(mgH(i+vec3(0,0,1)),mgH(i+vec3(1,0,1)),f.x),mix(mgH(i+vec3(0,1,1)),mgH(i+vec3(1,1,1)),f.x),f.y),f.z);}
float mgVis(float lam,float fp){return smoothstep(1.5,5.,lam/max(fp,1e-4));}
// GULLIES down the slopes: how far into a gully a place is, about its mean (above 0 in a bed, below on the rib between), from
// the ridge map the ground carries at its vertices (gullies.js, worked out when the ground is made: 1 a rib, -1 a bed, and 0
// already where the slope is too gentle for one). Beds narrower than the ribs between them; no noise is worked out here. s, 1 less
// the cosine of the slope as drawn: ground levelled since (a pad, a road) has none.
float mgGully(float ridge,float s){float b=.5-.5*ridge;return (b*b-.25)*.8*min(1.,abs(ridge)*4.)*smoothstep(.0005,.004,s);}
// SAND: wind ripples in irregular patches a few metres across, warm mottling, small dark pebbles, each faded as it gets too fine to
// see. (Until 2.15 the planet's alone; the same there to the letter.) sd how much of the ground is sand, up there, g the gamma.
float mgVs(float lam,float fp){return smoothstep(2.,6.,lam/fp);}
void mgSand(inout vec3 col,inout vec3 n,vec3 P,vec3 up,float fp,float sd,float g){vec3 G=vec3(g/2.2);float kr=mgVs(1.,fp),km=mgVs(6.,fp),kp=mgVs(.15,fp);
    col=mix(col,col*pow(vec3(1.08,.97,.84),G),smoothstep(.35,.75,mgN(P*.07+5.))*.45*sd*km);col*=pow(mix(1.,.9+.2*mgN(P*.6+2.),sd*kr*.5),g/2.2);
    if(kr>0.){float n1=mgN(P*.9),n2=mgN(P*.23),n3=mgN(P*2.6+7.),pt=smoothstep(.36,.6,mgN(P*.13+3.)*.62+mgN(P*.37+11.)*.38),wh=smoothstep(.38,.62,mgN(P*.085+19.));
      float base=.15*kr*sd*(.5+.5*mgN(P*.33))*mix(.1,1.,pt),crest=0.;vec3 dn=vec3(0.);
      for(int i=0;i<2;i++){float a=i==0?1.-wh:wh;if(a<.02)continue;vec3 w3=i==0?normalize(vec3(.8,.15,.6)):normalize(vec3(-.3,.55,.78)),wd=normalize(w3-up*dot(w3,up)); // a wind: a fixed direction in the world, laid on the ground
        float ph=dot(P,w3)*(i==0?17.:13.)+(i==0?n1*7.+n2*15.+n3*2.6:n1*-8.+n2*13.-n3*2.2),f=fract(ph/6.2832),sl=f<.65?1./.65:-1./.35;
        dn+=wd*sl*a;crest+=smoothstep(.4,.65,f)*(1.-smoothstep(.65,.75,f))*a;}
      n=normalize(n-dn*base);col*=mix(1.,.96+.07*crest,sd*kr*mix(.25,1.,pt));}
    if(kp>0.){vec3 c=floor(P*9.);float hp=mgH(c);if(hp>.982)col=mix(col,col*pow(vec3(.5,.45,.4),G)*(.7+.6*mgH(c+3.)),sd*kp*smoothstep(.35,.2,length(fract(P*9.)-.5)));}}
// HEATH, TUNDRA AND BARRENS near the eye: a mosaic of dwarf shrubs, crowberry, sedge and lichen in patches a metre or two across,
// low hummocks, and frost boils of bare gravel (grv its colour). tu how much of the ground this is, li the part of it lichen.
void mgHeath(inout vec3 col,inout vec3 n,inout float rough,vec3 P,vec3 up,float fp,float tu,float li,float g,vec3 grv){vec3 G=vec3(g/2.2);float km=mgVs(.7,fp),kh=mgVs(.5,fp);
    if(km>0.){float m1=mgN(P*.5+3.)+.25*mgN(P*2.1),m2=mgN(P*.8+11.)+.2*mgN(P*2.7+4.),m3=mgN(P*.37+17.)+.3*mgN(P*1.9+8.),m4=mgN(P*.21+29.);
      float kf=mgVs(.08,fp),sp1=mix(.7,smoothstep(.35,.6,mgN(P*5.3+1.)),kf),sp2=mix(.7,smoothstep(.4,.62,mgN(P*6.7+6.)),kf),sp3=mix(.75,smoothstep(.3,.55,mgN(P*8.9+2.)),kf); // each patch broken into clumps a hand or two across
      float pr=smoothstep(.55,.8,m1)*sp1,pd=smoothstep(.6,.82,m2)*(1.-pr)*sp2,pl=smoothstep(.7-.25*li/max(tu,.05),.9,m3)*(1.-pr*.6)*sp3,pg=smoothstep(.55,.75,m4)*(1.-pr)*(1.-pl);
      vec3 t=mix(col,pow(vec3(.21,.12,.05),G),pg*.55);t=mix(t,pow(vec3(.12,.045,.03),G)*(.7+.6*mgN(P*4.3)),pr*.8);t=mix(t,pow(vec3(.035,.05,.02),G)*(.8+.4*mgN(P*5.)),pd*.8);t=mix(t,pow(vec3(.42,.43,.37),G)*(.75+.4*mgN(P*11.)),pl*.75);
      col=mix(col,t,tu*km);rough=mix(rough,.95,pl*tu*km);}
    {vec3 tm=col*.5+pow(vec3(.12,.045,.03),G)*.15+pow(vec3(.035,.05,.02),G)*.12+pow(vec3(.42,.43,.37),G)*.08+pow(vec3(.21,.12,.05),G)*.15;col=mix(col,tm,tu*(1.-km)*.85);} // beyond it, the mosaic's mean: the same country near and far
    if(kh>0.){float h0=mgN(P*.75+5.),hx=mgN((P+vec3(.2,0.,0.))*.75+5.)-h0,hy=mgN((P+vec3(0.,.2,0.))*.75+5.)-h0,hz=mgN((P+vec3(0.,0.,.2))*.75+5.)-h0;vec3 gh=vec3(hx,hy,hz)/.2*.35;gh-=up*dot(gh,up);n=normalize(n-gh*tu*kh);col*=mix(1.,.88+.24*h0,tu*kh*.6);}
    float kb=mgVs(1.2,fp);if(kb>0.){vec3 Wb=P/5.5,cb=floor(Wb),fb=fract(Wb)-.5;float hb=mgH(cb+.5),rb=.18+.12*mgH(cb+7.3);vec3 ob=vec3(mgH(cb+1.1),mgH(cb+2.2),mgH(cb+3.3))-.5;float db=length((fb-ob*.4)-up*dot(fb-ob*.4,up))+.06*(mgN(P*1.7)-.5);
      if(hb>.62){float bm=(1.-smoothstep(rb-.04,rb+.03,db))*tu*kb;col=mix(col,grv*(.75+.5*mgN(P*7.))*(.85+.3*mgH(floor(P*12.))),bm);n=normalize(mix(n,up,bm*.6));rough=mix(rough,.9,bm);}}}
// The same place with its edges frayed: for ground whose patches would else end in a clean line close by (the studio, the islands).
vec3 mgFray(vec3 P,float fp){float a=mgVis(.13,fp),b=mgVis(.05,fp);return P+vec3((mgN(P/.13+2.)-.5)*.13*a+(mgN(P/.05)-.5)*.09*b,0.,(mgN(P/.13+17.)-.5)*.13*a+(mgN(P/.05+9.)-.5)*.09*b);}
// OPEN PEAT (bogs.js): r its map (-1 the middle of a pool, 1 the top of a ridge, 0 where the mesh is too coarse to carry it: the
// mean colour), k how much of the ground is open peat. Dark still pools, a green wet edge, sphagnum lawns gold and red, and ridges of
// heath with pale lichen. Returns how much of the place is pool, for its shine.
float mgPeat(inout vec3 c,vec3 P,float fp,float r,float k,float g){if(k<.01)return 0.;vec3 G=vec3(g);float km=mgVis(2.3,fp),kf=mgVis(.5,fp),ks=mgVis(3.4,fp);
  float a=r+(mgN(P/2.3+3.)-.5)*.55*km+(mgN(P/.5+8.)-.5)*.3*kf,pool=smoothstep(-.3,-.44,a),edge=smoothstep(-.05,-.26,a),top=smoothstep(.12,.5,a),seen=smoothstep(.02,.22,abs(r));
  vec3 t=mix(pow(vec3(.50,.47,.24),G),pow(vec3(.52,.31,.21),G),mix(.5,smoothstep(.36,.64,mgN(P/3.4+51.)),ks));
  t=mix(t,pow(vec3(.37,.42,.20),G),edge);t=mix(t,pow(vec3(.33,.27,.18),G),top);t=mix(t,pow(vec3(.60,.60,.51),G),top*.75*mix(.15,smoothstep(.52,.74,mgN(P/1.1+27.)+(mgN(P/.19+6.)-.5)*.5*mgVis(.19,fp)),mgVis(1.1,fp)));
  t*=mix(1.,.72+.56*mgN(P/.23+4.),mgVis(.23,fp));t=mix(t,pow(vec3(.115,.105,.085),G),pool);
  c=mix(c,mix(pow(vec3(.33,.29,.18),G),t,seen),k*.86);return pool*k*seen;}
vec3 mgCover(vec3 col,vec3 P,float fp,vec4 sh,float g,float near,float det){
  if(sh.x+sh.y+sh.z+sh.w<.02)return col;
  float wd=clamp(dot(sh,${v4(T.drift.share)}),0.,1.),ws=clamp(dot(sh,${v4(T.shrub.share)}),0.,1.),wr=clamp(dot(sh,${v4(T.russet.share)}),0.,1.),wp=clamp(dot(sh,${v4(T.pale.share)}),0.,1.),wt=clamp(dot(sh,${v4(T.tuft.share)}),0.,1.);
  float kd=mgVis(${fl(T.drift.size)},fp),kc=mgVis(${fl(T.shrub.size * 0.6)},fp),ku=mgVis(${fl(T.tussock.size)},fp),kt=mgVis(${fl(T.tuft.size)},fp)*(1.-.6*near);
  float drift=${fl(MEANS.drift)},shrub=${fl(MEANS.shrub)},rim=${fl(MEANS.rim)},russet=${fl(MEANS.russet)},pale=${fl(MEANS.pale)};
  if(kd>0.)drift=mix(drift,smoothstep(${fl(T.drift.lo)},${fl(T.drift.hi)},mgN(P/${fl(T.drift.size)}+2.)),kd);
  float nT=.5,nU=.5;if(kt>0.||kc>0.)nT=mgN(P/${fl(T.tuft.size)}+5.);if(ku>0.||kc>0.)nU=mgN(P/${fl(T.tussock.size)}+13.);
  if(kc>0.){float rg=(nT-.5)*${fl(RAG[0])}+(nU-.5)*${fl(RAG[1])}+(det-1.)*${fl(DRAG)},s=.7*mgN(P/${fl(T.shrub.size)}+7.)+.3*mgN(P/${fl(T.shrub.fine)}+3.)+rg*.5,sm=smoothstep(${fl(T.shrub.lo)},${fl(T.shrub.hi)},s);
    shrub=mix(shrub,sm,kc);rim=mix(rim,smoothstep(${fl(T.shrub.lo - RIMW)},${fl(T.shrub.lo)},s)-sm,kc);
    russet=mix(russet,smoothstep(${fl(T.russet.lo)},${fl(T.russet.hi)},mgN(P/${fl(T.russet.size)}+19.)+rg),kc);
    pale=mix(pale,smoothstep(${fl(T.pale.lo)},${fl(T.pale.hi)},mgN(P/${fl(T.pale.size)}+31.)-rg),kc);}
  vec3 G=vec3(g),c=col*mix(vec3(1.),mix(pow(${v3(T.drift.lush)},G),pow(${v3(T.drift.dry)},G),drift),wd);
  c=mix(c,c*pow(${v3(T.russet.tint)},G),russet*wr);c=mix(c,mix(c,pow(${v3(T.pale.tone)},G),${fl(T.pale.mix)}),pale*wp*(1.-shrub));
  c=mix(c,c*pow(${v3(T.shrub.tint)},G),shrub*ws);c*=1.-rim*(1.-pow(${fl(T.shrub.rim)},g))*ws;
  c*=(1.+${fl(T.tussock.amp * 2)}*(nU-.5)*ku*wt)*(1.+${fl(T.tuft.amp * 2)}*(nT-.5)*kt*wt)*mix(1.,det,wt);
  // CLOSE TO (3.5), where one stands on it: crumbs of soil, dead stalks lying every way, a stone here and there, each its own. Gone, to their mean of nothing, before a pixel is as wide as they are.
  float kg=mgVis(.03,fp)*min(1.,sh.x+sh.y+sh.z+sh.w);if(kg>.01){float a1=mgN(P*37.),a2=mgN(P*19.+4.),turn=mgH(floor(P*3.1)+9.)*6.28;vec3 L=fract(P*3.1)/3.1,q=vec3(L.x*cos(turn)-L.z*sin(turn),0.,L.x*sin(turn)+L.z*cos(turn))+turn*7.;float st=smoothstep(.66,.82,mgN(vec3(q.x*9.,q.y*9.,q.z*95.)));
    vec3 pc=floor(P*13.);float ph=mgH(pc),pb=step(.965,ph)*(1.-smoothstep(.2,.42,length((fract(P*13.)-.5)*vec3(1.,.4,1.3)))),pr=pb*smoothstep(-.1,.3,fract(P.x*13.)-.35);
    c*=1.+kg*(.34*(a1-.5)+.26*(a2-.5)-.05*g*st);c=mix(c,pow(vec3(.56,.49,.33),G)*(.7+.6*a2),st*.3*kg*(.35+.65*clamp(sh.x+sh.w,0.,1.)));c=mix(c,pow(mix(vec3(.4,.38,.35),vec3(.6,.57,.52),fract(ph*97.)),G)*(.62+.5*pr),pb*.85*kg);}
  return c;}
`;
  /* WHAT STANDS OVER WATER, REFLECTED (both views' water takes this chunk too). The reflected ray (from pos, along rr; in
   * whatever space VP takes to the screen) is followed across the picture drawn so far, by its depth (dep; pj: the lens's
   * two depth terms, P[10] and P[14]), in 16 steps that lengthen, until it passes behind something; then where between the
   * last two steps, in 4 more. Returns how surely it met something (0 none; fading to 0 at the picture's edge), and where
   * in the picture (huv). frag: the pixel, to start each ray a little differently (so steps do not show as bands). */
  const MIRROR = `
float mgMirror(highp sampler2D dep,mat4 VP,vec2 pj,vec3 pos,vec3 rr,float dist,vec2 frag,out vec2 huv){
  float st=max(.5,dist*.025),t=st*(.8+.4*mgH(vec3(frag,3.))),t0=0.,hit=0.;huv=vec2(0.);
  for(int i=0;i<16;i++){vec4 cp=VP*vec4(pos+rr*t,1.);if(cp.w<=0.)break;vec2 uv=cp.xy/cp.w*.5+.5;if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)break;
    float zs=texture(dep,uv).r,ds=pj.y/(zs*2.-1.+pj.x);
    if(zs<1.&&ds<cp.w*.99-.1&&cp.w-ds<(t-t0)*1.5+6.){hit=1.;huv=uv;break;}t0=t;t*=1.42;}
  if(hit>0.){for(int i=0;i<4;i++){float tm=.5*(t0+t);vec4 cp=VP*vec4(pos+rr*tm,1.);vec2 uv=cp.xy/cp.w*.5+.5;float zs=texture(dep,uv).r,ds=pj.y/(zs*2.-1.+pj.x);
      if(zs<1.&&ds<cp.w*.99-.1){t=tm;huv=uv;}else t0=tm;}
    vec2 ed=min(huv,1.-huv);hit=smoothstep(0.,.06,min(ed.x,ed.y));}
  return hit;}
`;
  const api = { TONES, MEANS, GLSL, MIRROR, cover, masks, noise, vis };
  root.OzoneMidground = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
