/* City activity for Travel: cars on the streets, people on the sidewalks, buses and trams on their routes, and the
 * lamps and parked cars near the camera. It moves only what is near the camera (a few hundred metres), so its cost does
 * not grow with the city. How many are out follows the hour when the daily rhythm is on: the morning and evening rush
 * for traffic, midday and evening for people on foot. Plain arithmetic, no DOM or GL: islandflight.js draws what this
 * returns, and the tests drive it directly. Local metres, x east and z south, as island.js. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./controls'),require('./citizens'),require('./roadnet'));
  else root.OzoneCityActivity=factory(root.OzoneControls,root.OzoneCitizens,root.OzoneRoadNet);
})(typeof self==='object'?self:this,function(NAV,CZ,RN){
  'use strict';
  /** The streets' cars (carpack.js, in its order): [length m, how common]. A car's variant is its paint (0–7) + 8 × its model. */
  const CARS=[[4.91,18],[4.93,8],[4.45,16],[3.66,13],[4.77,7],[5.19,10],[4.4,3],[5.83,9],[5.19,13],[4.43,3],
    // The service vehicles: taxi, police, post, ambulance, road service, tow, garbage, fire, (the city bus: on its routes only), school bus.
    [5.32,7],[5.4,2.4],[5.58,2.6],[7.21,1.1],[5.51,1.2],[7.26,.9],[8,1.4],[8.72,.6],[10.4,0],[8.27,1.2]],PRIVATE=10,CITYBUS=18,COMMON=CARS.reduce((a,c)=>a+c[1],0);
  const OWN=CARS.slice(0,PRIVATE).reduce((a,c)=>a+c[1],0);
  /** The model a draw u (0–1) of the traffic is; own: of the cars people park. */
  const carModel=(u,own=false)=>{let k=0,x=u*(own?OWN:COMMON);while(k<(own?PRIVATE:CARS.length)-1&&x>=CARS[k][1])x-=CARS[k++][1];return k;};
  const STRIDE=6,RIDE=8,PARKED=100,NEAR=650,FAR=800,STATIC=420,DETAIL=280;
  function random(seed){let s=seed>>>0||1;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);}
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const bump=(h,c,w)=>{const d=((h-c)%24+36)%24-12;return Math.exp(-(d/w)*(d/w));};
  const plateau=(h,a,b)=>clamp(Math.min(h-a,b-h)/1.5+.5,0,1);
  /** The share of the day's peak out on the streets at an hour (0–24): [traffic, people on foot]. */
  function rhythm(hour,on=true){
    if(!on)return [.65,.65];
    const h=((hour%24)+24)%24;
    return [clamp(.1+.6*bump(h,8,1.3)+.65*bump(h,17.3,1.6)+.35*plateau(h,6.5,20.5),0,1),
      clamp(.04+.45*bump(h,12.5,2.4)+.5*bump(h,18,2)+.3*plateau(h,7.5,21.5),0,1)];
  }
  const clsOf=r=>r.cls??(r.half>=6?0:r.half>=4.4?1:2);
  /* ROUND CORNERS (3.5). A street is a line with corners in it, and a vehicle does not turn on the spot: it goes along the line's mean over w metres
   * before it and after it, which rounds a corner off and has a direction that turns all the while; and from one street into another along a curve. */
  /** Where a vehicle s metres along a line is: [x, z, the way it points (2)] and, given the street's half width at each point, that (mean too). */
  function glide(line,cum,s,w,half){
    const L=cum[cum.length-1];s=clamp(s,0,L);w=Math.min(w,s,L-s);const from=s-w,to=s+w;let i=1;while(i<cum.length-1&&cum[i]<from)i++;
    const on=(k,q)=>{const l=Math.max(1e-6,cum[k]-cum[k-1]),u=clamp((q-cum[k-1])/l,0,1),a=line[k-1],b=line[k];return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];};
    if(w<.05){while(i<cum.length-1&&cum[i]<s)i++;const l=Math.max(1e-6,cum[i]-cum[i-1]),p=on(i,s);return [p[0],p[1],(line[i][0]-line[i-1][0])/l,(line[i][1]-line[i-1][1])/l,half?half[i]:0];}
    let x=0,z=0,h=0,q=from,a=on(i,from);const first=a;
    for(;;){const e=Math.min(to,cum[i]),b=on(i,e),l=e-q;x+=(a[0]+b[0])/2*l;z+=(a[1]+b[1])/2*l;if(half)h+=half[i]*l;a=b;q=e;if(e>=to||i>=cum.length-1)break;i++;}
    const W=Math.max(1e-6,q-from),dx=a[0]-first[0],dz=a[1]-first[1],d=Math.hypot(dx,dz)||1;return [x/W,z/W,dx/d,dz/d,h/W];
  }
  /** The curve from one place and direction [x, z, dx, dz] to another, near a circle's arc where there is room for one: { len, bend (rad), at(t) → the same four }. */
  function swing(A,B){
    const chord=Math.hypot(B[0]-A[0],B[1]-A[1]),bend=Math.acos(clamp(A[2]*B[2]+A[3]*B[3],-1,1)),h=chord*(bend<.05?1/3:2/3*Math.tan(bend/4)/Math.sin(bend/2));
    const P=[[A[0],A[1]],[A[0]+A[2]*h,A[1]+A[3]*h],[B[0]-B[2]*h,B[1]-B[3]*h],[B[0],B[1]]],N=20,cum=[0];
    const at=u=>{const v=1-u,k=[v*v*v,3*v*v*u,3*v*u*u,u*u*u];return [0,1].map(c=>k[0]*P[0][c]+k[1]*P[1][c]+k[2]*P[2][c]+k[3]*P[3][c]);};
    for(let i=1,a=P[0];i<=N;i++){const b=at(i/N);cum.push(cum[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]));a=b;}
    return {len:cum[N],bend,at(t){let i=1;while(i<N&&cum[i]<t)i++;const u=(i-1+clamp((t-cum[i-1])/Math.max(1e-6,cum[i]-cum[i-1]),0,1))/N,v=1-u,p=at(u);
      let dx=0,dz=0;for(const [k,a,b] of [[v*v,0,1],[2*v*u,1,2],[u*u,2,3]]){dx+=k*(P[b][0]-P[a][0]);dz+=k*(P[b][1]-P[a][1]);}const d=Math.hypot(dx,dz);return d<1e-6?[p[0],p[1],u<.5?A[2]:B[2],u<.5?A[3]:B[3]]:[p[0],p[1],dx/d,dz/d];}};
  }
  function create(g,world,opts={}){
    const A=g.city?.activity;if(!A)return null;
    const details=opts.details||{};
    const rnd=random(opts.seed??(g.roads.length*7919+13));
    const height=world.height,deckY=world.sampleY||height,footY=world.footY||height;
    // KNOCKED OUT (2.0, cityphysics.js): lamps and parked cars a vehicle hit, by their place in the city's lists; they are
    // drawn as wreckage instead, and do not come back.
    const gone={lamps:new Set(),parked:new Set()};
    // The road graph: each road's length along its line, and the roads that meet at each end.
    const network=()=>g.roads.map(r=>{const cum=[0];for(let i=1;i<r.line.length;i++)cum.push(cum[i-1]+Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]));
      return {line:r.line,cum,len:cum.at(-1),half:r.half,cls:clsOf(r),name:r.name,bridge:!!r.bridge,off:!(r.access||(RN?RN.ACCESS[RN.kindOf(r)]:{traffic:!r.track})).traffic,a:r.line[0].join('/'),b:r.line.at(-1).join('/')};});
    const R=network(),D=()=>g.city.detail||null,ends=new Map(),link=(k,i,start)=>{if(!ends.has(k))ends.set(k,[]);ends.get(k).push({i,start});};
    const meetings=()=>{ends.clear();R.forEach((r,i)=>{link(r.a,i,true);link(r.b,i,false);});};meetings();
    // CLOSED ROADS (roadnet.js close): where on each road, in metres along it, one is stopped. Nobody starts there or turns in there; who comes
    // to it turns round. Read from the network the rest of the world shares, if there is one; a world nobody asks the way in makes none.
    let shutRev=0;function shut(){
      const N=RN&&RN.peek(g);if(!N||N.rev===shutRev)return;shutRev=N.rev;for(const r of R)r.shut=null;
      for(const c of N.closed.values()){const l=N.links[c.link],r=R[l.road];(r.shut||(r.shut=[])).push([l.at0+c.a,l.at0+c.b]);}nearAt=null;for(const c of cars)c.next=null;
      for(let k=cars.length-1;k>=0;k--){const c=cars[k];if((R[c.i].shut||[]).some(([a,b])=>c.s>a&&c.s<b))cars.splice(k,1);}
    }
    const shutAt=(r,start)=>!!r.shut&&r.shut.some(([a,b])=>start?a<12:b>r.len-12);
    // Roads by 200 m cell, for finding those near the camera.
    const CB=200,cells=new Map(),squares=()=>{cells.clear();R.forEach((r,i)=>{const seen=new Set();for(const [x,z] of r.line){const k=Math.floor(x/CB)+','+Math.floor(z/CB);if(seen.has(k))continue;seen.add(k);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);}
      for(let j=1;j<r.line.length;j++){const x=(r.line[j][0]+r.line[j-1][0])/2,z=(r.line[j][1]+r.line[j-1][1])/2,k=Math.floor(x/CB)+','+Math.floor(z/CB);if(!seen.has(k)){seen.add(k);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);}}});};squares();
    const zones=g.city.zones,G=g.city.G,gc=g.city.gc,districts=g.city.districts;
    const zoneAt=(x,z)=>districts[zones[clamp(Math.floor((z+g.span/2)/gc),0,G-1)*G+clamp(Math.floor((x+g.span/2)/gc),0,G-1)]]||'';
    const commerce=A.commerce/100,footW={centre:1+2*commerce,market:1+1.6*commerce,civic:.9,park:.7,residential:.45,port:.25,industrial:.15,vacant:.1};
    function point(r,s){
      s=clamp(s,0,r.len);let i=1;while(i<r.cum.length-1&&r.cum[i]<s)i++;
      const a=r.line[i-1],b=r.line[i],l=Math.max(1e-6,r.cum[i]-r.cum[i-1]),u=(s-r.cum[i-1])/l;
      return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,(b[0]-a[0])/l,(b[1]-a[1])/l];
    }
    /** The link of the network a place on a road is on, and how far along it. */
    let linksIn=null,linksOf=null;function linkOf(r,s){const d=D();if(linksOf!==d){linksOf=d;linksIn=new Map();for(const l of d.N.links){const q=R[l.road];if(!q)continue;if(!linksIn.has(q))linksIn.set(q,[]);linksIn.get(q).push(l);}}for(const l of linksIn.get(r)||[])if(s>=l.at0&&s<=l.at0+l.len)return [l,s-l.at0];return null;}
    /** How far from the middle of the street one on foot walks: along its kerb, and round behind a parking bay (3.5), a step or two before it begins. */
    function walkOff(r,p){const d=D();let back=0;if(d&&d.bayOf&&d.bays.length){const l=linkOf(r,p.s);if(l)for(const b of d.baysOf(l[0].id,p.side)){const e=Math.min(l[1]-b.s0,b.s1-l[1]);if(e>-1.6)back=Math.max(back,2.5*clamp((e+1.6)/2.6,0,1));}}return (r.half+1.35+back)*p.side;}
    // Which roads are near, and how long they are (km), as the camera moves.
    let near=[],nearKm=0,nearAt=null,pickCar=null,pickFoot=null;
    function refresh(x,z){
      if(nearAt&&Math.hypot(nearAt[0]-x,nearAt[1]-z)<80)return;
      nearAt=[x,z];const set=new Set(),m=Math.ceil(NEAR/CB);
      for(let i=-m;i<=m;i++)for(let j=-m;j<=m;j++)for(const k of cells.get((Math.floor(x/CB)+i)+','+(Math.floor(z/CB)+j))||[])set.add(k);
      near=[...set].filter(i=>!R[i].off&&R[i].line.some(q=>Math.hypot(q[0]-x,q[1]-z)<NEAR)||!R[i].off&&Math.hypot(...point(R[i],R[i].len/2).slice(0,2).map((v,k)=>v-[x,z][k]))<NEAR); // nobody has business on a racing circuit
      nearKm=near.reduce((s,i)=>s+R[i].len,0)/1000;
      const table=w=>{let t=0;const c=near.map(i=>t+=w(i));return ()=>{const v=rnd()*t;let lo=0,hi=c.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(c[mid]<v)lo=mid+1;else hi=mid;}return near[lo];};};
      pickCar=table(i=>R[i].len<STUB?0:R[i].len*[2.2,1.5,1][R[i].cls]);
      pickFoot=table(i=>{const r=R[i],[px,pz]=point(r,r.len/2);return r.len*(footW[zoneAt(px,pz)]??.3)*(r.bridge?.3:1);});
    }
    const parkedCar=(s,k)=>s[k+3]%8+8*carModel((k/4*.61803399)%1,true); // what stands in a parking place: always the same car
    const cars=[],people=[],transit=[];
    // SENT (2.10): vehicles a game drives itself (games/pigeoncity/chase.js): { x, z, h, v, variant, model, spin }. They are drawn and struck as the
    // rest are; what is struck leaves this list.
    const sent=[];
    // Who they are to look at (citizens.js), from the draw that makes them who they are; the more of the odd ones, the more mayhem.
    const mayhem=g.city.settings?.mayhem||0,seen=p=>{p.cast=!CZ?-1:p.as>=0?p.as:CZ.cast(p.u||0,{mayhem,role:p.role});p.look=CZ?CZ.code(p.variant,p.cast):p.variant;return p;};
    // THOSE WHO STAY (2.4, citywear.js): at a camp, or by a wall. They do not walk; they are talked to as the others are.
    const settled=((g.city.works&&g.city.works.residents)||[]).map(q=>seen({...q,stay:true,pause:1})),stay=[];
    const SPEED=[13.5,11,8],STUB=16;
    // What one who stays is doing (4.6), as the state citizens.js pose() reads; and which of them are down on the ground.
    const POSES={sit:-1.3,dance:-1.725,gab:-1.75,jeer:-1.775,beg:-1.8,chess:-1.825,out:-1.85,lounge:-1.875},SAT=new Set(['sit','beg','chess','out','lounge']);
    function newCar(){const i=pickCar(),r=R[i];const edge=Math.min(16,r.len*.45);let s=edge+rnd()*(r.len-2*edge);if(r.shut)for(const [a,b] of r.shut)if(s>a&&s<b)s=a>r.len-b?Math.max(0,a-1):Math.min(r.len,b+1);return {i,s,dir:rnd()<.5?1:-1,spin:0,v:SPEED[r.cls]*(.6+.3*rnd()),variant:Math.floor(rnd()*8),model:carModel(rnd()),get len(){return CARS[this.model][0];}};}
    function newPerson(){const i=pickFoot(),r=R[i];return seen({i,s:rnd()*r.len,dir:rnd()<.5?1:-1,side:rnd()<.5?1:-1,v:1.05+.55*rnd(),phase:rnd(),variant:Math.floor(rnd()*64),pause:0,u:rnd()});}
    // Transit runs the length of its route and back, stopping at each stop.
    for(const [k,route] of A.routes.entries()){
      const cum=[0];for(let i=1;i<route.line.length;i++)cum.push(cum[i-1]+Math.hypot(route.line[i][0]-route.line[i-1][0],route.line[i][1]-route.line[i-1][1]));
      route.cum=cum;const count=Math.max(1,Math.round(cum.at(-1)/1600*(.5+A.transit/100)));
      for(let t=0;t<count;t++)transit.push({k,s:cum.at(-1)*(t+.5)/count,dir:t%2?-1:1,wait:0,next:null});
    }
    /** A road has been laid again (roadworks.js): who is on it is as far along it as before; what has been knocked over stays so. */
    function relay(){
      const was=R.map(r=>r.len);R.splice(0,R.length,...network());meetings();squares();for(const o of cars.concat(people))o.s*=R[o.i].len/(was[o.i]||1);
      for(const b of transit){const q=A.routes[b.k],l=q.cum.at(-1),c=[0];for(let i=1;i<q.line.length;i++)c.push(c[i-1]+Math.hypot(q.line[i][0]-q.line[i-1][0],q.line[i][1]-q.line[i-1][1]));if(q.cum.length!==c.length||l!==c.at(-1)){b.s*=c.at(-1)/l;b.over=c;}}
      for(const b of transit)if(b.over){A.routes[b.k].cum=b.over;delete b.over;}
      nearAt=staticAt=null;shutRev=0;armsOf=null;for(const c of cars){c.go=false;c.held=0;c.next=c.turn=c.h=null;}for(const b of transit)b.turn=null;
    }
    const routePoint=(route,s)=>glide(route.line,route.cum,s,route.kind==='tram'?9:7,route.half),routeLane=(q,dir)=>{const hx=q[2]*dir,hz=q[3]*dir,lane=q[4]*.3+.9;return [q[0]-hz*lane,q[1]+hx*lane,hx,hz];};
    /** Where a bus or a tram is, and the way it points. */
    const transitAt=b=>b.turn?b.turn.at(b.turn.t):routeLane(routePoint(A.routes[b.k],b.s),b.dir);
    // On foot: at the end of a road, on to another that meets it there (back the way one came only at a dead end).
    function onward(o,over){
      const r=R[o.i],options=(ends.get(o.dir>0?r.b:r.a)||[]).filter(e=>e.i!==o.i&&!R[e.i].off),e=options.length?options[Math.floor(rnd()*options.length)]:null;
      if(!e){o.dir=-o.dir;o.s=o.dir>0?over:r.len-over;return;}
      const n=R[e.i];o.i=e.i;o.dir=e.start?1:-1;o.s=e.start?over:n.len-over;
    }
    // At the wheel: the lane, and the turn out of it into the next one, which is chosen some way before the junction so that it can be slowed for.
    const laneAt=(i,s,dir)=>{const r=R[i],q=glide(r.line,r.cum,s,5),hx=q[2]*dir,hz=q[3]*dir,lane=r.cls<2?r.half*.3+.6:.95;return [q[0]-hz*lane,q[1]+hx*lane,hx,hz];},leftOf=c=>c.dir>0?R[c.i].len-c.s:c.s;
    const slow=(v,d)=>Math.sqrt(v*v+4*Math.max(0,d)); // what may be done d metres before it must be v, braking gently
    const mouth=(i,end,other)=>{const a=rule(i,end);return Math.min(R[i].len/2,clamp(a&&a.line!=null?a.line+1:other+3.5,6,14));}; // how far from the junction the turn begins, or ends
    /** The next turn of one that is on road i, going dir, `left` metres before its end. Not a hairpin, nor a stub of a road to turn twice in, if there is another way. */
    function plan(i,dir,left,deep=0){
      const r=R[i],on=dir>0,options=(ends.get(on?r.b:r.a)||[]).filter(e=>e.i!==i&&!R[e.i].off&&!shutAt(R[e.i],e.start)),me=glide(r.line,r.cum,on?r.len-6:6,5);
      const easy=options.filter(e=>{const n=R[e.i],q=glide(n.line,n.cum,e.start?6:n.len-6,5);return n.len>=STUB&&(me[2]*q[2]+me[3]*q[3])*(on?1:-1)*(e.start?1:-1)>-.35;}),from=easy.length?easy:options,e=from.length?from[Math.floor(rnd()*from.length)]:null;
      const cut=Math.min(left,e?mouth(i,on,R[e.i].half):Math.min(8,r.len/2)),to=e?e.i:i,way=e?(e.start?1:-1):-dir,out=e?mouth(to,!e.start,r.half):cut;
      const T=turning(i,dir,cut,to,way,way>0?out:R[to].len-out,e?0:Math.min(2,cut)),rest=R[to].len-out;
      if(rest<45&&deep<3){T.then=plan(to,way,rest,deep+1);T.v=Math.min(T.v,slow(T.then.v,rest-T.then.cut));}return T; // a short road: what comes after it is slowed for before it
    }
    /** From `cut` before the end of this road to s on road i; past: how near its end one comes on the way. */
    function turning(i0,dir0,cut,i,dir,s,past){
      const r=R[i0],s0=dir0>0?r.len-cut:cut,T=swing(laneAt(i0,s0,dir0),laneAt(i,s,dir));
      return Object.assign(T,{t:0,cut,from:[i0,dir0,s0,dir0>0?r.len-past:past],to:[i,dir,i===i0?(dir0>0?r.len-past:past):dir>0?0:R[i].len,s],v:clamp(Math.sqrt(2.3*T.len/Math.max(.05,T.bend)),1.3,14)});
    }
    /** On by d metres. c.i, c.dir and c.s always say which road it is on, in a turn too: the one it leaves for the first half, then the one it comes to. */
    function roll(c,d){
      let T=c.turn;if(!T){c.s+=c.dir*d;const over=c.next?c.next.cut-leftOf(c):-1;if(over<0)return;T=c.turn=c.next;c.next=T.then||null;d=over;}
      T.t+=d;const k=T.t/Math.max(.01,T.len),half=k<.5?T.from:T.to,u=k<.5?k*2:k*2-1;if(half===T.to&&!T.over){T.over=true;c.held=0;c.go=false;}
      [c.i,c.dir]=half;c.s=clamp(half[2]+(half[3]-half[2])*Math.min(1,u),0,R[c.i].len);if(k>=1){c.turn=null;c.s=T.to[3];roll(c,T.t-T.len);}
    }
    const out={cars:new Float32Array(0),people:new Float32Array(0),transit:new Float32Array(transit.length*RIDE),lamps:new Float32Array(0),parked:new Float32Array(0)};
    const counts={cars:0,people:0,transit:transit.length,lamps:0,parked:0};
    let staticAt=null,hourNow=12;
    // ON A HILL (2.2): a vehicle stands on its wheels, not level. seat() finds the ground under its axles (`half` m ahead of
    // and behind its middle) and under its sides (`track` m to each side) and writes its height and the slope along and
    // across it (rise over run: nose up +, right side up +) into the instance at j: x, y, z, heading, variant, phase, slope, bank.
    function seat(a,j,ground,half,track){
      const x=a[j],z=a[j+2],c=Math.cos(a[j+3]),s=Math.sin(a[j+3]);
      const f=ground(x+c*half,z+s*half),b=ground(x-c*half,z-s*half),r=ground(x-s*track,z+c*track),l=ground(x+s*track,z-c*track);
      a[j+1]=Math.max((f+b)/2,(r+l)/2);a[j+6]=clamp((f-b)/(2*half),-.6,.6);a[j+7]=clamp((r-l)/(2*track),-.4,.4);
    }
    function statics(x,z){
      if(staticAt&&Math.hypot(staticAt[0]-x,staticAt[1]-z)<60)return false;
      staticAt=[x,z];
      const pick=(src,step,build)=>{const v=[];for(let k=0;k<src.length;k+=step){const px=src[k],pz=src[k+1];if(Math.abs(px-x)<STATIC&&Math.abs(pz-z)<STATIC)build(v,src,k,px,pz);}return new Float32Array(v);};
      out.lamps=pick(A.lamps,3,(v,s,k,px,pz)=>{if(!gone.lamps.has(k))v.push(px,footY(px,pz),pz,s[k+2],0,0);});
      out.parked=pick(A.parked,4,(v,s,k,px,pz)=>{if(!gone.parked.has(k))v.push(px,0,pz,s[k+2],parkedCar(s,k),PARKED,0,0);seat(v,v.length-RIDE,height,1.39,.9);});
      counts.lamps=out.lamps.length/STRIDE;counts.parked=out.parked.length/RIDE;
      // Facade parts nearer still: they are small.
      for(const k in details){const src=details[k],v=[];for(let i=0;i<src.length;i+=STRIDE)if(Math.abs(src[i]-x)<DETAIL&&Math.abs(src[i+2]-z)<DETAIL)for(let j=0;j<STRIDE;j++)v.push(src[i+j]);out[k]=new Float32Array(v);counts[k]=v.length/STRIDE;}
      return true;
    }
    // What a driven vehicle and the wreckage stand in: [x, z, radius] (2.0). Cars stop short of them, people wait.
    let avoid=[];
    const wayOf=c=>c.turn?c.turn.at(c.turn.t):laneAt(c.i,c.s,c.dir),placeOf=c=>{const q=wayOf(c);return c.h==null?q:[q[0],q[1],Math.cos(c.h),Math.sin(c.h)];};
    /** The wheel is not thrown over: where two streets meet at so sharp a corner that no car could follow the curve, it comes round after it. */
    const steer=(c,dt)=>{const q=wayOf(c),to=Math.atan2(q[3],q[2]);c.h=c.h==null?to:c.h+clamp(Math.atan2(Math.sin(to-c.h),Math.cos(to-c.h)),-1.7*dt,1.7*dt);};
    function blockedAhead(X,Z,hx,hz,reach,width){
      let gap=Infinity;
      for(const [ax,az,ar] of avoid){const dx=ax-X,dz=az-Z,along=dx*hx+dz*hz,across=Math.abs(dz*hx-dx*hz);if(along>-1&&along<reach&&across<width+ar)gap=Math.min(gap,along-ar);}
      return gap;
    }
    /* WHO GOES FIRST (roaddetail.js): the rule the signs and the paint of a junction show is the one that is driven by. A car with a line before it comes to
     * it, stands (or, where one only gives way, slows), and goes when nobody who has the way is near; and after a while in any case, so nothing jams for good. */
    let arms=null,armsOf=null;const due=new Map(),inside=new Map();
    function rule(i,end){
      const d=D();if(!d)return null;
      if(armsOf!==d){armsOf=d;arms=R.map(()=>[null,null]);for(const l of d.N.links){const a=arms[l.road];if(!a)continue;if(!a.first||l.at0<a.first.at0)a.first=l;if(!a.last||l.at0>a.last.at0)a.last=l;}for(const a of arms)if(a.first){a[0]=d.arm(a.first.id,0);a[1]=d.arm(a.last.id,1);}}
      return arms[i]&&arms[i][end?1:0];
    }
    /** How soon the next who has the way is at each junction, and who is in it. */
    function look(){
      due.clear();inside.clear();const put=(m,k,v)=>{if(!(m.get(k)<=v))m.set(k,v);};
      for(const c of cars){const r=R[c.i],left=c.dir>0?r.len-c.s:c.s,a=left<70?rule(c.i,c.dir>0):null,b=r.len-left<24?rule(c.i,c.dir<0):null;
        if(a&&a.line!=null){if(a.control==='on')put(due,a.node,Math.max(0,left-a.cross)/Math.max(2,c.v));else if(c.go)put(inside,a.node,0);}
        if(b&&b.line!=null&&r.len-left<b.cross+1)put(inside,b.node,0);}
      const N=D().N;for(const [ax,az] of avoid){const h=N.project([ax,az],{max:14});if(!h)continue;for(const [n,s] of [[h.link.from,h.s],[h.link.to,h.link.len-h.s]])if(s<16)put(due,N.nodes[n].id,s<9?0:2);}
    }
    function wait(c,arm,left,dt){
      const gap=left-arm.line-c.len/2;if(gap>24)return Infinity;
      if(gap>1)return Math.max(arm.control==='stop'?.9:2.6,Math.sqrt(2*2.2*Math.max(0,gap-.6)));
      c.held=(c.held||0)+dt;const free=(due.get(arm.node)??9)>3.4&&!inside.has(arm.node);
      if(c.held>(arm.control==='stop'?1:.05)&&(free||c.held>12)){c.go=true;inside.set(arm.node,0);return Infinity;}
      return 0;
    }
    function update(dt,x,z,hour,obstacles){
      dt=clamp(dt||0,0,.25);hourNow=hour;shut();refresh(x,z);avoid=obstacles||[];
      const [tf,pf]=rhythm(hour,!!A.rhythm);
      const wantCars=near.length?Math.min(360,Math.round(A.traffic/100*20*tf*nearKm)):0;
      const wantPeople=near.length?Math.min(560,Math.round(A.pedestrians/100*26*pf*nearKm*(update.thin??1))):0; // update.thin: the share who are still out in the weather (4.7)
      // Out of range: away; too many: the farthest go; too few: new ones on the near roads.
      const far=o=>{const [px,pz]=point(R[o.i],o.s);return Math.hypot(px-x,pz-z);};
      for(const list of [cars,people])for(let k=list.length-1;k>=0;k--)if(!list[k].talk&&far(list[k])>FAR)list.splice(k,1);
      while(cars.length>wantCars)cars.splice(Math.floor(rnd()*cars.length),1);
      while(people.length>wantPeople){const k=Math.floor(rnd()*people.length);if(people[k].talk&&people.length===1)break;people.splice(people[k].talk?(k+1)%people.length:k,1);}
      for(let n=0;cars.length<wantCars&&n<40;n++)cars.push(newCar());
      for(let n=0;people.length<wantPeople&&n<60;n++)people.push(newPerson());
      // Cars: up to the road's speed, slowing for the car ahead in the same lane and for the junction at the end.
      const lanes=new Map();for(const c of cars){const k=c.i*2+(c.dir>0?1:0);if(!lanes.has(k))lanes.set(k,[]);lanes.get(k).push(c);}
      for(const list of lanes.values())list.sort((a,b)=>(a.s-b.s)*a.dir);
      if(D())look();
      for(const list of lanes.values())list.forEach((c,k)=>{
        const r=R[c.i],lead=list[k+1],left=c.dir>0?r.len-c.s:c.s;
        let target=SPEED[r.cls]*(.85+.15*((c.variant%3)/2));
        const arm=rule(c.i,c.dir>0);if(!arm&&left<20||arm&&arm.control==='on'&&left<14)target=Math.min(target,arm?r.cls===0?11:9:4+left*.35);
        // For the turn into the next street, and for a bend in this one, it is slow enough before it gets there; and it does not turn in on top of another.
        if(!c.turn&&!c.next&&left<60)c.next=plan(c.i,c.dir,left);
        if(c.turn){target=Math.min(target,c.turn.v);if(c.next){const [i,dir,,s]=c.turn.to;target=Math.min(target,slow(c.next.v,c.turn.len-c.turn.t+(dir>0?R[i].len-s:s)-c.next.cut));}}
        else{
          if(c.next)target=Math.min(target,slow(c.next.v,left-c.next.cut));
          const a=glide(r.line,r.cum,c.s+c.dir*2,5),b=glide(r.line,r.cum,c.s+c.dir*12,5),bend=Math.acos(clamp(a[2]*b[2]+a[3]*b[3],-1,1));if(bend>.12)target=Math.min(target,Math.max(3,Math.sqrt(2.6*10/bend)));
        }
        const T=c.turn||c.next;if(T&&!T.over&&left<T.cut+16&&T.to[0]!==c.i){const q=(lanes.get(T.to[0]*2+(T.to[1]>0?1:0))||[])[0],gap=q?left+(q.dir>0?q.s:R[q.i].len-q.s)-(c.len+q.len)/2-1.5:Infinity;if(gap<12)target=Math.min(target,Math.max(q.v*.9,gap*.6,0));}
        if(arm&&arm.control!=='on'&&arm.line!=null&&!c.go&&!c.turn)target=Math.min(target,wait(c,arm,left,dt));
        if(lead){const gap=Math.abs(lead.s-c.s)-c.len-1.5;if(gap<20)target=Math.min(target,Math.max(0,lead.v*(gap<6?.4:1),gap<2?0:gap*.6));}
        if(avoid.length){const [X,Z,hx,hz]=placeOf(c),gap=blockedAhead(X,Z,hx,hz,26,1.3)-c.len/2-2;if(gap<24)target=Math.min(target,Math.max(0,gap*.55));}
        if(r.shut&&!c.turn){const bar=r.shut.reduce((m,[a,b])=>{const d=c.dir>0?a-c.s:c.s-b;return d>=0&&d<m?d:m;},Infinity);if(bar<8){const s=c.s,cut=leftOf(c);c.next=null;c.turn=turning(c.i,c.dir,cut,c.i,-c.dir,s,Math.max(0,cut-3));c.v=Math.min(c.v,c.turn.v);return;}if(bar<34)target=Math.min(target,2+(bar-8)*.4);}
        c.v+=clamp(target-c.v,-6*dt,2.2*dt);c.spin=(c.spin+c.v*dt/.34)%(2*Math.PI);roll(c,c.v*dt);steer(c,dt);
      });
      stay.length=0;for(const p of settled)if(!p.gone&&(p.talk||Math.hypot(p.x-x,p.z-z)<STATIC))stay.push(p);
      for(const p of people){
        if(p.talk){p.pause=1;continue;} // in a conversation: islandflight.js lets go
        if(p.pause>0){p.pause-=dt;continue;}
        if(avoid.length){const r=R[p.i],[px,pz,dx,dz]=point(r,p.s),o=walkOff(r,p);if(blockedAhead(px-dz*o,pz+dx*o,dx*p.dir,dz*p.dir,3.5,.5)<2.5){p.pause=1.5;continue;}}
        const r=R[p.i];p.s+=p.dir*p.v*dt;NAV.advanceGait(p,p.v*dt,dt);
        if(p.s>r.len||p.s<0){const over=p.s>r.len?p.s-r.len:-p.s;if(rnd()<.8)onward(p,over);else{p.dir=-p.dir;p.s=clamp(p.s,0,r.len);}}
        else if(rnd()<dt*.02)p.pause=2+6*rnd();
      }
      for(const b of transit){
        const route=A.routes[b.k],L=route.cum.at(-1);
        if(b.wait>0){b.wait-=dt;continue;}
        // It gathers way, and stops short of a wreck on its route.
        const full=route.kind==='tram'?7.5:9;let target=full;
        if(b.turn){b.v=2;b.turn.t+=2*dt;if(b.turn.t>=b.turn.len){b.turn=null;b.dir=-b.dir;b.wait=12;}continue;} // a bus goes round at the end of its line
        {const p=routePoint(route,b.s+b.dir*3),q=routePoint(route,b.s+b.dir*15),bend=Math.acos(clamp(p[2]*q[2]+p[3]*q[3],-1,1));if(bend>.15)target=Math.max(2.6,Math.min(full,Math.sqrt(1.8*12/bend)));}
        if(avoid.length){const [X,Z,hx,hz]=transitAt(b),gap=blockedAhead(X,Z,hx,hz,34,1.4)-(route.kind==='tram'?13:6)-1.5;if(gap<20)target=Math.min(target,Math.max(0,gap*.55));}
        b.v=clamp((b.v??full)+clamp(target-(b.v??full),-6*dt,2.4*dt),0,full);
        const v=b.v,next=b.s+b.dir*v*dt;
        // A stop between here and the next step: stop there for a while.
        const stop=route.stops.find(q=>(q-b.s)*b.dir>.01&&(q-next)*b.dir<=0);
        if(stop!==undefined){b.s=stop;b.v=0;b.wait=9+5*rnd();continue;}
        b.s=next;if(b.s>L||b.s<0){b.s=clamp(b.s,0,L);b.v=0;if(route.kind==='tram'){b.dir=-b.dir;b.wait=20;}else{const q=routePoint(route,b.s);b.turn=Object.assign(swing(routeLane(q,b.dir),routeLane(q,-b.dir)),{t:0});b.wait=8;}}
      }
      // Instances: x, y, z, heading (radians from +x toward +z), variant, phase; and for a vehicle its slope and bank (seat).
      const write=(list,place,stride=STRIDE)=>{const a=new Float32Array(list.length*stride);list.forEach((o,k)=>place(o,a,k*stride));return a;};
      out.cars=write(cars,(c,a,j)=>{const r=R[c.i],[X,Z,hx,hz]=placeOf(c);
        a.set([X,0,Z,Math.atan2(hz,hx),c.variant+8*c.model,c.spin],j);seat(a,j,r.bridge?deckY:height,1.39,.9);},RIDE);
      out.people=write(people,(p,a,j)=>{const r=R[p.i],[px,pz,dx,dz]=point(r,p.s),o=walkOff(r,p),X=px-dz*o,Z=pz+dx*o;
        a.set([X,r.bridge?deckY(X,Z):footY(X,Z),Z,p.talk?p.talk.h:Math.atan2(dz*p.dir,dx*p.dir),p.look,p.talk?-2-(p.talk.t||0):p.pause>0?-1:p.phase*2*Math.PI],j);});
      if(sent.length){const a=new Float32Array(out.cars.length+sent.length*RIDE);a.set(out.cars);sent.forEach((c,k)=>{const j=out.cars.length+k*RIDE;a.set([c.x,0,c.z,c.h,c.variant+8*c.model,c.spin||0],j);if(c.y==null)seat(a,j,deckY,1.39,.9);else{a[j+1]=c.y;a[j+6]=c.tip||0;a[j+7]=0;}});out.cars=a;} // y: one that knows how high it goes (the freeway's)
      if(stay.length){const a=new Float32Array(out.people.length+stay.length*STRIDE);a.set(out.people);stay.forEach((p,k)=>{const sit=SAT.has(p.pose);a.set([p.x,footY(p.x,p.z),p.z,p.talk?p.talk.h:p.h,p.look,p.talk?(sit?-102:-2)-(p.talk.t||0):POSES[p.pose]??-1],out.people.length+k*STRIDE);});out.people=a;}
      out.transit=write(transit,(b,a,j)=>{const route=A.routes[b.k],[X,Z,hx,hz]=transitAt(b);
        a.set([X,0,Z,Math.atan2(hz,hx),b.k+(route.kind==='tram'?16:0),0],j);seat(a,j,height,route.kind==='tram'?8:3.8,1.05);},RIDE);
      counts.cars=cars.length;counts.people=people.length;
      return statics(x,z);
    }
    /** What is within r of (x, z), for knocks (cityphysics.js collide): cars and people on the move, buses and trams,
     *  lamps and parked cars; each with its place, heading, velocity and a ref for remove(). */
    function nearby(x,z,r,moving){ // moving: only what drives
      const list=[],in_=(px,pz)=>Math.abs(px-x)<r&&Math.abs(pz-z)<r;
      for(const c of cars){const [X,Z,hx,hz]=placeOf(c);if(!in_(X,Z))continue;const q=[X,0,Z,Math.atan2(hz,hx),0,0,0,0];seat(q,0,R[c.i].bridge?deckY:height,1.39,.9);list.push({kind:'car',x:X,y:q[1],z:Z,h:q[3],slope:[q[6],q[7]],vx:hx*c.v,vz:hz*c.v,len:c.len/2,variant:c.variant+8*c.model,ref:{list:cars,o:c}});}
      for(const c of sent){if(!in_(c.x,c.z))continue;const q=[c.x,c.y??0,c.z,c.h,0,0,c.tip||0,0];if(c.y==null)seat(q,0,deckY,1.39,.9);list.push({kind:'car',x:c.x,y:q[1],z:c.z,h:c.h,slope:[q[6],q[7]],vx:Math.cos(c.h)*c.v,vz:Math.sin(c.h)*c.v,len:CARS[c.model][0]/2,variant:c.variant+8*c.model,ref:{list:sent,o:c}});}
      if(!moving)for(const p of people){const rr=R[p.i],[px,pz,dx,dz]=point(rr,p.s),o=walkOff(rr,p),X=px-dz*o,Z=pz+dx*o;
        if(in_(X,Z))list.push({kind:'person',x:X,y:rr.bridge?deckY(X,Z):footY(X,Z),z:Z,h:Math.atan2(dz*p.dir,dx*p.dir),vx:p.pause>0?0:dx*p.dir*p.v,vz:p.pause>0?0:dz*p.dir*p.v,variant:p.look,ref:{list:people,o:p}});}
      if(!moving)for(const p of stay)if(in_(p.x,p.z))list.push({kind:'person',x:p.x,y:footY(p.x,p.z),z:p.z,h:p.h,vx:0,vz:0,variant:p.look,sit:SAT.has(p.pose),ref:{list:stay,o:p}});
      for(let j=0;j<out.transit.length;j+=RIDE){const X=out.transit[j],Z=out.transit[j+2];if(!in_(X,Z))continue;const b=transit[j/RIDE],v=b.wait>0?0:b.v||0,h=out.transit[j+3];list.push({kind:out.transit[j+4]>15.5?'tram':'bus',x:X,y:out.transit[j+1],z:Z,h,vx:Math.cos(h)*v,vz:Math.sin(h)*v,len:out.transit[j+4]>15.5?13:6,who:b});}
      if(moving)return list;
      for(let k=0;k<A.lamps.length;k+=3){const X=A.lamps[k],Z=A.lamps[k+1];if(!gone.lamps.has(k)&&in_(X,Z))list.push({kind:'lamp',x:X,y:footY(X,Z),z:Z,h:A.lamps[k+2],ref:{set:gone.lamps,k}});}
      for(let k=0;k<A.parked.length;k+=4){const X=A.parked[k],Z=A.parked[k+1];if(gone.parked.has(k)||!in_(X,Z))continue;const q=[X,0,Z,A.parked[k+2],0,0,0,0];seat(q,0,height,1.39,.9);list.push({kind:'parked',x:X,y:q[1],z:Z,h:q[3],slope:[q[6],q[7]],variant:parkedCar(A.parked,k),len:2.2,ref:{set:gone.parked,k}});}
      return list;
    }
    /** Take a thing near() gave from the street: a car or a person leaves its list, a lamp or a parked car is gone for good. */
    function remove(ref){
      if(!ref)return;if(ref.o&&ref.o.talk){ref.o.talk=null;ref.o.struck=true;}
      if(ref.list){const k=ref.list.indexOf(ref.o);if(k>=0)ref.list.splice(k,1);if(ref.o.stay)ref.o.gone=true;}
      else if(ref.set){ref.set.add(ref.k);staticAt=null;}
    }
    return {update,relay,out,counts,sent,near:nearby,remove,settle(q){const p=seen({...q,stay:true,pause:1});settled.push(p);return p;},setDetails(d){for(const k in d)details[k]=d[k];staticAt=null;},rhythm:h=>rhythm(h,!!A.rhythm),lighting:A.lighting/100,commerce,routes:A.routes,lots:A.lots,
      get hour(){return hourNow;},agents:{cars,people,transit,stay},roads:R};
  }
  /* The shapes, in islandtravel.js's prop layout (13 floats a vertex: position, colour, normal, then part, swing, glow,
   * gloss). Local metres with x forward, y up and z to the right; the vertex shader turns them by each instance's heading.
   * Parts: 0 paint (by variant), 1 glass, 2 dark trim and tyres, 3 headlight, 4 tail light, 5 skin, 6 shirt, 7 trousers,
   * 8 lamp post, 9 lamp, 10 transit paint (by route), 11 transit windows. Swing ±1 marks a limb, or holds the axle x on rolling wheels. */
  const GLOW={3:1,4:2,9:3,11:4},GLOSS={0:.55,1:.9,10:.45,11:.8,14:.3};
  function box(dst,x0,x1,y0,y1,z0,z1,part,swing=0,colour){
    const P=[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]];
    const tone=part===2?[.07,.07,.075]:part===8?[.22,.23,.24]:part===9?[.95,.9,.78]:part===3?[.9,.9,.85]:part===4?[.6,.05,.04]:part===1||part===11?[.12,.16,.2]:
      part===13?[.72,.71,.68]:part===14?[.18,.19,.2]:part===15?[.82,.82,.8]:part===16?[.55,.3,.2]:[1,1,1];
    for(const [f,n] of [[[0,1,2,3],[0,-1,0]],[[4,7,6,5],[0,1,0]],[[0,4,5,1],[0,0,-1]],[[3,2,6,7],[0,0,1]],[[0,3,7,4],[-1,0,0]],[[1,5,6,2],[1,0,0]]])
      for(const i of [0,1,2,0,2,3])dst.push(...P[f[i]],...(colour||tone),...n,part,swing,GLOW[part]||0,GLOSS[part]||0);
  }
  // Horizontal sections [height, rear, front, half width, corner cut].
  // Connect matching corners so the bevels have their own lighting.
  function face(v,a,b,c,part,swing=0,tone=[1,1,1],gloss=GLOSS[part]||0){
    const [x,y,z]=b.map((p,i)=>p-a[i]),[X,Y,Z]=c.map((p,i)=>p-a[i]);
    const n=[y*Z-z*Y,z*X-x*Z,x*Y-y*X],length=Math.hypot(...n);
    for(const p of [a,b,c])v.push(...p,...tone,...n.map(t=>t/length),part,swing,GLOW[part]||0,gloss);
  }
  function shell(v,rows,part,swing=0,tone,offset=0){
    const rings=rows.map(([y,a,b,w,k])=>[
      [a+k,-w],[b-k,-w],[b,-w+k],[b,w-k],[b-k,w],[a+k,w],[a,w-k],[a,-w+k]
    ].map(([x,z])=>[x,y,z+offset]));
    const tri=(a,b,c)=>face(v,a,b,c,part,swing,tone);
    for(let j=1;j<rings.length;j++){
      const lo=rings[j-1],hi=rings[j];
      for(let i=0;i<8;i++){
        const k=(i+1)%8;
        // The cabin's four corner bevels are painted pillars.
        if(part===1&&i%2){
          face(v,lo[i],hi[i],hi[k],0);face(v,lo[i],hi[k],lo[k],0);
        }else{
          tri(lo[i],hi[i],hi[k]);tri(lo[i],hi[k],lo[k]);
        }
      }
    }
    const bottom=rings[0],top=rings[rings.length-1];
    for(let i=1;i<7;i++){
      tri(bottom[0],bottom[i],bottom[i+1]);tri(top[0],top[i+1],top[i]);
    }
  }
  function axle(v,x,r,width,rolling=false){
    for(const side of [-1,1]){
      const point=(i,radius,depth)=>[x+radius*Math.cos(i*Math.PI/6),r+radius*Math.sin(i*Math.PI/6),side*depth];
      function tri(a,b,c,metal=0){
        face(v,a,side>0?b:c,side>0?c:b,2,rolling?x:0,metal?[metal,metal*1.04,metal*1.09]:[.055,.057,.065],metal?.58:0);
      }
      for(let i=0;i<12;i++){
        const outer=j=>point(j,r,width),inner=j=>point(j,r,width-r*.62),rim=j=>point(j,r*.61,width+.012);
        tri(inner(i),inner(i+1),outer(i));tri(outer(i),inner(i+1),outer(i+1));
        tri(outer(i),outer(i+1),rim(i));tri(rim(i),outer(i+1),rim(i+1));
        const hub=j=>point(j,r*.21,width+.032);
        tri(rim(i),rim(i+1),hub(i),.69);
        tri(hub(i),rim(i+1),hub(i+1),.19);
        tri(hub(i),hub(i+1),point(0,0,width+.041),.32);
      }
    }
  }
  const glass=[.075,.125,.17];
  function car(far=false){const v=[];
    if(far)box(v,-2.19,2.19,.27,.96,-.855,.855,0);
    else shell(v,[[.24,-2.09,2.08,.78,.19],[.41,-2.2,2.2,.86,.16],[.81,-2.18,2.16,.87,.15],[.96,-2.06,1.98,.8,.19]],0);
    shell(v,[[.96,-1.74,1.31,.79,.12],[1.47,-1.03,.53,.665,.1]],1,0,glass);
    shell(v,[[1.47,-1.06,.56,.68,.11],[1.54,-.92,.44,.61,.13]],0);
    for(const s of [-1,1]){
      if(far){
        box(v,s*1.39-.32,s*1.39+.32,0,.61,-.89,.89,2);
        box(v,2.19,2.21,.66,.79,s*.567-.155,s*.567+.155,3);
        box(v,-2.21,-2.19,.645,.81,s*.567-.16,s*.567+.16,4);
        continue;
      }
      axle(v,s*1.39,.34,.917,true);
      // Flared wheel arch with a narrow contrasting lip.
      for(const side of [-1,1])for(let i=0;i<8;i++){
        const point=(k,r)=>[s*1.39+r*Math.cos(k*Math.PI/8),.34+r*Math.sin(k*Math.PI/8),side*(r>.38?.882:.926)];
        const a=point(i,.355),b=point(i,.414),c=point(i+1,.414),d=point(i+1,.355);
        face(v,a,b,c,2,0,[.11,.115,.12]);face(v,a,c,d,2,0,[.11,.115,.12]);
      }
      // Waist trim, door shut lines, handles and mirror glass.
      box(v,-1.59,1.18,.936,.966,s*.806-.018,s*.806+.018,2);
      box(v,-.315,-.294,.42,.91,s*.861-.012,s*.861+.012,2);
      for(const x of [-.94,-.11])box(v,x-.087,x+.087,.778,.812,s*.873-.014,s*.873+.014,2,0,[.56,.59,.61]);
      box(v,.795,.814,1.035,1.108,s*.926-.086,s*.926+.086,1);
      // The door pillar lies on the glass, which leans in from the waist to the roof.
      const pillar=(x,y)=>[x,y,s*(.796-.125*(y-.96)/.51)];
      const lo=pillar(-.35,.96),ro=pillar(-.24,.96),rt=pillar(-.24,1.47),lt=pillar(-.35,1.47);
      if(s>0){face(v,lo,ro,rt,2,0,[.07,.07,.075]);face(v,lo,rt,lt,2,0,[.07,.07,.075]);}
      else{face(v,lo,rt,ro,2,0,[.07,.07,.075]);face(v,lo,lt,rt,2,0,[.07,.07,.075]);}
      box(v,.81,1.03,1.02,1.12,s*.89-.135,s*.89+.135,0);
      box(v,-.97,.96,.28,.35,s*.85-.02,s*.85+.02,2);
      const z=s*.567;
      box(v,2.145,2.19,.665,.79,z-.155,z+.155,3);
      box(v,-2.215,-2.16,.645,.81,z-.16,z+.16,4);
    }
    if(far)return new Float32Array(v);
    box(v,2.155,2.213,.47,.788,-.39,.39,2);
    for(const y of [.54,.625,.71])box(v,2.214,2.225,y,y+.022,-.38,.38,2,0,[.36,.39,.4]);
    for(const side of [-1,1]){
      box(v,side*2.19-.035,side*2.19+.035,.368,.434,-.716,.716,2);
      box(v,side*2.229-.008,side*2.229+.008,.459,.56,-.208,.208,2,0,[.87,.86,.78]);
    }
    box(v,-2.21,-2.18,.7,.737,-.46,.46,4);
    box(v,-2.12,-2.03,.916,.983,-.714,.714,0);
    return new Float32Array(v);}
  function person(far=false){const v=[];
    if(far){
      for(const s of [-1,1]){
        box(v,-.08,.09,0,.89,s*.09-.068,s*.09+.068,7,s);
        box(v,-.057,.065,.81,1.395,s*.22-.056,s*.22+.056,6,-s);
      }
      box(v,-.116,.135,.82,1.44,-.18,.18,6);
      box(v,-.093,.123,1.44,1.73,-.099,.099,5);
      return new Float32Array(v);
    }
    // THE FIGURE (2.3): round limbs, body and head with smooth shading. Sections [height, middle, half depth, half width].
    // A fixed colour, where one is needed, goes with accessory id 9; the others are worn by some (islandflight.js): 1 a pack,
    // 2 a cap, 3 a skirt, 4 glasses, 5 a long coat, 6 a beard. The limb sign follows the animation through sleeves, hands and shoes.
    const tube=(rows,part,swing=0,tone=[1,1,1],cz=0,id=0,sides=12,lean=0)=>{
      const at=(r,i)=>{const t=i/sides*2*Math.PI,c=Math.cos(t),q=Math.sin(t),y=r[0];return [[r[1]+r[2]*c,y,cz+lean*(y-1.1)+r[3]*q],[c/Math.max(r[2],.004),0,q/Math.max(r[3],.004)]];};
      const put=(r,i,k)=>{const [p,n]=at(r,i),o=rows[Math.max(0,k-1)],u=rows[Math.min(rows.length-1,k+1)],l=Math.hypot(n[0],n[2]),dy=Math.max(.004,u[0]-o[0]),up=-((u[2]-o[2])+(u[3]-o[3]))/2/dy,m=Math.hypot(1,up);
        v.push(...p,...tone,n[0]/l/m,up/m,n[2]/l/m,part,swing,0,id);};
      for(let k=1;k<rows.length;k++)for(let i=0;i<sides;i++)for(const [r,j] of [[k-1,i],[k,i],[k,i+1],[k-1,i],[k,i+1],[k-1,i+1]])put(rows[r],j,r);
    };
    const patch=(x0,x1,y0,y1,z0,z1,part,tone,id)=>{const n=v.length;box(v,x0,x1,y0,y1,z0,z1,part,0,tone);for(let k=n+12;k<v.length;k+=13)v[k]=id;};
    for(const s of [-1,1]){
      const z=s*.091;
      tube([[.06,-.015,.046,.043],[.2,-.018,.054,.05],[.34,-.02,.063,.057],[.48,.002,.062,.058],[.5,.002,.064,.06],[.505,.002,.07,.066],[.68,.002,.083,.076],[.88,0,.102,.088]],7,s,[1,1,1],z,0,10);
      shell(v,[[.022,-.088,.168,.05,.03],[.066,-.084,.15,.049,.028],[.115,-.07,.075,.044,.024]],7,s,[.42,.4,.4],z);
      shell(v,[[0,-.096,.182,.056,.032],[.026,-.094,.18,.055,.031]],7,s,[1.9,1.9,1.9],z);
      tube([[.87,.05,.034,.031],[.98,.02,.038,.036],[1.1,-.005,.044,.041],[1.2,-.01,.048,.044],[1.205,-.01,.051,.047],[1.24,-.012,.05,.046],[1.35,-.012,.052,.047],[1.41,-.012,.042,.036],[1.435,-.012,.014,.012]],6,-s,[1,1,1],s*.212,0,10,-s*.115);
      tube([[.765,.085,.014,.01],[.79,.08,.034,.015],[.845,.064,.04,.019],[.89,.048,.027,.025]],5,-s,[1,1,1],s*.242,0,8);
      tube([[.8,.108,.012,.01],[.85,.098,.016,.012]],5,-s,[.96,.96,.96],s*.228,0,6);
    }
    tube([[.8,0,.108,.168],[.92,0,.113,.166],[.985,0,.108,.157]],7,0,[.9,.9,.9],0,0,16);
    tube([[.93,0,.119,.172],[.97,0,.12,.17],[1.1,0,.112,.156],[1.25,.004,.127,.178],[1.35,0,.12,.194],[1.41,-.008,.092,.158],[1.445,-.014,.062,.092],[1.46,-.014,.05,.06]],6,0,[1,1,1],0,0,18);
    tube([[1.43,-.018,.058,.066],[1.485,-.012,.057,.063],[1.488,-.012,.046,.05]],6,0,[.72,.72,.74],0,0,12);
    patch(.118,.13,.97,1.36,-.008,.008,6,[.5,.5,.52],0);
    // Head and neck.
    tube([[1.42,-.012,.046,.05],[1.53,-.006,.045,.047]],5,0,[.93,.93,.93],0,0,12);
    tube([[1.497,.038,.02,.022],[1.507,.03,.05,.043],[1.535,.02,.074,.058],[1.58,.01,.089,.068],[1.635,.004,.097,.074],[1.69,0,.097,.075],[1.735,-.006,.076,.06],[1.76,-.01,.03,.026]],5,0,[1,1,1],0,0,16);
    shell(v,[[1.588,.09,.126,.013,.006],[1.6,.09,.128,.012,.005],[1.645,.092,.107,.007,.003]],5,0,[.97,.94,.93]);
    for(const s of [-1,1]){
      patch(.07,.0975,1.633,1.6465,s*.031-.0125,s*.031+.0125,5,[.93,.92,.9],9);
      patch(.09,.0992,1.633,1.6465,s*.031-.0062,s*.031+.0062,5,[.1,.075,.06],9);
      patch(.07,.1,1.6465,1.6515,s*.031-.014,s*.031+.014,5,[.72,.68,.67],0);
      patch(.07,.1015,1.664,1.6705,s*.033-.0165,s*.033+.0165,7,[.5,.4,.3],0);
      tube([[1.605,-.004,.012,.006],[1.63,-.008,.02,.009],[1.655,-.01,.018,.009],[1.667,-.008,.008,.005]],5,0,[.94,.9,.89],s*.077,0,6);
      patch(.086,.1035,1.628,1.652,s*.031-.019,s*.031+.019,7,[.06,.065,.075],4);
      patch(.0,.09,1.644,1.649,s*.076-.002,s*.076+.002,7,[.06,.065,.075],4);
    }
    patch(.085,.106,1.644,1.649,-.013,.013,7,[.06,.065,.075],4);
    patch(.07,.0985,1.555,1.5595,-.022,.022,5,[.55,.33,.32],0);patch(.07,.0995,1.5595,1.564,-.018,.018,5,[.82,.6,.58],0);
    // Hair: a cap of it, and a back section that some wear long.
    tube([[1.63,-.045,.066,.08],[1.665,-.026,.09,.084],[1.7,-.014,.105,.086],[1.745,-.012,.092,.074],[1.775,-.014,.052,.046],[1.782,-.014,.01,.01]],7,0,[.59,.39,.29],0,0,16);
    tube([[1.545,-.062,.032,.055],[1.6,-.056,.048,.072],[1.66,-.045,.066,.082]],7,0,[.59,.39,.29],0,0,12);
    const accessory=(id,build)=>{const start=v.length;build();for(let k=start+12;k<v.length;k+=13)v[k]=id;};
    accessory(1,()=>{
      shell(v,[[.99,-.25,-.1,.115,.042],[1.05,-.275,-.09,.142,.049],[1.32,-.26,-.09,.14,.046],[1.4,-.204,-.085,.104,.042]],6);
      box(v,-.3,-.26,1.05,1.2,-.1,.1,6,0,[.57,.57,.57]);
      for(const s of [-1,1])shell(v,[[1.08,.09,.128,.02,.006],[1.3,.105,.143,.02,.006],[1.42,.02,.085,.02,.006],[1.445,-.09,.02,.02,.006]],6,0,undefined,s*.115);
    });
    tube([[1.692,-.012,.112,.091],[1.725,-.012,.111,.09],[1.775,-.014,.092,.075],[1.803,-.014,.045,.04],[1.808,-.014,.01,.01]],6,0,[1,1,1],0,2,14);
    accessory(2,()=>shell(v,[[1.69,.05,.18,.074,.05],[1.7,.05,.176,.072,.05]],6));
    tube([[.5,0,.17,.2],[.7,0,.148,.19],[.88,0,.128,.182],[.96,0,.12,.174]],7,0,[1.25,1.1,1.15],0,3,16);
    tube([[.6,-.006,.16,.2],[.8,-.004,.142,.192],[.96,0,.128,.178],[1.1,0,.12,.166],[1.25,.004,.134,.186],[1.37,0,.126,.2]],6,0,[.62,.62,.66],0,5,16);
    tube([[1.493,.034,.03,.03],[1.51,.03,.058,.05],[1.545,.02,.081,.064],[1.566,.0,.09,.07]],7,0,[.5,.4,.3],0,6,14);
    return new Float32Array(v);}
  function transit(rail){
    const v=[],l=rail?13:6,w=rail?1.2:1.25,h=rail?3.3:3.05;
    shell(v,[[.33,-l+.12,l-.12,w-.07,.16],[.56,-l,l,w,.18],[h-.22,-l,l,w,.18],[h,-l+.2,l-.2,w-.15,.21]],10);
    const bays=rail?12:6,step=(2*l-.8)/bays;
    for(const s of [-1,1]){
      const z=s*w;
      for(let i=0;i<bays;i++){
        const x=-l+.4+i*step,door=i%4===1;
        box(v,x,x+step-.098,door?.58:1.34,h-.43,z-.024,z+.024,11);
        if(door)box(v,x+step*.5-.07,x+step*.5,.58,h-.43,z-.038,z+.038,2);
      }
      box(v,s*l-.06,s*l+.06,h-.33,h-.123,-.79,.79,2);
      box(v,s*l-.063,s*l+.063,h-.281,h-.215,-.51,.51,2,0,[.98,.62,.15]);
      box(v,s*l-.059,s*l+.059,.524,.61,-1.06,1.06,2);
      box(v,-l+.23,l-.23,h-.39,h-.31,z-.017,z+.017,2);
      box(v,s*l-.03,s*l+.03,1.12,h-.36,-.994,.994,rail||s>0?11:1);
      for(const a of [-.85,.85])box(v,s*l-.04,s*l+.04,.665,.87,a-.13,a+.13,s>0?3:4);
      axle(v,s*(l-2.1),rail?.39:.51,w+.045);
      if(rail)axle(v,s*3,.39,w+.045);
      box(v,s*l*.52-1.03,s*l*.52+1.03,h,h+.16,-.78,.78,8);
    }
    if(rail){
      box(v,-1.5,1.5,h,h+.25,-.7,.7,2);
      box(v,-.06,.06,h+.25,4.6,-.5,.5,8);box(v,-.1,.1,4.55,4.62,-.8,.8,8);
    }
    return new Float32Array(v);}
  function lamp(){const v=[];
    box(v,-.07,.07,0,6.4,-.07,.07,8);box(v,-.05,1.7,6.25,6.38,-.04,.04,8);box(v,1.15,1.85,6.08,6.28,-.17,.17,9);
    return new Float32Array(v);}
  // Facade parts (1.92): x out from the wall, y up from where it hangs, z along the wall.
  function balcony(){const v=[];box(v,0,1.3,-.18,0,-1.3,1.3,13);box(v,1.24,1.3,0,1,-1.3,1.3,14);for(const z of [-1.3,1.24])box(v,0,1.3,0,1,z,z+.06,14);return new Float32Array(v);}
  function awning(){const v=[],y0=.35,y1=-.2,L=1.4,W=1.45;
    // A sloping canvas from the wall out over the shop window, and the valance hanging from its edge.
    const quad=(P,n)=>{for(const i of [0,1,2,0,2,3])v.push(...P[i],1,1,1,...n,12,0,0,.1);};
    const ny=L/Math.hypot(L,y0-y1),nx=(y0-y1)/Math.hypot(L,y0-y1);
    quad([[0,y0,-W],[L,y1,-W],[L,y1,W],[0,y0,W]],[nx,ny,0]);quad([[0,y0,W],[L,y1,W],[L,y1,-W],[0,y0,-W]],[-nx,-ny,0]);
    box(v,L-.02,L,y1-.28,y1,-W,W,12);for(const z of [-W,W-.02])box(v,0,L,y1,y0,z,z+.02,12);
    return new Float32Array(v);}
  function unit(){const v=[];box(v,0,.42,0,.55,-.42,.42,15);box(v,.42,.44,.08,.47,-.3,.3,2);box(v,0,.5,-.06,0,-.45,.45,14);return new Float32Array(v);}
  function planter(){const v=[];box(v,0,.24,0,.2,-.52,.52,16);box(v,.02,.24,.2,.36,-.5,.5,17);return new Float32Array(v);}
  // Reuse a single staging buffer per population. The two ranges fill from
  // opposite ends so no instance can be duplicated or dropped at the cutoff.
  function splitDistance(src,buffer,x,z,radius,stride=STRIDE){
    if(!buffer||buffer.length<src.length)buffer=new Float32Array(src.length);
    let near=0,far=src.length;
    for(let i=0;i<src.length;i+=stride){
      const dx=src[i]-x,dz=src[i+2]-z;
      let at;
      if(dx*dx+dz*dz<radius*radius){at=near;near+=stride;}
      else{far-=stride;at=far;}
      for(let j=0;j<stride;j++)buffer[at+j]=src[i+j];
    }
    return {buffer,near:buffer.subarray(0,near),far:buffer.subarray(far,src.length)};
  }
  function meshes(){return {car:car(),person:person(),farCar:car(true),farPerson:person(true),bus:transit(false),tram:transit(true),lamp:lamp(),balcony:balcony(),awning:awning(),unit:unit(),planter:planter(),VERTEX:13};}
  /* Where the facade parts go (1.92), from buildMesh's record of each City 2.0 block (osm.js opts.meta: its outline, ground
   * floor, top, seed, wall material and facade family), on the same grid of bays and storeys the facade shaders draw the
   * windows on: balconies stacked in columns on apartments, awnings over shop windows, air conditioners and flower boxes
   * under some windows. → { balcony, awning, unit, planter }: Float32Arrays of x, y, z, heading (out from the wall),
   * variant, 0 — the street life's instance layout. style: the city's (city.js STYLES). */
  // The facade shaders' hash (islandflight.js hash), in single precision, so the parts skip the windows they leave out.
  const F=Math.fround,fr=x=>F(x-Math.floor(x));
  function hashGL(x,y){
    let p0=fr(F(x*F(.1031))),p1=fr(F(y*F(.103))),p2=fr(F(x*F(.0973)));
    const d=F(F(p0*F(p1+F(33.33)))+F(F(p1*F(p2+F(33.33)))+F(p2*F(p0+F(33.33)))));
    p0=F(p0+d);p1=F(p1+d);p2=F(p2+d);return fr(F(F(p0+p1)*p2));
  }
  const SILL={0:.215,1:.27,2:.25,3:.3,4:.3,5:.23,6:.22,7:.3},OMIT={3:0,4:0,7:.06};
  function facadeDetails(meta,style){
    const out={balcony:[],awning:[],unit:[],planter:[]},h=(a,b,c=0)=>{const x=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453;return x-Math.floor(x);};
    const hot=style==='mediterranean'||style==='metro'||style==='contemporary',flowers=style==='european'||style==='mediterranean'||style==='nordic'||style==='newengland';
    for(const m of meta){
      const {b,pts,floor,top,seed,mat,family:f}=m;if(!f)continue;
      const storey=3.5,bay=mat>3.5&&!f?6:f===7?4.2:3.2,floors=Math.floor((top-floor-.6)/storey),key=h(seed*91,3);
      const home=b.district==='residential',shop=mat===5,apt=home&&floors>=3;
      const pBal=apt?(f===4?.55:f===6?.35:f===5?.3:.15):b.district==='centre'&&f===4?.12:0;
      for(let i=0;i<pts.length;i++){
        const a=pts[i],q=pts[(i+1)%pts.length],L=Math.hypot(q[0]-a[0],q[1]-a[1]);if(L<4)continue;
        const dx=(q[0]-a[0])/L,dz=(q[1]-a[1])/L,yaw=Math.atan2(-dx,dz),a0=a[0]*dx+a[1]*dz;
        const put=(arr,c,y,v)=>{const t=c-a0;arr.push(a[0]+dx*t,y,a[1]+dz*t,yaw,v,0);};
        if(shop)for(let k=Math.ceil(a0/3.4+seed-.5);(k+.5-seed)*3.4<a0+L-1.8;k++){const c=(k+.5-seed)*3.4;if(c<a0+1.8||h(seed,k,i)<.35)continue;put(out.awning,c,floor+2.62,Math.floor(h(seed,i,7)*8));}
        for(let k=Math.ceil(a0/bay+seed*7-.5);(k+.5-seed*7)*bay<a0+L-1.4;k++){
          const c=(k+.5-seed*7)*bay;if(c<a0+1.4)continue;
          const column=h(key,k,i),stack=column<pBal&&c>a0+1.6&&c<a0+L-1.6;
          for(let fl=1;fl<floors;fl++){
            if(hashGL(F(k+F(seed)),F(fl+F(seed)))<(OMIT[f]??.14))continue; // a blank bay: no window here
            const sill=floor+storey*(fl+.59-SILL[f])-.05;
            if(stack)put(out.balcony,c,floor+storey*fl,f===5?1:f===4?2:0);
            else if(hot&&(home||f!==4&&floors<=6)&&h(seed,k*31+fl,i)<.05)put(out.unit,c+(h(k,fl,seed)-.5)*.6,sill-.62,0);
            else if(flowers&&(f===1||f===5||f===6)&&h(seed*3,k*17+fl,i)<.1)put(out.planter,c,sill-.24,Math.floor(h(k,fl,i)*8));
          }
        }
      }
    }
    for(const k in out)out[k]=new Float32Array(out[k]);
    return out;
  }
  /** Where a lamp's light falls on the street: 1.5 m out from its post along its heading. */
  const poolOf=(x,z,yaw)=>[x+Math.cos(yaw)*1.5,z+Math.sin(yaw)*1.5];
  return {create,rhythm,meshes,person,splitDistance,poolOf,facadeDetails,CARS,carModel,CITYBUS,STRIDE,RIDE};
});
