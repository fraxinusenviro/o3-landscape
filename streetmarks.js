/* OZONE LANDSCAPE — street marks (3.5): what lies in and on the road of a city, close to: catch basins and the slot in the kerb over them, the water that
 * runs to them along the gutter and stands where it cannot, puddles, potholes, patches old and new, sealed cracks, covers of iron, plates over a trench, oil,
 * the sprayed marks of whoever is to dig there next, leaves the rain left, and the black lines of a hard stop.
 *
 *   OzoneStreetMarks.of(D, link, { height(x, z), seed }) → [{ kind, s, o, l, w, turn, seed, a, dir }]   kind: KIND.…; s along the street and o across it (right +), its
 *       middle; l and w half its length along the street and half its width; turn: radians off the street's own line; a: how much of it (0..1); dir: ±1, which way it flows; side: ±1, the kerb it is at
 *   OzoneStreetMarks.mesh(q, along, y, put)  one of them as triangles of STRIDE floats, on the ground: place 3; u, v (−1..1), kind; w, l, seed; street's line x, z; a; dir
 *   OzoneStreetMarks.GLSL                    vec4 streetMark(kind, m, half, seed, dir2, a, p, view, fp, sun, clock, inout n, out wet): a colour (as the eye sees it) and how much of it covers what is under it
 *
 * They are drawn over the road, blended into it (islandflight.js, kind 14), by the road's own light and shadow. Each is worked out from the street alone, as in
 * roaddetail.js: the same for the same city, in whatever order it is asked. Nothing here is met by a wheel. No DOM, tested in test/streetmarks.test.js. */
