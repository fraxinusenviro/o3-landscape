/* City activity for Travel: cars on the streets, people on the sidewalks, buses and trams on their routes, and the
 * lamps and parked cars near the camera. It moves only what is near the camera (a few hundred metres), so its cost does
 * not grow with the city. How many are out follows the hour when the daily rhythm is on: the morning and evening rush
 * for traffic, midday and evening for people on foot. Plain arithmetic, no DOM or GL: islandflight.js draws what this
 * returns, and the tests drive it directly. Local metres, x east and z south, as island.js. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.OzoneCityActivity=factory();
})(typeof self==='object'?self:this,function(){
  'use strict';
  const STRIDE=6,NEAR=650,FAR=800,STATIC=420;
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
  function create(g,world,opts={}){
    const A=g.city?.activity;if(!A)return null;
    const rnd=random(opts.seed??(g.roads.length*7919+13));
    const height=world.height,deckY=world.sampleY||height;
    // The road graph: each road's length along its line, and the roads that meet at each end.
    const R=g.roads.map(r=>{const cum=[0];for(let i=1;i<r.line.length;i++)cum.push(cum[i-1]+Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]));
      return {line:r.line,cum,len:cum.at(-1),half:r.half,cls:clsOf(r),bridge:!!r.bridge,a:r.line[0].join('/'),b:r.line.at(-1).join('/')};});
    const ends=new Map(),link=(k,i,start)=>{if(!ends.has(k))ends.set(k,[]);ends.get(k).push({i,start});};
    R.forEach((r,i)=>{link(r.a,i,true);link(r.b,i,false);});
    // Roads by 200 m cell, for finding those near the camera.
    const CB=200,cells=new Map();
    R.forEach((r,i)=>{const seen=new Set();for(const [x,z] of r.line){const k=Math.floor(x/CB)+','+Math.floor(z/CB);if(seen.has(k))continue;seen.add(k);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);}
      for(let j=1;j<r.line.length;j++){const x=(r.line[j][0]+r.line[j-1][0])/2,z=(r.line[j][1]+r.line[j-1][1])/2,k=Math.floor(x/CB)+','+Math.floor(z/CB);if(!seen.has(k)){seen.add(k);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);}}});
    const zones=g.city.zones,G=g.city.G,gc=g.city.gc,districts=g.city.districts;
    const zoneAt=(x,z)=>districts[zones[clamp(Math.floor((z+g.span/2)/gc),0,G-1)*G+clamp(Math.floor((x+g.span/2)/gc),0,G-1)]]||'';
    const commerce=A.commerce/100,footW={centre:1+2*commerce,market:1+1.6*commerce,civic:.9,park:.7,residential:.45,port:.25,industrial:.15,vacant:.1};
    function point(r,s){
      s=clamp(s,0,r.len);let i=1;while(i<r.cum.length-1&&r.cum[i]<s)i++;
      const a=r.line[i-1],b=r.line[i],l=Math.max(1e-6,r.cum[i]-r.cum[i-1]),u=(s-r.cum[i-1])/l;
      return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,(b[0]-a[0])/l,(b[1]-a[1])/l];
    }
    // Which roads are near, and how long they are (km), as the camera moves.
    let near=[],nearKm=0,nearAt=null,pickCar=null,pickFoot=null;
    function refresh(x,z){
      if(nearAt&&Math.hypot(nearAt[0]-x,nearAt[1]-z)<80)return;
      nearAt=[x,z];const set=new Set(),m=Math.ceil(NEAR/CB);
      for(let i=-m;i<=m;i++)for(let j=-m;j<=m;j++)for(const k of cells.get((Math.floor(x/CB)+i)+','+(Math.floor(z/CB)+j))||[])set.add(k);
      near=[...set].filter(i=>R[i].line.some(q=>Math.hypot(q[0]-x,q[1]-z)<NEAR)||Math.hypot(...point(R[i],R[i].len/2).slice(0,2).map((v,k)=>v-[x,z][k]))<NEAR);
      nearKm=near.reduce((s,i)=>s+R[i].len,0)/1000;
      const table=w=>{let t=0;const c=near.map(i=>t+=w(i));return ()=>{const v=rnd()*t;let lo=0,hi=c.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(c[mid]<v)lo=mid+1;else hi=mid;}return near[lo];};};
      pickCar=table(i=>R[i].len*[2.2,1.5,1][R[i].cls]);
      pickFoot=table(i=>{const r=R[i],[px,pz]=point(r,r.len/2);return r.len*(footW[zoneAt(px,pz)]??.3)*(r.bridge?.3:1);});
    }
    const cars=[],people=[],transit=[];
    const SPEED=[13.5,11,8];
    function newCar(){const i=pickCar(),r=R[i];return {i,s:rnd()*r.len,dir:rnd()<.5?1:-1,v:SPEED[r.cls]*(.6+.3*rnd()),variant:Math.floor(rnd()*8),len:rnd()<.15?5.4:4.4};}
    function newPerson(){const i=pickFoot(),r=R[i];return {i,s:rnd()*r.len,dir:rnd()<.5?1:-1,side:rnd()<.5?1:-1,v:1.05+.55*rnd(),phase:rnd()*6.28,variant:Math.floor(rnd()*8),pause:0};}
    // Transit runs the length of its route and back, stopping at each stop.
    for(const [k,route] of A.routes.entries()){
      const cum=[0];for(let i=1;i<route.line.length;i++)cum.push(cum[i-1]+Math.hypot(route.line[i][0]-route.line[i-1][0],route.line[i][1]-route.line[i-1][1]));
      route.cum=cum;const count=Math.max(1,Math.round(cum.at(-1)/1600*(.5+A.transit/100)));
      for(let t=0;t<count;t++)transit.push({k,s:cum.at(-1)*(t+.5)/count,dir:t%2?-1:1,wait:0,next:null});
    }
    function routePoint(route,s){
      s=clamp(s,0,route.cum.at(-1));let i=1;while(i<route.cum.length-1&&route.cum[i]<s)i++;
      const a=route.line[i-1],b=route.line[i],l=Math.max(1e-6,route.cum[i]-route.cum[i-1]),u=(s-route.cum[i-1])/l;
      return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,(b[0]-a[0])/l,(b[1]-a[1])/l,route.half[i]];
    }
    // At the end of a road, on to another that meets it there (back the way it came only at a dead end).
    function onward(o,over){
      const r=R[o.i],key=o.dir>0?r.b:r.a,options=(ends.get(key)||[]).filter(e=>e.i!==o.i),e=options.length?options[Math.floor(rnd()*options.length)]:null;
      if(!e){o.dir=-o.dir;o.s=o.dir>0?over:r.len-over;return;}
      const n=R[e.i];o.i=e.i;o.dir=e.start?1:-1;o.s=e.start?over:n.len-over;
    }
    const out={cars:new Float32Array(0),people:new Float32Array(0),transit:new Float32Array(transit.length*STRIDE),lamps:new Float32Array(0),parked:new Float32Array(0)};
    const counts={cars:0,people:0,transit:transit.length,lamps:0,parked:0};
    let staticAt=null,hourNow=12;
    function statics(x,z){
      if(staticAt&&Math.hypot(staticAt[0]-x,staticAt[1]-z)<60)return false;
      staticAt=[x,z];
      const pick=(src,step,build)=>{const v=[];for(let k=0;k<src.length;k+=step){const px=src[k],pz=src[k+1];if(Math.abs(px-x)<STATIC&&Math.abs(pz-z)<STATIC)build(v,src,k,px,pz);}return new Float32Array(v);};
      out.lamps=pick(A.lamps,3,(v,s,k,px,pz)=>v.push(px,height(px,pz),pz,s[k+2],0,0));
      out.parked=pick(A.parked,4,(v,s,k,px,pz)=>v.push(px,height(px,pz),pz,s[k+2],s[k+3],0));
      counts.lamps=out.lamps.length/STRIDE;counts.parked=out.parked.length/STRIDE;
      return true;
    }
    function update(dt,x,z,hour){
      dt=clamp(dt||0,0,.25);hourNow=hour;refresh(x,z);
      const [tf,pf]=rhythm(hour,!!A.rhythm);
      const wantCars=near.length?Math.min(360,Math.round(A.traffic/100*20*tf*nearKm)):0;
      const wantPeople=near.length?Math.min(560,Math.round(A.pedestrians/100*26*pf*nearKm)):0;
      // Out of range: away; too many: the farthest go; too few: new ones on the near roads.
      const far=o=>{const [px,pz]=point(R[o.i],o.s);return Math.hypot(px-x,pz-z);};
      for(const list of [cars,people])for(let k=list.length-1;k>=0;k--)if(far(list[k])>FAR)list.splice(k,1);
      while(cars.length>wantCars)cars.splice(Math.floor(rnd()*cars.length),1);
      while(people.length>wantPeople)people.splice(Math.floor(rnd()*people.length),1);
      for(let n=0;cars.length<wantCars&&n<40;n++)cars.push(newCar());
      for(let n=0;people.length<wantPeople&&n<60;n++)people.push(newPerson());
      // Cars: up to the road's speed, slowing for the car ahead in the same lane and for the junction at the end.
      const lanes=new Map();for(const c of cars){const k=c.i*2+(c.dir>0?1:0);if(!lanes.has(k))lanes.set(k,[]);lanes.get(k).push(c);}
      for(const list of lanes.values())list.sort((a,b)=>(a.s-b.s)*a.dir);
      for(const list of lanes.values())list.forEach((c,k)=>{
        const r=R[c.i],lead=list[k+1],left=c.dir>0?r.len-c.s:c.s;
        let target=SPEED[r.cls]*(.85+.15*((c.variant%3)/2));
        if(left<20)target=Math.min(target,4+left*.35);
        if(lead){const gap=Math.abs(lead.s-c.s)-c.len-1.5;if(gap<20)target=Math.min(target,Math.max(0,lead.v*(gap<6?.4:1),gap<2?0:gap*.6));}
        c.v+=clamp(target-c.v,-6*dt,2.2*dt);c.s+=c.dir*c.v*dt;
        if(c.s>r.len)onward(c,c.s-r.len);else if(c.s<0)onward(c,-c.s);
      });
      for(const p of people){
        if(p.pause>0){p.pause-=dt;continue;}
        const r=R[p.i];p.s+=p.dir*p.v*dt;p.phase+=p.v*dt*2.1;
        if(p.s>r.len||p.s<0){const over=p.s>r.len?p.s-r.len:-p.s;if(rnd()<.8)onward(p,over);else{p.dir=-p.dir;p.s=clamp(p.s,0,r.len);}}
        else if(rnd()<dt*.02)p.pause=2+6*rnd();
      }
      for(const b of transit){
        const route=A.routes[b.k],L=route.cum.at(-1);
        if(b.wait>0){b.wait-=dt;continue;}
        const v=route.kind==='tram'?7.5:9,next=b.s+b.dir*v*dt;
        // A stop between here and the next step: stop there for a while.
        const stop=route.stops.find(q=>(q-b.s)*b.dir>.01&&(q-next)*b.dir<=0);
        if(stop!==undefined){b.s=stop;b.wait=9+5*rnd();continue;}
        b.s=next;if(b.s>L||b.s<0){b.dir=-b.dir;b.s=clamp(b.s,0,L);b.wait=20;}
      }
      // Instances: x, y, z, heading (radians from +x toward +z), variant, phase.
      const write=(list,place)=>{const a=new Float32Array(list.length*STRIDE);list.forEach((o,k)=>place(o,a,k*STRIDE));return a;};
      out.cars=write(cars,(c,a,j)=>{const r=R[c.i],[px,pz,dx,dz]=point(r,c.s),hx=dx*c.dir,hz=dz*c.dir,lane=r.cls<2?r.half*.3+.6:.95,X=px-hz*lane,Z=pz+hx*lane;
        a.set([X,r.bridge?deckY(X,Z):height(X,Z),Z,Math.atan2(hz,hx),c.variant+(c.len>5?8:0),c.v],j);});
      out.people=write(people,(p,a,j)=>{const r=R[p.i],[px,pz,dx,dz]=point(r,p.s),o=(r.half+1.35)*p.side,X=px-dz*o,Z=pz+dx*o;
        a.set([X,r.bridge?deckY(X,Z):height(X,Z),Z,Math.atan2(dz*p.dir,dx*p.dir),p.variant,p.pause>0?-1:p.phase],j);});
      out.transit=write(transit,(b,a,j)=>{const route=A.routes[b.k],[px,pz,dx,dz,half]=routePoint(route,b.s),hx=dx*b.dir,hz=dz*b.dir,lane=half*.3+.9,X=px-hz*lane,Z=pz+hx*lane;
        a.set([X,height(X,Z),Z,Math.atan2(hz,hx),b.k+(route.kind==='tram'?16:0),0],j);});
      counts.cars=cars.length;counts.people=people.length;
      return statics(x,z);
    }
    return {update,out,counts,rhythm:h=>rhythm(h,!!A.rhythm),lighting:A.lighting/100,commerce,routes:A.routes,lots:A.lots,
      get hour(){return hourNow;},agents:{cars,people,transit},roads:R};
  }
  /* The shapes, in islandtravel.js's prop layout (13 floats a vertex: position, colour, normal, then part, swing, glow,
   * gloss). Local metres with x forward, y up and z to the right; the vertex shader turns them by each instance's heading.
   * Parts: 0 paint (by variant), 1 glass, 2 dark trim and tyres, 3 headlight, 4 tail light, 5 skin, 6 shirt, 7 trousers,
   * 8 lamp post, 9 lamp, 10 transit paint (by route), 11 transit windows. Swing ±1 marks a leg or an arm that swings. */
  const GLOW={3:1,4:2,9:3,11:4},GLOSS={0:.55,1:.9,10:.45,11:.8};
  function box(dst,x0,x1,y0,y1,z0,z1,part,swing=0){
    const P=[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]];
    const tone=part===2?[.07,.07,.075]:part===8?[.22,.23,.24]:part===9?[.95,.9,.78]:part===3?[.9,.9,.85]:part===4?[.6,.05,.04]:part===1||part===11?[.12,.16,.2]:[1,1,1];
    for(const [f,n] of [[[0,1,2,3],[0,-1,0]],[[4,7,6,5],[0,1,0]],[[0,4,5,1],[0,0,-1]],[[3,2,6,7],[0,0,1]],[[0,3,7,4],[-1,0,0]],[[1,5,6,2],[1,0,0]]])
      for(const i of [0,1,2,0,2,3])dst.push(...P[f[i]],...tone,...n,part,swing,GLOW[part]||0,GLOSS[part]||0);
  }
  function car(){const v=[];
    box(v,-2.2,2.2,.3,.98,-.88,.88,0);box(v,-1.25,.95,.98,1.44,-.8,.8,1);box(v,-1.15,.85,1.44,1.52,-.78,.78,0);
    box(v,2.2,2.28,.3,.55,-.86,.86,2);box(v,-2.28,-2.2,.3,.55,-.86,.86,2);
    for(const x of [-1.35,1.4])for(const z of [-.92,.68])box(v,x-.32,x+.32,0,.62,z,z+.24,2);
    for(const z of [-.78,.5])box(v,2.2,2.29,.66,.84,z,z+.28,3),box(v,-2.29,-2.2,.7,.86,z,z+.28,4);
    return new Float32Array(v);}
  function person(){const v=[];
    for(const s of [-1,1])box(v,-.08,.08,0,.86,s<0?-.16:.03,s<0?-.03:.16,7,s);
    box(v,-.12,.12,.84,1.44,-.2,.2,6);
    for(const s of [-1,1])box(v,-.06,.06,.82,1.42,s<0?-.28:.2,s<0?-.2:.28,6,-s);
    box(v,-.1,.1,1.47,1.72,-.09,.09,5);
    return new Float32Array(v);}
  function bus(){const v=[];
    box(v,-6,6,.35,3.05,-1.25,1.25,10);box(v,-5.6,5.7,1.5,2.6,-1.28,1.28,11);box(v,6,6.04,1.1,2.75,-1.15,1.15,11);
    box(v,-6.04,-6,1.7,2.6,-1.05,1.05,1);
    for(const x of [-3.8,3.9])for(const z of [-1.27,.97])box(v,x-.5,x+.5,0,1,z,z+.3,2);
    for(const z of [-1.1,.8])box(v,6,6.06,.6,.85,z,z+.3,3),box(v,-6.06,-6,.6,.9,z,z+.3,4);
    return new Float32Array(v);}
  function tram(){const v=[];
    box(v,-13,13,.3,3.3,-1.2,1.2,10);box(v,-12.6,12.6,1.2,2.7,-1.23,1.23,11);box(v,13,13.04,1.1,2.8,-1.05,1.05,11);box(v,-13.04,-13,1.1,2.8,-1.05,1.05,11);
    box(v,-1.5,1.5,3.3,3.55,-.7,.7,2);box(v,-.06,.06,3.55,4.6,-.5,.5,8);box(v,-.1,.1,4.55,4.62,-.8,.8,8);
    for(const z of [-.9,.6])box(v,13,13.06,.6,.85,z,z+.3,3),box(v,-13.06,-13,.6,.85,z,z+.3,3);
    return new Float32Array(v);}
  function lamp(){const v=[];
    box(v,-.07,.07,0,6.4,-.07,.07,8);box(v,-.05,1.7,6.25,6.38,-.04,.04,8);box(v,1.15,1.85,6.08,6.28,-.17,.17,9);
    return new Float32Array(v);}
  function meshes(){return {car:car(),person:person(),bus:bus(),tram:tram(),lamp:lamp(),VERTEX:13};}
  /** Where a lamp's light falls on the street: 1.5 m out from its post along its heading. */
  const poolOf=(x,z,yaw)=>[x+Math.cos(yaw)*1.5,z+Math.sin(yaw)*1.5];
  return {create,rhythm,meshes,poolOf,STRIDE};
});
