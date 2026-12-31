/* OZONE — WATER, FIRE, SMOKE AND WINGS IN THE CITY (2.4). What moves in the air over its streets: the water that bursts from a
 * hydrant's broken stub, with its spray and the pool it makes; sparks from a power cabinet or a fallen line; the fire in a drum
 * and its smoke, steam from the street's covers, the plumes of the power plant; and birds. Pigeons walk and peck where people
 * sit, and go up all together when someone comes too close; gulls wheel; crows sit on the poles until they are disturbed.
 *
 * The drops, sparks and smoke are worked out by the vertex shader from a time and a seed each, so nothing is kept for them.
 *   OzoneCityFx.flock(world, rnd)   the birds, as numbers only (the tests drive it): .update(dt, eye, noise), .birds
 *   OzoneCityFx.create(gl)          → { jet(x, y, z, ground), sparks(x, y, z), emitters(list), draw(view) }
 * Colours are written as the city's shader writes them, lit by its own scene light (islandflight.js sceneLight). */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCityFx = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), G = 9.81;

  /* ------------------------------------------------------------------------------------------------- the birds */
  const KIND = {
    pigeon: { size: .17, tone: [[.46, .48, .53], [.38, .4, .45], [.72, .7, .68], [.52, .42, .36]], speed: 9, flap: 26 },
    gull: { size: .3, tone: [[.93, .94, .94], [.86, .87, .88]], speed: 9.5, flap: 11 },
    crow: { size: .24, tone: [[.035, .035, .045]], speed: 9, flap: 17 },
  };
  /** The air over a city. world: { ground(x, z), blocked(x, z, r), spots(x, z) → [[x, z]] where pigeons gather near there,
   *  poles(x, z) → [[x, y, z, key]] to perch on, water(x, z) → [x, z] where gulls keep to, or null }. */
  function flock(world, rnd = Math.random) {
    const birds = [], groups = []; let looked = -9, now = 0;
    const add = (kind, group, p, state) => { const K = KIND[kind], b = { kind, group, p: p.slice(), v: [0, 0, 0], h: rnd() * TAU, state, t: rnd() * 5, phase: rnd() * TAU, open: state === 'fly' ? 1 : 0, dip: 0, bank: 0, size: K.size * (.9 + .25 * rnd()), tone: K.tone[Math.floor(rnd() * K.tone.length)], u: rnd() }; birds.push(b); group.birds.push(b); return b; };
    const drop = (g) => { for (const b of g.birds) birds.splice(birds.indexOf(b), 1); groups.splice(groups.indexOf(g), 1); };
    function settle(g, at) { g.at = at; g.up = 0; for (const b of g.birds) { const a = rnd() * TAU, r = .5 + 2.6 * Math.sqrt(rnd()); b.spot = [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r]; } }
    function look(eye) { // who is about: a few flocks near the viewer, those far behind let go
      for (const g of groups.slice()) if (Math.hypot(g.at[0] - eye[0], g.at[1] - eye[2]) > (g.kind === 'gull' ? 420 : 190)) drop(g);
      const have = (k) => groups.filter((g) => g.kind === k).length;
      if (have('pigeon') < 4) { const s = world.spots(eye[0], eye[2]).filter((q) => { const d = Math.hypot(q[0] - eye[0], q[1] - eye[2]); return d > 14 && d < 130 && !groups.some((g) => Math.hypot(g.at[0] - q[0], g.at[1] - q[1]) < 28); }); if (s.length) { const at = s[Math.floor(rnd() * s.length)], g = { kind: 'pigeon', at, birds: [], up: 0 }; groups.push(g); for (let i = 5 + Math.floor(rnd() * 8); i--;) add('pigeon', g, [0, 0, 0], 'ground'); settle(g, at); for (const b of g.birds) b.p = [b.spot[0], world.ground(...b.spot), b.spot[1]]; } }
      if (!have('gull')) { const w = world.water(eye[0], eye[2]); if (w) { const g = { kind: 'gull', at: w, birds: [], up: 1, high: 18 + 16 * rnd() }; groups.push(g); for (let i = 6 + Math.floor(rnd() * 7); i--;) { const a = rnd() * TAU, r = 14 + 26 * rnd(), x = w[0] + Math.cos(a) * r, z = w[1] + Math.sin(a) * r; add('gull', g, [x, world.ground(w[0], w[1]) + g.high + 8 * rnd(), z], 'fly'); } } }
      if (have('crow') < 2) { const s = world.poles(eye[0], eye[2]).filter((q) => { const d = Math.hypot(q[0] - eye[0], q[2] - eye[2]); return d > 18 && d < 120 && !birds.some((b) => b.kind === 'crow' && b.pole === q[3]); }); if (s.length) { const q = s[Math.floor(rnd() * s.length)], g = { kind: 'crow', at: [q[0], q[2]], birds: [], up: 0 }; groups.push(g); for (let i = 1 + Math.floor(rnd() * 3); i--;) { const b = add('crow', g, [q[0], q[1], q[2]], 'perch'); b.pole = q[3]; b.seat = [q[0] + (i - 1) * .55 * (q[4] || 0), q[1], q[2] + (i - 1) * .55 * (q[5] == null ? 1 : q[5])]; b.p = b.seat.slice(); } } }
    }
    const steer = (b, to, dt, speed, hard) => { const d = [to[0] - b.p[0], to[1] - b.p[1], to[2] - b.p[2]], l = Math.hypot(...d) || 1, want = Math.min(speed, l * 1.6); for (let k = 0; k < 3; k++) b.v[k] += clamp(d[k] / l * want - b.v[k], -hard * dt, hard * dt); for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * dt; const f = Math.hypot(b.v[0], b.v[2]); if (f > .4) { const h = Math.atan2(b.v[2], b.v[0]), t = Math.atan2(Math.sin(h - b.h), Math.cos(h - b.h)); b.h += t * Math.min(1, dt * 6); b.bank += (clamp(t * 1.6, -.9, .9) - b.bank) * Math.min(1, dt * 4); } return l; };
    /** eye: [x, y, z]; noise: how far off they mind it (m): a walker little, a car more, a crash most. */
    function update(dt, eye, noise = 5) {
      dt = clamp(dt, 0, .1); now += dt; if (now - looked > .7) { looked = now; look(eye); }
      for (const g of groups) {
        const near = Math.min(...g.birds.map((b) => Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) + Math.max(0, eye[1] - b.p[1] - 6)));
        if (g.kind !== 'gull' && !g.up && near < noise) { g.up = 9 + 11 * rnd(); g.r = 9 + 9 * rnd(); g.high = 9 + 8 * rnd(); g.turn = rnd() < .5 ? 1 : -1; for (const b of g.birds) { b.wait = rnd() * .35 * (g.kind === 'crow' ? 2 : 1); b.pole = null; } }
        if (g.up && g.kind !== 'gull') { g.up -= dt; if (g.up <= 0) { // down again, somewhere quieter
          const far = (x, z) => Math.hypot(x - eye[0], z - eye[2]) > noise + 9;
          if (g.kind === 'pigeon') { const s = world.spots(g.at[0], g.at[1]).filter((q) => far(q[0], q[1])); if (s.length) settle(g, s[Math.floor(rnd() * s.length)]); else g.up = 5; }
          else { const s = world.poles(g.at[0], g.at[1]).filter((q) => far(q[0], q[2])); if (s.length) { const q = s[Math.floor(rnd() * s.length)]; g.at = [q[0], q[2]]; g.up = 0; g.birds.forEach((b, i) => { b.pole = q[3]; b.seat = [q[0] + (i - 1) * .55 * (q[4] || 0), q[1], q[2] + (i - 1) * .55 * (q[5] == null ? 1 : q[5])]; }); } else g.up = 6; }
        } }
      }
      for (const b of birds) {
        const g = b.group, K = KIND[b.kind]; b.t += dt; b.dip *= Math.exp(-9 * dt);
        if (g.up && !(b.wait > 0)) {
          if (b.state !== 'fly') { b.state = 'fly'; const dx = b.p[0] - eye[0], dz = b.p[2] - eye[2], l = Math.hypot(dx, dz) || 1; b.v = [dx / l * 3 + rnd() - .5, 4 + 2 * rnd(), dz / l * 3 + rnd() - .5]; b.t = 0; }
          const R = b.kind === 'gull' ? 16 + 22 * b.u : g.r * (.7 + .6 * b.u), a = (b.kind === 'gull' ? .32 : .62) * now * (g.turn || 1) + b.u * (b.kind === 'gull' ? TAU : 1.3), y = world.ground(g.at[0], g.at[1]) + (g.high || 12) + 4 * Math.sin(b.u * 40 + now * .5);
          steer(b, [g.at[0] + Math.cos(a) * R, y, g.at[1] + Math.sin(a) * R], dt, K.speed * (b.t < 1.5 ? 1.25 : 1), 13); b.open += (1 - b.open) * Math.min(1, dt * 12);
          b.beat = b.kind === 'gull' ? clamp(1.4 * Math.sin(now * .45 + b.u * 30) + .35 + b.v[1] * .3, .08, 1) : 1; b.phase += dt * K.flap * (.55 + .45 * b.beat);
        } else if (b.wait > 0) b.wait -= dt;
        else if (b.state === 'fly') { // coming in to land
          const to = b.kind === 'crow' ? b.seat : [b.spot[0], world.ground(b.spot[0], b.spot[1]), b.spot[1]], d = Math.hypot(to[0] - b.p[0], to[2] - b.p[2]), l = steer(b, [to[0], to[1] + Math.min(9, d * .3), to[2]], dt, K.speed, 16); b.beat = 1; b.phase += dt * K.flap; if (l < .25) { b.state = b.kind === 'crow' ? 'perch' : 'ground'; b.p = to.slice(); b.v = [0, 0, 0]; b.bank = 0; }
        } else {
          b.open *= Math.exp(-10 * dt); b.beat = 0; if (b.t > (b.next || 1)) { b.t = 0; b.next = .5 + 2.6 * rnd(); if (b.state === 'ground') { if (rnd() < .55) b.dip = 1; else { const a = rnd() * TAU, r = .6 + 2.6 * rnd(); b.go = [g.at[0] + Math.cos(a) * r, g.at[1] + Math.sin(a) * r]; } } else if (rnd() < .5) b.h += (rnd() - .5) * 1.4; }
          if (b.state === 'ground' && b.go) { const dx = b.go[0] - b.p[0], dz = b.go[1] - b.p[2], l = Math.hypot(dx, dz); if (l < .1) b.go = null; else { const h = Math.atan2(dz, dx); b.h += Math.atan2(Math.sin(h - b.h), Math.cos(h - b.h)) * Math.min(1, dt * 7); const s = Math.min(l, .42 * dt); b.p[0] += dx / l * s; b.p[2] += dz / l * s; b.p[1] = world.ground(b.p[0], b.p[2]); } }
        }
      }
    }
    return { birds, groups, update };
  }
  /** One bird: [x ahead, y up, z right, normal 3, wing (0 the body, ±1 the inner wing, ±2 the outer), tone]. */
  function birdMesh() {
    const V = [], tri = (a, b, c, wing, tone) => { const u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); [a, b, c].forEach((p, i) => V.push(...p, ...n, Array.isArray(wing) ? wing[i] : wing, tone)); };
    const rings = [[-.62, .02, .02], [-.4, .02, .13], [-.05, 0, .25], [.3, .03, .22], [.52, .13, .13], [.66, .22, .135], [.8, .24, .1], [.88, .23, .02]], n = 7, at = (r, i) => { const a = i / n * TAU; return [r[0], r[1] + Math.cos(a) * r[2], Math.sin(a) * r[2] * .92]; };
    for (let q = 1; q < rings.length; q++) for (let i = 0; i < n; i++) { const t = q > 4 ? 1.12 : i < 2 || i > 5 ? .92 : 1.05, a = at(rings[q - 1], i), b = at(rings[q], i), c = at(rings[q], i + 1), d = at(rings[q - 1], i + 1); tri(a, b, c, 0, t); tri(a, c, d, 0, t); }
    tri([.86, .27, 0], [1.02, .2, 0], [.86, .19, .035], 0, -1); tri([.86, .27, 0], [.86, .19, -.035], [1.02, .2, 0], 0, -1);
    tri([-.5, .03, -.06], [-.5, .03, .06], [-1.02, .02, .15], 0, .8); tri([-.5, .03, -.06], [-1.02, .02, .15], [-1.02, .02, -.15], 0, .8);
    for (const s of [-1, 1]) { const A = [.34, .12, s * .16], B = [-.22, .1, s * .16], C = [.4, .14, s * .85], D = [-.24, .12, s * .85], E = [-.02, .13, s * 1.75]; tri(A, B, C, [s, s, s], .95); tri(C, B, D, [s, s, s], .95); tri(C, D, E, [2 * s, 2 * s, 2 * s], .78); }
    return new Float32Array(V);
  }

  /* --------------------------------------------------------------------------------------------------- drawing */
  // uWhat: 0 water and its splashes, 1 smoke or steam, 2 flame, 3 sparks, 4 the pool on the ground, 5 birds.
  const VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;layout(location=2) in vec3 aPos;layout(location=3) in vec4 aDir;layout(location=4) in vec3 aTone;layout(location=5) in vec4 aMove;layout(location=6) in float aShade;