(function (root, factory) { const node = typeof module === 'object' && module.exports, M = factory(node ? require('./roaddetail') : root.OzoneRoadDetail); if (node) module.exports = M; else root.OzoneStreetMarks = M; })(typeof self !== 'undefined' ? self : this, function (DT) {
  'use strict';
  const STRIDE = 13, KIND = { puddle: 1, flow: 2, pothole: 3, patch: 4, basin: 5, manhole: 6, cover: 7, tar: 8, oil: 9, spray: 10, leaves: 11, skid: 12, plate: 13, inlet: 14, trench: 15 };
  const ORDER = ['patch', 'skid', 'oil', 'tar', 'spray', 'leaves', 'pothole', 'manhole', 'cover', 'basin', 'flow', 'puddle', 'plate', 'trench', 'inlet'];
  const BASIN = 34; // metres from one catch basin to the next

  function of(D, l, o = {}) {
    const { height = () => 0, seed = 1 } = o, out = []; if (l.surface !== 'paved' || l.level || l.kind === 'raceway' || l.half < 2.6) return out;
    const R = (n, k = 0, j = 0) => DT.draw(seed, l.id, 'mark', n, k * 7 + j), A = D.arm(l.id, 0), B = D.arm(l.id, 1), s0 = A && A.line != null ? A.line + 1 : A && A.tight ? A.cross + 1 : 1.5, s1 = l.len - (B && B.line != null ? B.line + 1 : B && B.tight ? B.cross + 1 : 1.5), bay = (side, s) => (D.bayOf ? D.bayOf(l.id, side, s) : 0), H = (s, e) => { const [x, z, dx, dz] = DT.at(l, s); return height(x - dz * e, z + dx * e); };
    const put = (kind, s, e, hl, hw, more = {}) => { if (s - hl > .4 && s + hl < l.len - .4) out.push({ kind: KIND[kind], s, o: e, l: hl, w: hw, turn: 0, seed: R('seed', out.length), a: 1, dir: 1, ...more }); };
    const age = .35 + .65 * R('age'), shut = (s) => D.zones && D.zones.some((q) => q.link === l.id && s > q.a * l.len - 2 && s < q.b * l.len + 2), edge = (side) => (l.half - .24) * side, room = s1 - s0; if (room < 8) return out;

    // CATCH BASINS, a pair of them every so often, at the lowest place near by; and what runs to each along the gutter from up the street.
    for (const side of [1, -1]) for (let k = 0, m = Math.max(1, Math.round(room / BASIN)); k < m; k++) {
      let s = s0 + (k + .5) * room / m, low = Infinity, at = s; for (let q = s - 7; q <= s + 7; q += 1.75) if (q > s0 + 1 && q < s1 - 1 && !bay(side, q) && !bay(side, q - 1) && !bay(side, q + 1)) { const y = H(q, edge(side)); if (y < low - .002) { low = y; at = q; } }
      if (low === Infinity) continue; s = at; const id = k * 2 + (side > 0 ? 1 : 0), clogged = R('clogged', id) < .22 * age + .06; put('basin', s, edge(side) - .04 * side, .42, .27); if (D.gap && l.kind === 'street') put('inlet', s, l.half * side, .6, .07, { side });
      for (const way of [1, -1]) { // from the upstream side only, and as far as it is all one gutter
        const up = H(s + way * 6, edge(side)) - H(s, edge(side)); if (up < .02 || R('runs', id, way + 1) > .62) continue; let far = 0; while (far < 24 && !bay(side, s + way * (far + 2)) && s + way * (far + 2) > s0 && s + way * (far + 2) < s1 && H(s + way * (far + 2), edge(side)) >= H(s + way * far, edge(side)) - .01) far += 2; if (far > 4) put('flow', s + way * (far / 2 + .3), (l.half - .27) * side, far / 2, .27, { dir: -way, a: .5 + .5 * R('much', id, way + 1), side });
      }
      if (clogged) put('puddle', s + (R('off', id) - .5) * 1.2, (l.half - .75) * side, 1.7 + 1.6 * R('l', id), .72, { a: .9, side }); if (R('leaf', id) < .6) put('leaves', s + (R('leafs', id) - .5) * 5, (l.half - .3) * side, 1.2 + 1.6 * R('leafl', id), .3, { side });
    }
    for (const side of [1, -1]) for (let k = 0, s = s0 + 5; s < s1 - 4; k++, s += 13) { // standing water, where the gutter goes down and up again
      const id = k * 2 + (side > 0 ? 1 : 0), t = s + 6 * R('pd', id); if (t > s1 - 3 || bay(side, t) || bay(side, t - 3) || bay(side, t + 3)) continue; const y = H(t, edge(side)), dip = Math.min(H(t - 5, edge(side)), H(t + 5, edge(side))) - y; if (R('pool', id) < (dip > .015 ? .75 : dip > -.02 ? .16 * age : .03)) put('puddle', t, (l.half - .62) * side, .9 + 2 * R('pl', id), .45 + .3 * R('pw', id), { a: .6 + .4 * R('pa', id), side });
    }
    // THE ROAD ITSELF: what has been dug up and filled in, what wants filling, and what has been put off.
    for (let k = 0, s = s0 + 2; s < s1 - 3; k++, s += 11) {
      const u = s + 8 * R('at', k), side = R('side', k) < .5 ? 1 : -1, lane = l.half * (.18 + .55 * R('lane', k)) * side; if (u > s1 - 3 || shut(u)) continue; const what = R('what', k);
      if (what < .3 * age) { const hl = .55 + 1.9 * R('hl', k) ** 2, hw = Math.min(.4 + .75 * R('hw', k), l.half - Math.abs(lane) - .5); if (hw > .3) put('patch', u, lane, hl, hw, { turn: (R('t', k) - .5) * .08, a: .45 + .55 * R('pa2', k) }); }
      else if (what < .3 * age + .08) put('patch', u, 0, .42, l.half - .55, { a: .4 + .5 * R('pa2', k) }); // a trench, from one side to the other
      else if (what < .3 * age + .08 + .17 * age) { const r = .28 + .42 * R('r', k) ** 1.5; put('pothole', u, lane, r * 1.25, r, { turn: R('t', k) * 3.1, a: .5 + .5 * R('deep', k) }); if (R('more', k) < .35) put('pothole', u + 1.1 + r, lane + .5 * (R('mo', k) - .5), r * .6, r * .55, { turn: R('t2', k) * 3, a: .4 }); }
      else if (what < .3 * age + .3) put('tar', u, lane, 1.6 + 2.6 * R('tl', k), 1 + .5 * R('tw', k), { turn: (R('t', k) - .5) * .5 });
      if (R('oil', k) < .3) put('oil', u + 3 * R('oo', k), (l.cls < 2 ? l.half * .3 + .6 : .95) * side, .35 + .5 * R('ol', k), .3 + .25 * R('ow', k), { turn: R('ot', k) * 3 });
      if (R('spray', k) < .09) put('spray', u + 1.5, lane * 1.15, .9, .62, { turn: R('st', k) < .5 ? 0 : 1.57 });
    }
    for (let k = 0, s = s0 + 9; s < s1 - 2; k++, s += 31 + Math.floor(R('mh', k) * 14)) put('manhole', s, l.half * .3 * (k % 2 ? 1 : -1), .37, .37); // sewers, one side and then the other
    for (let k = 0, s = s0 + 5; s < s1 - 2; k++, s += 23 + Math.floor(R('cv', k) * 21)) { const r = R('ct', k); put('cover', s, l.half * (.5 + .22 * R('co', k)) * (R('cs', k) < .5 ? 1 : -1), r < .5 ? .11 : .32, r < .5 ? .11 : .2, { a: r < .5 ? .2 : .8 }); }
    for (const [a, end] of [[A, 0], [B, 1]]) if (a && a.line != null && a.in && a.control === 'stop' && R('stop', end) < .5) { const s = end ? l.len - a.line - 5.5 : a.line + 5.5, o = l.half * .5 * (end ? 1 : -1); put('skid', s, o, 3.6, .95, { a: .35 + .5 * R('sk', end), dir: end ? 1 : -1 }); }
    if (l.half >= 4.4 && R('plate') < .16) { const s = s0 + room * (.25 + .5 * R('pls')), side = R('plside') < .5 ? 1 : -1; if (!shut(s)) put('plate', s, l.half * .42 * side, 1.25, .95, { turn: (R('plt') - .5) * .06 }); }
    for (const d of D.digs || []) if (d.link === l.id) put('trench', d.s, d.o, d.l, d.w, { a: d.wide ? 1 : .45, dir: d.side }); if ((D.digs || []).some((d) => d.link === l.id)) for (let i = out.length - 1; i >= 0; i--) { const q = out[i], d = D.digs.find((v) => v.link === l.id); if (q.kind !== KIND.trench && Math.abs(q.s - d.s) < q.l + d.l + .4 && Math.abs(q.o - d.o) < q.w + d.w + .3) out.splice(i, 1); }
    const rank = new Map(ORDER.map((k, i) => [KIND[k], i])); return out.sort((p, q) => rank.get(p.kind) - rank.get(q.kind));
  }
  /** One mark as it lies: laid on the ground in pieces no longer than 1.6 m. along(s) → [x, z, dx, dz]; y(x, z) the height of the road. */
  function mesh(q, along, y, put) {
    const c = Math.cos(q.turn), n = Math.sin(q.turn), nl = Math.max(1, Math.ceil(q.l / .8)), nw = Math.max(1, Math.ceil(q.w / .8)), straight = q.turn || q.l < 1.7 ? along(q.s) : null, lift = .034 + .0008 * ORDER.findIndex((k) => KIND[k] === q.kind);
    const V = (i, j) => { const u = i / nl * 2 - 1, v = j / nw * 2 - 1, a = u * q.l, b = v * q.w, f = straight || along(q.s + a), sa = straight ? a * c - b * n : 0, so = straight ? a * n + b * c : b, x = f[0] + f[2] * sa - f[3] * (q.o + so), z = f[1] + f[3] * sa + f[2] * (q.o + so), dx = f[2] * c - f[3] * n, dz = f[3] * c + f[2] * n; return [x, y(x, z) + lift, z, u, v, q.kind, q.l, q.w, q.seed, dx, dz, q.a, q.kind === KIND.flow ? q.dir * (q.side > 0 ? 1 : 2) : q.kind === KIND.puddle || q.kind === KIND.leaves ? q.side || 1 : q.dir]; };
    if (q.kind === KIND.inlet) { const f = along(q.s), k = Math.sign(q.o), o = q.o - .012 * k, g = (u, v) => { const x = f[0] + f[2] * u * q.l - f[3] * o, z = f[1] + f[3] * u * q.l + f[2] * o; return [x, y(x - f[3] * -.06 * k, z + f[2] * -.06 * k) + .068 + v * q.w, z, u, v, q.kind, q.l, q.w, q.seed, f[2], f[3], q.a, 1]; }, P = [g(-1, -1), g(1, -1), g(1, 1), g(-1, 1)]; for (const i of k > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) put(P[i]); return; }
    for (let i = 0; i < nl; i++) for (let j = 0; j < nw; j++) { const P = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)]; for (const k of [0, 1, 2, 0, 2, 3]) put(P[k]); }
  }

  /* The pictures. m is metres from the middle, along the street and across it; each fades by the footprint of a pixel (fp), so that far off it is only its own
   * grey. Water: a thin sheet, its edge where the ground's own unevenness comes up through it; the sky in it, the more the flatter it is looked at. */
  const GLSL = `
  float smF(vec2 q){return noise(q)*.55+noise(q*2.13+7.3)*.28+noise(q*4.7+1.9)*.17;}
  float smPit(vec2 m,vec2 h,float s,float a){float r=length(m/h)+(smF(m*2.6+s*91.)-.5)*.75+(noise(m*11.+s*31.)-.5)*.16;return (1.-smoothstep(.6,.8,r))*(.045+.075*a)*(.7+.5*noise(m*6.+s*7.));}
  vec4 streetMark(float k,vec2 m,vec2 h,float s,vec2 line,float a,float dir,vec3 p,vec3 view,float fp,float clock_,inout vec3 n,out float wet){
    wet=0.;vec2 e=h-abs(m);float in_=min(e.x,e.y),grain=noise(p.xz*90.)*mgVis(.02,fp)+.5*(1.-mgVis(.02,fp)),fine=mgVis(.05,fp);vec3 across=vec3(-line.y,0.,line.x),along_=vec3(line.x,0.,line.y);
    if(k<1.5){ // PUDDLE
      float side=sign(dir);float d=length(m/h)+(smF(p.xz*1.35+s*17.)-.5)*.9;d=mix(d,max(d*.8,abs(m.x)/h.x),.35);float dep=(1.-smoothstep(.45,.92,d))*a*smoothstep(0.,.14,min(e.x,h.y+m.y*side));if(dep<.01)return vec4(0.);
      vec2 g=vec2(noise(p.xz*9.+clock_*.7)-noise(p.xz*9.+vec2(1.3,0.)+clock_*.7),noise(p.xz*9.-clock_*.6)-noise(p.xz*9.+vec2(0.,1.3)-clock_*.6));n=normalize(vec3(g.x*.012,1.,g.y*.012));
      wet=smoothstep(.12,.42,dep);float rim=smoothstep(.0,.2,dep);vec3 mud=mix(vec3(.13,.125,.115),vec3(.2,.175,.13),smF(p.xz*2.+3.)*.7);return vec4(mix(vec3(.12),mud*(.75+.3*grain),wet),rim*mix(.5,.86,wet));
    }
    if(k<2.5){ // WATER GOING ALONG THE GUTTER
      float flow=dir>0.?1.:-1.,side=abs(dir)>1.5?-1.:1.;float ends=smoothstep(0.,2.4,h.x-m.x*flow*-1.)*smoothstep(0.,.35,h.x+m.x*flow*-1.);float t=clock_*.85,x=m.x*flow;
      float w=.55+.3*noise(vec2(x*.9-t*.25,s*9.))+.12*noise(vec2(x*4.-t*1.6,s));float d=1.-smoothstep(w*.72,w,abs(m.y/h.y-side*.3)*.85);d*=ends*a;if(d<.01)return vec4(0.);
      float r1=noise(vec2(x*7.-t*7.,m.y*30.)),r2=noise(vec2(x*13.-t*11.,m.y*44.+5.)),v1=noise(vec2(x*7.-t*7.,m.y*30.+1.2)),q1=noise(vec2(x*7.-t*7.+.8,m.y*30.));float rf=mgVis(.12,fp);
      n=normalize(vec3(0.,1.,0.)+(across*(v1-r1)*.32+along_*flow*(q1-r1)*.26+across*(r2-.5)*.1)*rf*d);wet=smoothstep(.1,.5,d);float foam=smoothstep(.5,.62,noise(vec2(x*5.-t*9.,m.y*70.))*noise(vec2(x*21.-t*13.,m.y*55.+3.))*1.6)*mgVis(.05,fp)*.3;
      return vec4(mix(vec3(.15,.145,.13),vec3(.62,.64,.62),foam),d*.78);
    }
    if(k<3.5){ // POTHOLE: looked into, not painted on
      vec3 V=-view;vec2 dirm=vec2(dot(V.xz,line),dot(V.xz,vec2(-line.y,line.x)));float cs=max(.12,view.y);dirm/=cs;float dep=0.,t=0.;vec2 q=m;
      if(fp<.02){float lo=0.,hi=0.;for(int i=0;i<9;i++){hi+=.0135;if(smPit(m+dirm*hi,h,s,a)<hi)break;lo=hi;}for(int i=0;i<4;i++){t=(lo+hi)*.5;if(smPit(m+dirm*t,h,s,a)<t)hi=t;else lo=t;}dep=lo;q=m+dirm*lo;}float here=smPit(m,h,s,a),D=smPit(q,h,s,a);if(here<.004&&dep<=0.)return vec4(0.);
      vec2 E=vec2(.015,0.);float gx=smPit(q+E,h,s,a)-smPit(q-E,h,s,a),gy=smPit(q+E.yx,h,s,a)-smPit(q-E.yx,h,s,a);n=normalize(vec3(0.,1.,0.)+(along_*gx+across*gy)*22.*fine);
      float bottom=smoothstep(.03,.07,D),st=noise(q*70.+s*7.);vec3 stone=mix(vec3(.24,.225,.205),vec3(.47,.44,.4),st)*(.7+.45*smoothstep(.2,.6,noise(q*29.)))*.86;vec3 c=mix(vec3(.17,.17,.172)*(.8+.4*grain),stone,bottom);
      float pool=step(.45,fract(s*7.31))*smoothstep(.055,.066,D);if(pool>.0){wet=pool*.9;n=normalize(mix(n,vec3(0.,1.,0.),pool*.97));c=mix(c,vec3(.17,.155,.125),pool*.8);}
      c*=1.-.45*smoothstep(.012,.05,D)*(1.-pool);float rim=smoothstep(.003,.012,here)*(1.-smoothstep(.012,.03,here));return vec4(c*(1.-.2*rim),smoothstep(.002,.009,max(here,dep*.4)));
    }
    if(k<4.5){ // A PATCH: newer tar, or older, its edge cut straight and sealed, gone down a little
      float wob=(noise(p.xz*1.7+s*5.)-.5)*.09+(noise(p.xz*8.)-.5)*.025;float inn=in_+wob;if(inn<0.)return vec4(0.);float seal=1.-smoothstep(.02,.055+fp*.5,abs(inn-.045));float cut=1.-smoothstep(.0,.012+fp,abs(inn-.012));
      float stones=smoothstep(.55,.82,noise(p.xz*62.+s*9.))*mgVis(.03,fp);vec3 c=mix(vec3(.105,.107,.112),vec3(.235,.235,.23),1.-a)*(.84+.32*smF(p.xz*1.1+s*3.))*(.9+.2*grain)+stones*.085;c=mix(c,vec3(.045,.046,.05),seal*.75*fine);c*=1.-.35*cut*fine;
      float crackle=abs(noise(p.xz*1.5+s*13.)-.5);c*=1.-.4*(1.-smoothstep(.0,.012+fp*.8,crackle))*step(a,.7)*mgVis(.3,fp);n=normalize(n+vec3(noise(p.xz*48.)-.5,0.,noise(p.zx*48.+3.)-.5)*.35*mgVis(.04,fp));return vec4(c,.93*smoothstep(0.,.02,inn));
    }
    if(k<5.5){ // THE GRATE OVER A CATCH BASIN
      float fr=smoothstep(0.,.004+fp,in_)*(1.-smoothstep(.045,.05+fp,in_));vec2 c2=m;float bar=abs(fract(c2.x/.062)-.5)*2.,slot=smoothstep(.36,.36+fp*22.+.05,bar)*(1.-smoothstep(h.y-.075,h.y-.065,abs(c2.y)))*step(.02,abs(c2.y));float vis=mgVis(.062,fp);slot=mix(.42,slot,vis)*step(.05,in_);
      vec3 iron=mix(vec3(.2,.19,.185),vec3(.26,.19,.145),smoothstep(.45,.75,smF(p.xz*6.+s)))*(.8+.4*grain);iron+=.1*fr;vec3 c=mix(iron,vec3(.012,.012,.014),slot);float junk=smoothstep(.62,.72,noise(p.xz*14.+s*50.))*.8;c=mix(c,vec3(.3,.22,.11)*(.6+.6*grain),junk*(1.-fr)*fine*.6);return vec4(c,1.);
    }
    if(k<6.5){ // A MANHOLE COVER, in its ring of newer tar
      float r=length(m);if(r>h.x)return vec4(0.);float ring=smoothstep(.31,.316,r),gap=(1.-smoothstep(.004,.008+fp,abs(r-.305)));float an=atan(m.y,m.x),type=fract(s*5.7);
      float pat=type<.4?step(.0,sin(m.x*92.)*sin(m.y*92.)):type<.75?step(.25,fract(r*17.))*step(.12,abs(fract(an/6.2832*(floor(r*17.)*4.+4.))-.5)):step(.3,abs(fract((m.x+m.y)*13.)-.5)+abs(fract((m.x-m.y)*13.)-.5));float key=step(length(abs(m)-vec2(.0,.24)),.022);
      pat=mix(.5,pat,mgVis(.05,fp));vec3 iron=mix(vec3(.25,.24,.235),vec3(.29,.22,.17),smoothstep(.5,.8,smF(p.xz*5.+s*3.))*.6)*(.68+.42*pat)*(.88+.24*grain);n=normalize(n+vec3(dFdx(pat),0.,dFdy(pat))*.0);
      vec3 c=mix(iron,vec3(.13,.13,.135)*(.8+.4*grain),ring);c=mix(c,vec3(.03),max(gap,key)*mgVis(.03,fp));return vec4(c,1.-smoothstep(h.x-.03,h.x,r+.02*noise(m*30.)));
    }
    if(k<7.5){ // the small covers: a valve's round one, a box's oblong one
      float d=a<.5?h.x-length(m):in_;if(d<0.)return vec4(0.);float fr=1.-smoothstep(.012,.016+fp,d);float pat=step(0.,sin((m.x+m.y)*110.))*.3;vec3 c=mix(vec3(.27,.26,.25),vec3(.3,.235,.185),smF(p.xz*7.+s*9.)*.6)*(.85+pat*mgVis(.05,fp))*(.85+.3*grain);if(a<.5)c=mix(c,vec3(.12,.3,.5),step(.5,fract(s*3.3))*.5);
      float mid=a>.5?1.-smoothstep(.003,.006+fp,abs(m.x)):0.;c=mix(c,vec3(.04),max(fr*.8,mid)*mgVis(.03,fp));return vec4(c,smoothstep(0.,.006,d));
    }
    if(k<8.5){ // TAR over the cracks: black snakes, shining
      vec2 q=m+.55*vec2(noise(m*.8+s*37.)-.5,noise(m*.8+s*53.+4.)-.5)*2.;float c1=abs(q.y-.35*sin(q.x*1.1+s*20.)),c2=abs(q.x-h.x*(fract(s*9.)-.5)-.3*sin(q.y*2.3+s*9.)),c3=abs(q.y+.4+.3*sin(q.x*1.7+s*31.));c2+=step(.0,-q.y*sign(fract(s*17.)-.5))*9.;c3+=step(q.x,h.x*(fract(s*23.)-.4))*9.;
      float w=.028+.022*noise(m*3.+s),d=min(c1,min(c2,c3));float A=1.-smoothstep(w,w+.008+fp*.7,d);A*=smoothstep(0.,.35,in_);n=normalize(vec3(0.,1.,0.)+across*(q.y>.0?.12:-.12)*(d/w)*fine);wet=A*.22;return vec4(vec3(.04,.041,.045)*(.9+.3*grain),A*.94);
    }
    if(k<9.5){float r=length(m/h)+(smF(m*4.+s*41.)-.5)*.9;float A=(1.-smoothstep(.35,.95,r));float drops=smoothstep(.75,.8,noise(m*13.+s*9.))*(1.-smoothstep(.7,1.05,length(m/h)));return vec4(vec3(.055,.052,.05),max(A*.55,drops*.6)*(.7+.3*noise(m*9.)));}
    if(k<10.5){ // whoever is to dig here: arrows, a line and a number, in one of the trades' colours
      float t=fract(s*13.7);vec3 c=t<.28?vec3(.95,.42,.1):t<.52?vec3(.93,.82,.12):t<.76?vec3(.12,.45,.86):vec3(.88,.12,.2);vec2 q=m+.03*vec2(noise(m*3.+s)-.5,noise(m*3.+5.)-.5);
      float ln=abs(q.y),A=1.-smoothstep(.022,.04,ln+step(.72,abs(q.x))*9.);float ah=abs(abs(q.y)-(.72-q.x)*.55);A=max(A,(1.-smoothstep(.02,.038,ah))*step(.5,q.x)*step(q.x,.72));vec2 g=q-vec2(-.35,.3);float z=max(abs(g.x)-.1,abs(g.y)-.14);A=max(A,(1.-smoothstep(.016,.034,abs(z)))*step(fract(s*3.),.7));
      vec2 g2=q-vec2(-.05,.3);A=max(A,(1.-smoothstep(.016,.034,abs(g2.x)))*step(abs(g2.y),.15));A*=.55+.6*noise(m*31.);A*=.5+.5*smoothstep(.2,.6,noise(p.xz*3.+s));return vec4(c*.9,clamp(A,0.,1.)*.78);
    }
    if(k<11.5){ // LEAVES AND GRIT along the kerb
      float side=dir>0.?1.:-1.;float bank=(1.-smoothstep(.3,1.,abs(m.x)/h.x+(noise(m*2.+s)-.5)*.6))*smoothstep(-1.,.7,m.y/h.y*side+(noise(m*5.+s*3.)-.5));vec2 g=m*vec2(17.,21.)+s*40.,i=floor(g),f=fract(g)-.5;float r=hash(i+3.),an=r*6.28;f=mat2(cos(an),-sin(an),sin(an),cos(an))*(f+.35*vec2(hash(i+9.)-.5,hash(i+17.)-.5));
      float leaf=1.-smoothstep(.36,.42,length(f*vec2(1.,1.9))+.15*abs(f.x));float have=step(1.-bank*.95,hash(i+31.));vec3 c=mix(mix(vec3(.42,.24,.08),vec3(.58,.41,.13),r),vec3(.25,.15,.08),step(.6,hash(i+5.)));c*=.8+.35*smoothstep(.0,.1,abs(f.y));float vis=mgVis(.05,fp);
      float grit=bank*.5*smoothstep(.35,.7,noise(p.xz*33.));vec3 dirt=vec3(.27,.235,.185)*(.8+.4*grain);float A=mix(bank*.5,leaf*have,vis);return vec4(mix(dirt,c,A/max(.001,max(A,grit))),max(A*.95,grit*.8));
    }
    if(k<12.5){float side=min(abs(m.y-.72),abs(m.y+.72));float t=(m.x*dir)/h.x*.5+.5;float A=(1.-smoothstep(.075,.115,side))*smoothstep(0.,.5,t)*(1.-smoothstep(.96,1.,t))*a;A*=.55+.45*noise(vec2(m.y*70.,m.x*1.3+s*9.));return vec4(vec3(.03),A*.75);}
    if(k<13.5){ // A STEEL PLATE over a trench, its edges ramped with tar
      vec2 q=abs(m)-(h-.16);float d=max(q.x,q.y);if(d<0.){vec2 g=m*15.;vec2 f=fract(g)-.5;float odd=mod(floor(g.x)+floor(g.y),2.);f=odd>.5?f.yx:f;float tread=1.-smoothstep(.1,.16,length(f*vec2(.42,1.6)));tread*=mgVis(.066,fp);vec3 c=mix(vec3(.32,.315,.31),vec3(.27,.2,.155),smoothstep(.4,.75,smF(p.xz*2.2+s*7.)+.2*(noise(p.xz*17.)-.5)))*(.85+.3*grain)+tread*.13;float hole=1.-smoothstep(.03,.034+fp,length(abs(m)-(h-.36)));c=mix(c,vec3(.02),hole);n=normalize(n+vec3(f.x,0.,f.y)*tread*.5);wet=.1;return vec4(c*(1.-.4*smoothstep(-.012,0.,d)),1.);}
      float A=1.-smoothstep(.06,.16,d+(noise(p.xz*7.)-.5)*.07);return vec4(vec3(.075,.076,.08)*(.85+.35*grain),A);
    }
    if(k>14.5){ // A TRENCH, looked down into: tar, stone and clay in its sides, a pipe along its bottom, and some water
      vec2 hh=h-.05+.03*vec2(noise(p.zx*5.)-.5,noise(p.xz*5.)-.5);if(abs(m.x)>hh.x||abs(m.y)>hh.y){float b=in_;return vec4(vec3(.09,.088,.085)*(.8+.5*grain),.9*smoothstep(0.,.02,b));}
      vec3 V=-view;vec3 r=vec3(dot(V.xz,line),min(V.y,-.05),dot(V.xz,vec2(-line.y,line.x))),o=vec3(m.x,0.,m.y);float deep=.35+.95*a,tx=(sign(r.x)*hh.x-o.x)/(abs(r.x)<1e-4?1e-4:r.x),tz=(sign(r.z)*hh.y-o.z)/(abs(r.z)<1e-4?1e-4:r.z),ty=deep/-r.y,t=min(min(tx,tz),ty);vec3 q=o+r*t;
      // the pipe: a cylinder along the trench
      float R=.17,py=-deep+.2,A=r.y*r.y+r.z*r.z,B=(o.y-py)*r.y+(o.z-.1)*r.z,C=(o.y-py)*(o.y-py)+(o.z-.1)*(o.z-.1)-R*R,D=B*B-A*C;float tp=D>0.?(-B-sqrt(D))/A:1e9;vec3 c;vec3 N;if(a>.7&&tp>0.&&tp<t&&abs(o.x+r.x*tp)<hh.x){q=o+r*tp;N=vec3(0.,(q.y-py)/R,(q.z-.1)/R);c=mix(vec3(.17,.42,.31),vec3(.12,.3,.22),smoothstep(.45,.5,abs(fract(q.x*.55)-.5)))*(.8+.3*noise(q.xz*9.));}
      else{float y=-q.y;vec2 w=t==tx?q.zy:q.xy;float e1=y+.05*(noise(vec2(w.x*3.,s*9.))-.5);if(t==ty){c=vec3(.24,.19,.135)*(.7+.6*noise(q.xz*11.+s))*(.8+.4*noise(q.xz*41.));N=vec3(0.,1.,0.);float pool=smoothstep(.5,.62,noise(q.xz*1.4+s*8.));wet=pool*.8;c=mix(c,vec3(.13,.11,.085),pool*.8);}
        else{N=t==tx?vec3(-sign(r.x),0.,0.):vec3(0.,0.,-sign(r.z));c=e1<.13?vec3(.075):e1<.34?mix(vec3(.3,.285,.26),vec3(.46,.44,.4),noise(w*36.)):mix(vec3(.36,.25,.155),vec3(.27,.2,.14),noise(vec2(w.x*2.,w.y*9.)))*(.75+.5*noise(w*22.));}}
      n=normalize(along_*N.x+vec3(0.,N.y,0.)+across*N.z);c*=mix(1.,.34,smoothstep(0.,1.1,-q.y));return vec4(c,1.);
    }
    // THE SLOT IN THE KERB: dark, under an iron lintel
    float r=max(abs(m.x)-(h.x-.05),abs(m.y+.012)-(h.y-.03));vec3 iron=vec3(.27,.23,.2)*(.8+.4*grain);return vec4(mix(vec3(.01),iron,smoothstep(-.006,.006,r)),1.);
  }`;
  /* CLOSE TO (3.5): what a road and a pavement are made of, seen from where one stands on them: the stones in the tar, each with its own grey and its own lie, some
   * polished, some gone; and poured concrete with its broom marks, its sand, its chips, its gum and its hairlines. c is what was there from further off, and stays so by
   * the time a stone is smaller than a pixel. smStones: x how near the middle of a stone, y its number, z the way to the next. */
  const NEAR = `
  vec3 smStones(vec2 q){vec2 i=floor(q),f=fract(q);float a=9.,b=9.,id=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),o=.5+.42*(vec2(hash(i+g+3.1),hash(i+g+17.7))*2.-1.);float d=length((g+o-f)*(1.+.35*hash(i+g+8.)));if(d<a){b=a;a=d;id=hash(i+g+51.);}else b=min(b,d);}return vec3(a,id,b-a);}
  void nearRoad(inout vec3 c,inout vec3 n,vec3 p,float fp,float k){
    float v=mgVis(.013,fp)*k;float worn=smoothstep(.35,.7,smF(p.xz*.55+4.));c*=mix(1.,.9+.2*smF(p.xz*3.1),k*mgVis(.3,fp));if(v<=0.)return;
    vec3 s=smStones(p.xz*82.);float top=smoothstep(.0,.16,s.z),lum=.62+.85*s.y*s.y;vec3 stone=mix(vec3(1.,.99,.97),mix(vec3(1.12,1.,.88),vec3(.9,.98,1.1),step(.5,fract(s.y*7.))),.5)*lum;
    c*=mix(vec3(1.),mix(vec3(.42),stone*1.12,top*mix(.72,1.,worn)),v*.8);vec2 g=vec2(fract(s.y*37.)-.5,fract(s.y*91.)-.5);n=normalize(n+vec3(g.x,0.,g.y)*.55*top*v);
  }
  void nearWalk(inout vec3 c,inout vec3 n,vec3 p,vec2 flag,float fp,float k){
    float v=mgVis(.012,fp)*k,m=mgVis(.05,fp)*k;float h1=hash(flag+3.7),an=step(.5,h1);vec2 q=an>.5?p.xz:p.zx;
    if(m>0.){float gum=0.;vec2 gq=p.xz*2.3+h1*9.,gi=floor(gq);vec2 go=.5+.36*(vec2(hash(gi+2.),hash(gi+5.))*2.-1.);gum=(1.-smoothstep(.045,.06,length((fract(gq)-go)*vec2(1.,1.+.5*h1))))*step(.72,hash(gi+9.));c=mix(c,vec3(.25,.245,.235),gum*.7*m);
      vec2 w=p.xz+.35*vec2(noise(p.xz*2.1),noise(p.zx*2.1+7.));float cr=abs(noise(w*.8+h1*31.)-.5),hair=(1.-smoothstep(.0,.006+fp*.6,cr))*step(.7,hash(flag+11.));c*=1.-.45*hair*m;}
    if(v>0.){float broom=noise(vec2(q.x*7.,q.y*230.)),sand=hash(floor(p.xz*330.));c*=mix(1.,(.9+.16*broom)*(.93+.14*sand),v);n=normalize(n+(an>.5?vec3(0.,0.,1.):vec3(1.,0.,0.))*(broom-.5)*.3*v);vec3 s=smStones(p.xz*26.);float chip=step(.94,s.y)*smoothstep(.42,.3,s.x);c*=1.-.3*chip*v;}
  }`;
  /* (4.10) THE SIDEWALK ITSELF, laid out along its street and not by the compass: q is metres along it and metres from the kerb. kind: 0 poured concrete in panels with
   * tooled joints, 1 the same with a brick band by the kerb, 2 brick, 3 stone flags in courses, 4 asphalt between edgings. vw: how far the grass strip reaches.
   * soft: how much of it is not paving at all but the ground (the strip, the lawn behind): its edge is ragged, and grass has crept over the concrete in places. */
  const WALK = `
  float wkCut(float g,float w,float fp){return (1.-smoothstep(w,w+fp,g))*min(1.,2.*w/fp+.1);}
  vec3 wkBrick(vec2 q,float fp,inout float lift){float far=smoothstep(.02,.07,fp),r=floor(q.x/.105);vec2 b=vec2(r,floor(q.y/.215+.5*mod(r,2.)));vec2 f=vec2(fract(q.x/.105)*.105,fract(q.y/.215+.5*mod(r,2.))*.215);float g=min(min(f.x,.105-f.x),min(f.y,.215-f.y)),h=hash(b+5.);
    vec3 c=mix(vec3(.5,.25,.18),vec3(.63,.36,.26),h)*(h>.93?.72:1.);float m=wkCut(g,.004,fp);lift=(1.-far)*m;return mix(mix(c,vec3(.44,.4,.36),m*.8),vec3(.55,.32,.24),far);}
  vec3 walkway(inout vec3 n,vec3 p,vec2 q,vec2 T,float kind,float vw,float hard,float fp,float macro,out float soft,out float cut){
    float e=q.y,s=q.x,a=max(.17,vw),span=2.28-a,own=.5;cut=0.;vec3 c=vec3(.63,.62,.58);vec2 lean=vec2(0.);float vis=mgVis(.5,fp);
    bool flags=kind<1.5;float band=kind>.5&&kind<1.5?.78:a;
    if(flags){
      float P=vw>.3?1.3:1.5,i=floor(s/P),f=s-i*P,mid=span>1.7?(band+2.28)*.5:9.,j=step(mid,e);own=hash(vec2(i*1.7+3.,j*5.+kind));
      float g=min(min(f,P-f),min(abs(e-mid),abs(e-a)+.004));cut=wkCut(g,.0055,fp);
      float trowel=(1.-smoothstep(.05,.055+fp,g))*mgVis(.12,fp);c*=.93+.1*own;if(own>.9)c*=vec3(1.12,1.11,1.09);else if(own<.07)c*=.86;c*=1.+.05*trowel;
      if(mod(i,5.)<.5)cut=max(cut,wkCut(f,.011,fp)); // the joint filled with tar, every fifth
      lean=T*(hash(vec2(i,j+9.))-.5)*.02+vec2(-T.y,T.x)*(hash(vec2(i,j+19.))-.5)*.02;
      if(kind>.5&&e<band&&e>.17){float l;c=wkBrick(vec2(e,s),fp,l);cut=max(l*.3,wkCut(abs(e-band),.006,fp));}
    }else if(kind<2.5){float l;c=e>2.12||e<a+.13?wkBrick(vec2(s,e),fp,l):wkBrick(vec2(e-a,s),fp,l);own=hash(floor(vec2(s*.5,e)));c*=.9+.18*noise(p.xz*.9+5.);cut=l*.35;lean=vec2(noise(p.xz*1.7)-.5,noise(p.zx*1.7+9.)-.5)*.05;}
    else if(kind<3.5){
      float w=.46,r=floor((e-.17)/w),L=.62+.3*hash(vec2(r,7.)),u=s/L+hash(vec2(r,3.)),i=floor(u),f=fract(u)*L,v=e-.17-r*w,g=min(min(f,L-f),min(v,w-v));own=hash(vec2(i,r));
      c=mix(vec3(.5,.5,.49),vec3(.64,.62,.58),own)*(own>.94?vec3(.86,.9,1.):vec3(1.));if(r<.5)c*=vec3(.68,.69,.72);cut=wkCut(g,.005,fp);lean=(vec2(hash(vec2(i,r)+2.),hash(vec2(i,r)+4.))-.5)*.018;
    }else{
      float edging=max(1.-smoothstep(a+.1,a+.1+fp,e),smoothstep(2.16-fp,2.16,e));vec2 b=floor(vec2(s/2.7,e/.9));own=hash(b+3.);
      c=vec3(.33,.33,.325)*(.9+.2*noise(p.xz*3.1))*(own>.86&&noise(p.xz*.06)>.5?.74:1.);float ck=abs(noise(p.xz*1.1+vec2(noise(p.zx*2.3)*.5))-.5);cut=(1.-smoothstep(.0,.008+fp*.5,ck))*.7*step(.45,noise(p.xz*.13+3.));
      c=mix(c,vec3(.6,.59,.55)*(.95+.08*hash(vec2(floor(s/.9),1.))),edging);cut=mix(cut,wkCut(min(fract(s/.9),1.-fract(s/.9))*.9,.005,fp),edging);
    }
    // wear: where feet go it is pale, by the kerb and the back edge it is dark; and water has stood and dried
    c*=(.95+.09*macro)*(1.-.1*smoothstep(.45,.0,min(abs(e-a),abs(2.28-e))))*(1.-.13*smoothstep(.58,.8,noise(p.xz*.8+3.)));
    c*=1.-.5*cut;
    // THE KERB: stone or concrete lengths, a joint between them, a gap behind
    if(e<.17){float K=1.9,i=floor(s/K),f=s-i*K;c=vec3(.66,.65,.62)*(.9+.14*hash(vec2(i,31.)))*(1.-.5*wkCut(min(f,K-f),.006,fp))*(1.-.45*wkCut(.17-e,.007,fp));lean=vec2(0.);}
    // THE GROUND that comes up to it
    float ragged=(noise(p.xz*7.)-.5)*.07+(noise(p.xz*23.)-.5)*.035*mgVis(.1,fp),creep=.16*smoothstep(.6,.8,noise(p.xz*.37+21.));
    float strip=vw>.3?smoothstep(.165,.17+fp*.3,e)*(1.-smoothstep(vw-fp*.5-.01,vw+fp*.5+.01,e+ragged-creep*.4)):0.;
    float back=smoothstep(2.27-fp*.5,2.29+fp*.5,e+ragged+creep)*(1.-hard);
    soft=max(strip,back);
    c*=1.-.3*max(vw>.3?exp(-abs(e+ragged-vw)*28.):0.,(1.-hard)*exp(-abs(e+ragged+creep-2.28)*28.))*mgVis(.12,fp);
    if(hard>.5&&e>2.28){float i=floor(s/.11);c=mix(vec3(.42,.41,.4)*(.85+.3*hash(vec2(i,floor(e/.11)))),c,step(2.5,e));}
    n=normalize(n+vec3(lean.x,0.,lean.y)*vis*(1.-soft));return c;
  }`;
  return { of, mesh, GLSL, NEAR, WALK, KIND, ORDER, STRIDE };
});