uniform mat4 uVP;uniform vec3 uEye,uAt;uniform float uT,uAge,uSize,uAspect;uniform int uWhat;uniform vec2 uWind;
out vec2 vQ;out vec4 vC;out vec3 vN,vRel;
void main(){
  vN=vec3(0.,1.,0.);vQ=vec2(0.);vC=vec4(1.);
  if(uWhat==4){vec3 r=aA.xyz-uEye;gl_Position=uVP*vec4(r*(1.-min(.02,.05/max(length(r),1.))),1.);vQ=aB.xy;vC=vec4(aB.z);vRel=r;return;}
  if(uWhat==5){
    // aA the place and heading, aB phase, open, beat, size; aMove dip, bank, climb.
    float w=aDir.w,s=sign(w),k=abs(w),open=aB.y,beat=sin(aB.x)*aB.z;vec3 q=aPos,n=aDir.xyz;
    if(k>.5){ // the wing about the shoulder, its outer half about the wrist, a beat behind; folded along the body at rest
      float z=abs(q.z)-.16,in_=min(z,.69),out_=max(z-.69,0.),a=(.14+.85*beat)*open,b=a*.4+.75*sin(aB.x-.9)*aB.z*open-.22;
      vec2 e=vec2(cos(a),sin(a))*in_+vec2(cos(b),sin(b))*out_;vec3 spread=vec3(q.x-.18*out_,q.y+e.y,s*(.16+e.x)),fold=vec3(q.x*.55-.5*z,.12-.1*z,s*(.235-.03*z));
      q=mix(fold,spread,open);n=normalize(vec3(0.,cos(a),-s*sin(a)));
    }
    float dip=aMove.x*1.1,c=cos(-dip),d=sin(-dip);if(k<.5)q.xy=vec2(q.x*c-q.y*d,q.x*d+q.y*c);
    c=cos(aMove.y);d=sin(aMove.y);q.yz=vec2(q.y*c-q.z*d,q.y*d+q.z*c);n.yz=vec2(n.y*c-n.z*d,n.y*d+n.z*c);
    c=cos(aMove.z);d=sin(aMove.z);q.xy=vec2(q.x*c-q.y*d,q.x*d+q.y*c);
    c=cos(aA.w);d=sin(aA.w);q=vec3(q.x*c-q.z*d,q.y,q.x*d+q.z*c);n=vec3(n.x*c-n.z*d,n.y,n.x*d+n.z*c);
    vRel=aA.xyz+vec3(0.,.24*aB.w*(1.-open),0.)+q*aB.w-uEye;vN=n;vC=vec4(aShade<0.?vec3(-1.):aTone*aShade*(k>1.5?.8:1.),1.);gl_Position=uVP*vec4(vRel,1.);return;
  }
  vec2 k=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1.,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.);vQ=k;
  vec4 r=aA;vec3 p,v=vec3(0.);float size,ang=r.x*6.2831853;vec2 dir=vec2(cos(ang),sin(ang));
  if(uWhat==0){
    bool up=r.y>.3;float L=up?2.75:.55,t=mod(uT+r.z*L,L),f=t/L,push=uSize*(.82+.18*sin(uT*7.+r.x*3.));if(uAge<t){gl_Position=vec4(0.,0.,2.,1.);return;}
    if(up){vec3 u=vec3(dir*(.15+1.15*r.w*r.w),11.6*push*(.78+.24*fract(r.w*7.3))).xzy;v=u-vec3(0.,9.81*t,0.);p=u*t-vec3(0.,4.905*t*t,0.);p.xz+=uWind*t*t*.18;size=.034+.05*f+.10*f*r.w*r.w;vC.a=(.5-.34*f)*smoothstep(0.,.03,t)*(1.-.55*r.w*f);if(p.y<-.1){gl_Position=vec4(0.,0.,2.,1.);return;}}
    else{float R=(.4+2.9*sqrt(r.w))*min(1.,uAge*.4);p=vec3(dir.x*R,.02,dir.y*R)+vec3(dir.x*.5*t,2.1*t-4.9*t*t,dir.y*.5*t);v=vec3(0.,1.,0.);size=.022+.03*f;vC.a=.42*(1.-f)*step(1.7,uAge);p.xz+=uWind*.5;}
    vC.rgb=mix(vec3(.80,.88,.94),vec3(.97,.99,1.),fract(r.w*11.));
  }else if(uWhat==1){
    float L=(5.+3.*r.w)*sqrt(uSize),t=mod(uT*1.+r.z*L,L),f=t/L;float rise=(1.15-.35*f)*sqrt(uSize)*1.2;p=vec3(dir.x*.12*uSize,rise*t,dir.y*.12*uSize)+vec3(uWind.x,0.,uWind.y)*t*(.35+.5*f)+vec3(sin(t*1.1+ang),0.,cos(t*.9+ang))*.16*t*sqrt(uSize)*.5;size=(.16+.95*f)*uSize;vC.a=smoothstep(0.,.12,f)*(1.-f)*(1.-f);
  }else if(uWhat==2){
    float L=.35+.4*r.w,t=mod(uT+r.z*L,L),f=t/L;p=vec3(dir.x*.17*(1.-f*.8)*r.y,.05+1.25*t*(.7+.6*r.w),dir.y*.17*(1.-f*.8)*r.y);p.x+=.05*sin(uT*9.+ang);size=mix(.17,.03,f);vC=vec4(mix(vec3(1.5,.95,.35),vec3(1.2,.25,.05),f),.85*(1.-f));
  }else if(uWhat==6){
    float t=uAge-r.z*.14;if(t<0.||t>3.6){gl_Position=vec4(0.,0.,2.,1.);return;}vec3 u=vec3(dir*(.35+2.3*r.y),.4+2.5*fract(r.w*5.)).xzy;float tl=(u.y+sqrt(u.y*u.y+19.62*uSize))/9.81,tt=min(t,tl);p=u*tt-vec3(0.,4.905*tt*tt-.012,0.);size=.011+.017*fract(r.w*9.);vC=vec4(vec3(.62,.74,.76)*(.55+.9*fract(r.x*31.+tt*7.)),1.-smoothstep(2.6,3.6,t));
  }else{
    float L=.5+.7*r.w,t=uAge-r.z*2.6;if(t<0.||t>L||fract(sin(r.z*91.)*7.)>1.-uAge*.25){gl_Position=vec4(0.,0.,2.,1.);return;}vec3 u=vec3(dir*(1.+3.2*r.y),1.+4.*fract(r.w*5.)).xzy;v=u-vec3(0.,9.81*t,0.);p=u*t-vec3(0.,4.905*t*t,0.);size=.018;vC=vec4(mix(vec3(2.,1.9,1.6),vec3(2.,.8,.2),t/L),1.-t/L);
  }
  vRel=uAt+p-uEye;vec4 c=uVP*vec4(vRel,1.);
  vec2 axis=vec2(0.,1.);float len=1.;if(uWhat==0||uWhat==3){vec4 e=uVP*vec4(vRel+v*.03,1.);vec2 m=(e.xy/max(e.w,.01)-c.xy/max(c.w,.01))*vec2(uAspect,1.);float l=length(m);if(l>1e-5&&c.w>.1){axis=m/l;len=clamp(l*c.w/(size*2.9)*(uWhat==3?1.4:1.6),1.,uWhat==3?9.:7.);}}
  vec2 o=(vec2(axis.y,-axis.x)*k.x+axis*k.y*len)*size*1.45;c.xy+=vec2(o.x/uAspect,o.y);gl_Position=c;
}`;
  const FS = `#version 300 es
precision highp float;precision highp int;
in vec2 vQ;in vec4 vC;in vec3 vN,vRel;uniform vec3 uLight,uSun,uHaze,uTint,uGlow;uniform int uWhat;uniform float uAge,uT;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
  if(uWhat==5){float d=length(vRel);vec3 n=normalize(vN);float s=abs(dot(n,uSun))*.5+.5*max(n.y,0.);vec3 c=(vC.r<0.?vec3(.85,.6,.2):vC.rgb)*uLight*(.42+.62*s);o=vec4(mix(c,uHaze,smoothstep(150.,900.,d)*.6),1.);return;}
  if(uWhat==4){ // the pool: dark wet ground, a film of sky, rings where the drops fall
    float r=length(vQ),R=min(1.,.12+uAge*.045),n=ns(vQ*3.1)*.34+ns(vQ*9.)*.12;float a=smoothstep(R,R-.12,r+n*R*.8);if(a<=.01)discard;
    vec3 V=normalize(-vRel);float f=pow(1.-max(V.y,0.),3.);vec2 c=floor(vQ*13.),q=fract(vQ*13.)-.5;float t=fract(uT*1.7+h(c)),w=smoothstep(.07,0.,abs(length(q)-t*.5))*(1.-t);
    o=vec4(mix(vec3(.05,.055,.06)*uLight,uHaze,clamp(.1+.75*f,0.,.9))+w*.16*uLight,a*(.5+.32*f));return;}
  float r=length(vQ);if(r>1.)discard;
  if(uWhat==0){float a=vC.a*(1.-r)*(1.-r)*2.1;o=vec4(vC.rgb*uLight*(.86+.35*max(uSun.y,0.)),a);return;}
  if(uWhat==1){float a=(1.-r)*(1.-r)*vC.a;o=vec4(uTint*uLight*(.8+.25*vQ.y*.5)+uGlow*(1.-vC.a),clamp(a*uAge,0.,1.));return;}
  if(uWhat==6){o=vec4(vC.rgb*uLight*1.25,vC.a*step(r,.8));return;}
  o=vec4(vC.rgb*(uWhat==2?1.:1.2),vC.a*(1.-r*r));
}`;
  function create(gl) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    const U = {}; for (const k of ['uVP', 'uEye', 'uAt', 'uT', 'uAge', 'uSize', 'uAspect', 'uWhat', 'uWind', 'uLight', 'uSun', 'uHaze', 'uTint', 'uGlow']) U[k] = gl.getUniformLocation(p, k);
    const vao = () => { const v = gl.createVertexArray(); gl.bindVertexArray(v); return v; }, buf = (data, use) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); return b; }, at = (l, n, st, off, div) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st * 4, off * 4); gl.vertexAttribDivisor(l, div || 0); };
    const DROPS = 2600, seeds = new Float32Array(DROPS * 4); let k = 7; for (let i = 0; i < seeds.length; i++) { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; seeds[i] = k / 4294967296; }
    const drops = vao(); buf(seeds); at(0, 4, 4, 0, 1);
    const body = birdMesh(), wings = vao(); buf(body); at(2, 3, 8, 0); at(3, 4, 8, 3); at(6, 1, 8, 7); const flockB = buf(new Float32Array(15), gl.DYNAMIC_DRAW); at(0, 4, 15, 0, 1); at(1, 4, 15, 4, 1); at(4, 3, 15, 8, 1); at(5, 4, 15, 11, 1); gl.bindVertexArray(null);
    const jets = [], arcs = []; let fixed = [], extra = [];
    function pool(x, y, z, ground) { const V = [], I = [], N = 24, R = 6; for (let r = 0; r <= 4; r++) for (let i = 0; i < N; i++) { const a = i / N * TAU, q = r / 4, px = x + Math.cos(a) * q * R, pz = z + Math.sin(a) * q * R; V.push(px, (ground ? ground(px, pz) : y) + .025, pz, 0, Math.cos(a) * q, Math.sin(a) * q, 1, 0); } for (let r = 0; r < 4; r++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = r * N + i, b = r * N + j; I.push(a, b, a + N, b, b + N, a + N); }
      const v = vao(), b = buf(new Float32Array(V)); at(0, 4, 8, 0); at(1, 4, 8, 4); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); return { v, b, ib, n: I.length }; }
    const free = (q) => { gl.deleteVertexArray(q.pool.v); gl.deleteBuffer(q.pool.b); gl.deleteBuffer(q.pool.ib); };
    const api = {
      jets,
      /** A main broken open at (x, y, z). It runs until the water is shut off, some minutes on; at most five at once. */
      jet(x, y, z, ground) { if (gl.isContextLost()) return; jets.push({ x, y, z, t: 0, pool: pool(x, y, z, ground) }); while (jets.length > 5) free(jets.shift()); },
      sparks(x, y, z) { arcs.push({ x, y, z, t: 0 }); if (arcs.length > 6) arcs.shift(); },
      /** (4.7) A window broken at (x, y, z), `high` above the ground: its glass flies, falls and lies a moment. */
      glass(x, y, z, high) { arcs.push({ x, y, z, t: 0, glass: Math.max(.05, high || 1) }); if (arcs.length > 8) arcs.shift(); },
      /** (4.7) More to draw than the emitters the street has: smoke and steam from what has been hit (islandflight.js). */
      also(list) { extra = list; },
      /** Fires, steam and plumes to draw now: [{ kind: fire | steam | plume | cloud, x, y, z, size }]. */
      emitters(list) { fixed = list; },
      update(dt) { for (const L of [jets, arcs]) for (let i = L.length - 1; i >= 0; i--) { L[i].t += dt; if (L[i].t > (L === jets ? 420 : 4)) { if (L === jets) free(L[i]); L.splice(i, 1); } } },
      /** V: { VP (takes places less the eye to the screen), eye, time, aspect, light, sun, haze, night, wind, birds } */
      draw(V) {
        const birds = V.birds || []; if (!jets.length && !arcs.length && !fixed.length && !extra.length && !birds.length) return false;
        gl.useProgram(p); gl.uniformMatrix4fv(U.uVP, false, V.VP); gl.uniform3fv(U.uEye, V.eye); gl.uniform1f(U.uT, V.time % 3600); gl.uniform1f(U.uAspect, V.aspect); gl.uniform3fv(U.uLight, V.light); gl.uniform3fv(U.uSun, V.sun); gl.uniform3fv(U.uHaze, V.haze); gl.uniform2fv(U.uWind, V.wind || [.5, .25]);
        const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.CULL_FACE); let drawn = 0;
        if (birds.length) {
          const D = new Float32Array(birds.length * 15); birds.forEach((b, i) => D.set([b.p[0], b.p[1], b.p[2], b.h, b.phase, b.open, b.beat || 0, b.size, b.tone[0], b.tone[1], b.tone[2], b.dip, b.bank * b.open, b.open * clamp(Math.atan2(b.v[1], Math.hypot(b.v[0], b.v[2]) + .5), -.7, .8), 0], i * 15));
          gl.bindVertexArray(wings); gl.bindBuffer(gl.ARRAY_BUFFER, flockB); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); gl.uniform1i(U.uWhat, 5); gl.drawArraysInstanced(gl.TRIANGLES, 0, body.length / 8, birds.length); drawn += birds.length;
        }
        gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        const far = (q) => Math.hypot(q.x - V.eye[0], q.y - V.eye[1], q.z - V.eye[2]);
        for (const q of jets) if (far(q) < 260) { gl.uniform1i(U.uWhat, 4); gl.uniform1f(U.uAge, q.t); gl.bindVertexArray(q.pool.v); gl.drawElements(gl.TRIANGLES, q.pool.n, gl.UNSIGNED_SHORT, 0); }
        gl.bindVertexArray(drops); const puff = (q, what, age, size, n) => { gl.uniform1i(U.uWhat, what); gl.uniform3f(U.uAt, q.x, q.y, q.z); gl.uniform1f(U.uAge, age); gl.uniform1f(U.uSize, size); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); drawn += n; };
        const tint = (r, g, b, k = 0) => { gl.uniform3f(U.uTint, r, g, b); gl.uniform3f(U.uGlow, k, k * .45, k * .12); };
        for (const q of (extra.length ? fixed.concat(extra) : fixed).map((e) => [far(e), e]).sort((a, b) => b[0] - a[0])) { const e = q[1], d = q[0];
          if (e.kind === 'wreck') { if (d < 150) { const k = e.k || 1; tint(.9, .92, .95); puff(e, 1, .34 * k, .75, 22); if (e.oil) { tint(.2, .2, .21); puff(e, 1, .4 * k, .9, 18); } } } else if (e.kind === 'plume') { tint(.72, .72, .74); puff(e, 1, .5, 7, 70); } else if (e.kind === 'cloud') { tint(.97, .98, 1); puff(e, 1, .55, 11, 80); } else if (e.kind === 'steam') { if (d < 150) { tint(.95, .97, 1); puff(e, 1, .3, .8, 26); } } else if (d < 170) { tint(.3, .29, .28, .1 * V.night); puff({ x: e.x, y: e.y + .5, z: e.z }, 1, .5, .8, 34); puff(e, 2, 1, 1, 60); } }
        for (const q of jets) { const d = far(q); if (d < 260) puff(q, 0, q.t, Math.min(1, .35 + q.t * .9) * clamp((420 - q.t) / 60, .12, 1), d < 70 ? DROPS : 700); tint(.9, .95, 1); if (q.t > 1.2) { puff({ x: q.x, y: q.y + 4.4, z: q.z }, 1, .2 * Math.min(1, q.t - 1.2), 1.7, 22); puff({ x: q.x, y: q.y + .1, z: q.z }, 1, .16 * Math.min(1, q.t - 1.2), 1.5, 16); } }
        for (const q of arcs) if (q.glass) puff(q, 6, q.t, q.glass, 220); else puff(q, 3, q.t, 1, 160);
        gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); if (cull) gl.enable(gl.CULL_FACE); gl.bindVertexArray(null); api.drawn = drawn; return true;
      },
    };
    return api;
  }
  return { flock, birdMesh, create, KIND, G };
});
