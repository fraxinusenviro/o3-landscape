'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../island'),T=require('../islandtravel');
const p={seed:4211,relief:1,forest:'mixed',size:1000,island:I.settings()};
const g=I.generate(p),surface=T.surface(g,p),origin=I.origin(g,p);
test('first-person surface matches Studio and tile edges match at negative coordinates',()=>{
  const w=I.windowFor(g,p);
  for(let i=-450;i<450;i+=5){
    const x=i+origin[0],z=i+origin[1];
    assert.ok(Math.abs(w.height(i,i)-surface.height(x,z))<1e-5);
  }
  const a=T.mesh({x:-32,z:-32,w:32},surface),b=T.mesh({x:0,z:-32,w:32},surface);
  assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
  assert.ok(Math.max(...T.indices)<a.length/T.STRIDE);
  for(let i=0;i<=24;i++)assert.deepEqual(a.slice((i*25+24)*T.STRIDE,(i*25+25)*T.STRIDE),b.slice(i*25*T.STRIDE,(i*25+1)*T.STRIDE));
});
test('flight crosses Studio extents, clears terrain, respects the outer ocean and disallows landing on water',()=>{
  const c=T.controller(surface,...origin),s=c.s;
  for(let i=0;i<600;i++){
    c.tick({forward:1,fast:true,lift:-1},.1);
    assert.ok(s.y>=surface.sample(s.x,s.z).y+2.999);
  }
  assert.ok(origin[1]-s.z>12000);
  c.place(-1e8,-1e8);assert.ok(Math.abs(s.x)<=surface.limit);
  assert.equal(c.mode('walk'),false);assert.equal(c.mode('drive'),false);assert.equal(s.mode,'fly');
});
test('building and tree collisions apply on foot and in drive mode',()=>{
  const c=T.controller(surface,...origin),b=g.buildings[0];
  c.place(b.x,b.z);assert.equal(c.mode('walk'),false);assert.match(c.s.message,/Building/);
  assert.equal(c.mode('drive'),false);
  let tree;
  for(let i=400;i<510&&!tree;i++)for(let j=780;j<810&&!tree;j++)tree=surface.tree(i,j);
  assert.ok(tree);c.place(tree.x,tree.z);assert.equal(c.mode('walk'),false);assert.match(c.s.message,/Tree/);
});
test('both trunk roads on seed 4211 can be driven end to end without collision',()=>{
  const roads=g.roads.filter(r=>r.name==='Island road');
  assert.equal(roads.length,2);
  for(const r of roads){
    const c=T.controller(surface,...r.line[0]);c.tour([r]);
    assert.equal(c.s.mode,'drive');assert.ok(c.s.touring);
    for(let i=0;i<20000&&c.s.touring;i++)c.tick({},.1);
    assert.equal(c.s.message,'Route complete');
    const [x,z]=r.line.at(-1);assert.ok(Math.hypot(x-c.s.x,z-c.s.z)<.05);
    c.tour([r]);c.tick({forward:1},.05);assert.equal(c.s.touring,false);
  }
});
test('ground controls and brakes, deterministic bounded terrain selection',()=>{
  const c=T.controller(surface,...origin);
  assert.ok(c.mode('walk'));c.tick({forward:1},.1);assert.ok(c.s.z<origin[1]);
  assert.ok(c.mode('drive'));c.tick({forward:1},.1);c.tick({brake:true},.1);assert.equal(c.s.speed,0);
  for(const x of [-34000,-1024,0,32000])for(const agl of [2,100,6000]){
    const s={x,z:500,y:agl+250,agl};
    const list=T.tiles(s,36000);
    assert.ok(list.length<320);
    assert.equal(new Set(list.map(t=>t.id)).size,list.length);
    assert.ok(list.some(t=>t.d===0));
    assert.deepEqual(T.tiles(s,36000),list);
  }
});
test('ground cover regenerates consistently and avoids roads, walls and water',()=>{
  const i=Math.floor(origin[0]/8),j=Math.floor(origin[1]/8);
  let count=0;
  for(let x=i-2;x<=i+2;x++)for(let z=j-2;z<=j+2;z++){
    const points=surface.grassBlock(x,z);
    assert.deepEqual(points,surface.grassBlock(x,z));
    for(let n=0;n<points.length;n+=6){
      const a=surface.sample(points[n],points[n+2]);
      assert.ok(a.road>.899&&a.river>.399&&a.depth<-.059);
      assert.ok(!surface.blocked(points[n],points[n+2],.29));
      assert.ok(points[n+3]>0);
      count++;
    }
  }
  assert.ok(count>100);
  for(const name of I.names){
    const weights=T.material(name);
    assert.ok(weights.every(w=>w>=0)&&weights.reduce((a,b)=>a+b)<=1);
  }
});
test('driving responds to surface, grade and braking, and resets the view on exit',()=>{
  function start(grade,paved){
    const c=T.controller({limit:500,blocked:()=>false,trunk:()=>false,
      sample:(x,z)=>({y:100-z*grade,depth:-10,road:-2,paved})},0,0);
    assert.ok(c.mode('drive'));
    c.tick({side:1},.1);assert.equal(c.s.yaw,0);
    for(let i=0;i<10;i++)c.tick({forward:1},.1);
    return c;
  }
  const flat=start(0,true),hill=start(.2,true),gravel=start(0,false);
  assert.ok(gravel.s.speed<flat.s.speed&&hill.s.speed<flat.s.speed);
  assert.ok(hill.s.bodyPitch>.18&&hill.s.eyeY<hill.s.y);
  assert.ok(hill.s.y-hill.s.eyeY<=.321);
  hill.mode('walk');assert.equal(hill.s.bodyPitch,0);assert.equal(hill.s.eyeY,null);
  flat.tick({forward:-1},.1);assert.ok(flat.s.speed>0);
  for(let i=0;i<8;i++)flat.tick({brake:true},.1);
  assert.equal(flat.s.speed,0);
});
test('stream crossings provide a continuous driveable deck above the channel',()=>{
  assert.ok(surface.bridges.length>0);
  for(const b of surface.bridges){
    const a=surface.sample(b.x,b.z);
    assert.ok(a.river<0&&a.depth>0&&a.wadeDepth===0);
    assert.ok(a.y-a.renderY>1);
    let previous;
    for(let d=-b.margin-.5;d<=b.margin+.5;d+=.25){
      const y=surface.sample(b.x+d*b.ux,b.z+d*b.uz).y;
      if(previous!==undefined)assert.ok(Math.abs(y-previous)<.18);
      previous=y;
    }
    const c=T.controller(surface,b.x,b.z);
    assert.ok(c.mode('drive'));
    assert.ok(Math.abs(c.s.y-a.y-2.1)<1e-8);
  }
});
test('village routing follows the shared junction and completes a multi-road journey',()=>{
  const [a,,b]=g.centres,c=T.controller(surface,a.x,a.z);
  const trip=T.roadRoute(g.roads,a.x,a.z,b);
  assert.ok(trip.length>10000);
  assert.equal(trip.gap,0);
  assert.deepEqual(trip.line.at(-1),[b.x,b.z]);
  const trunk=g.roads.filter(r=>r.name==='Island road');
  assert.ok(trip.line.includes(trunk[1].line.at(-1))||
    trip.line.some(p=>p.join('/')===trunk[1].line.at(-1).join('/')));
  assert.equal(c.inspectRoute(trip.line),null);
  assert.ok(c.startRoute(trip.line));
  for(let i=0;i<30000&&c.s.touring;i++)c.tick({},.1);
  assert.equal(c.s.message,'Route complete');
  assert.ok(Math.hypot(c.s.x-b.x,c.s.z-b.z)<.05);
});
test('route starts at the nearest point and reports disconnected villages and obstructions',()=>{
  const roads=[
    {name:'Island road',line:[[0,0],[50,0],[100,0]]},
    {name:'Island road',line:[[500,0],[560,0]]}
  ];
  const trip=T.roadRoute(roads,25,4,{x:100,z:0});
  assert.deepEqual(trip,{line:[[25,0],[50,0],[100,0]],length:75,gap:4});
  assert.equal(T.roadRoute(roads,25,4,{x:560,z:0}),null);
  const c=T.controller({sample:(x)=>({y:10,depth:x>55?.6:0}),blocked:()=>false,trunk:()=>false},25,0);
  const problem=c.inspectRoute(trip.line);
  assert.equal(problem.reason,'Deep water');
  assert.ok(problem.x>55&&problem.x<55.36);
  assert.equal(c.s.mode,'fly');
});
test('a straight bridge can span a regional road node',()=>{
  const b=surface.bridges[0],offset=b.margin+1;
  const point=d=>[b.x+d*b.ux,b.z+d*b.uz];
  const road={name:'Island road',paved:b.paved,half:b.width,line:[point(-offset),point(0),point(offset)]};
  const changed=T.surface({...g,roads:[road]},p);
  assert.ok(changed.bridges.some(c=>Math.hypot(c.x-b.x,c.z-b.z)<.01));
  const at=changed.sample(b.x,b.z);
  assert.equal(at.wadeDepth,0);
  assert.ok(at.y-at.renderY>1);
});
test('nearby rocks are deterministic, terrain-bound and clear of travel corridors',()=>{
  const i=Math.floor(origin[0]/16),j=Math.floor(origin[1]/16);
  let count=0;
  for(let u=i-3;u<=i+3;u++)for(let v=j-3;v<=j+3;v++){
    const groups=surface.rockBlock(u,v);
    assert.deepEqual(groups,surface.rockBlock(u,v));
    for(const stones of groups)for(let k=0;k<stones.length;k+=6){
      const x=stones[k],z=stones[k+2],a=surface.sample(x,z);
      assert.ok(a.depth<-.079&&a.road>1.999&&a.river>-.151);
      assert.ok(!surface.blocked(x,z,.799));
      assert.ok(stones[k+3]>=.129&&stones[k+3]<=1.1);
      assert.ok(Math.abs(stones[k+1]-a.ground+.04)<.002);
      count++;
    }
  }
  assert.ok(count>25);
});
test('flight holds selected ASL and terrain-relative altitude independently',()=>{
  const c=T.controller({limit:2000,sample:(x,z)=>({y:100+x*.12,depth:-10})},0,0);
  const run=(input,n)=>{for(let i=0;i<n;i++)c.tick(input,.05);};
  c.setAltitude(220);
  run({},180);
  assert.ok(Math.abs(c.s.y-220)<.05);
  run({side:1},140);
  assert.ok(c.s.x>300);
  assert.ok(Math.abs(c.s.y-220)<.05);
  c.toggleAltitudeMode();
  const target=c.s.altitudeTarget;
  assert.ok(Math.abs(target-(c.s.y-100-c.s.x*.12))<.01);
  c.cycleSpeed();c.cycleSpeed(); // Survey
  run({side:-1},160);
  run({},160);
  assert.ok(Math.abs(c.s.y-100-c.s.x*.12-target)<.05);
  run({lift:1},40);
  const released=c.s.y;c.tick({},.05);
  run({},180);
  assert.ok(Math.abs(c.s.y-released)<.08);
});
test('flight cruise brakes cleanly, limits diagonal speed, and clears rising ground',()=>{
  const c=T.controller({limit:4000,sample:(x,z)=>({y:z<-100&&z>-350?58:0,depth:-10}),
    flightFloor:(x,z,floor)=>z<-140&&z>-190?floor+14:floor},0,0);
  c.place(0,0,12);
  c.s.cruise=true;
  for(let i=0;i<170;i++){
    c.tick({side:i<15?1:0},.05);
    const {x,y,z,speed}=c.s, floor=z<-100&&z>-350?58:0;
    const obstacle=z<-140&&z>-190?14:0;
    assert.ok(y>=floor+obstacle+2.999);
    assert.ok(speed<=T.FLIGHT_SPEEDS[1]+.001);
  }
  assert.equal(c.s.altitudeTarget,12);
  assert.ok(c.s.z<-350);
  for(let i=0;i<45;i++)c.tick({brake:true},.05);
  assert.equal(c.s.cruise,false);
  assert.ok(c.s.speed<.05);
  for(let i=0;i<140;i++)c.tick({},.05);
  assert.ok(Math.abs(c.s.y-12)<.05);
  c.place(0,0,40);c.s.cruise=true;c.tick({},.05);c.stopFlight();
  assert.equal(c.s.speed,0);
  assert.equal(c.s.cruise,false);
});

test('close gravel is stable, seated on terrain triangles and absent on pavement',()=>{
  const [x,z]=origin, i=Math.floor(x/8),j=Math.floor(z/8);
  const make=paved=>T.surface({...g,buildings:[],roads:[{line:[[i*8-20,j*8+4],[i*8+20,j*8+4]],half:6,paved}]},p);
  const lane=make(false),groups=lane.floorBlock(i,j);
  assert.deepEqual(groups,lane.floorBlock(i,j));
  assert.ok(groups[0].length>60);
  assert.equal(make(true).floorBlock(i,j)[0].length,0);
  const chips=groups[0];
  for(let k=0;k<chips.length;k+=6){
    const [px,y,pz,scale,dx,dz]=chips.slice(k,k+6);
    assert.ok(lane.sample(px,pz).depth<0&&scale>0);
    const X=(px-i*8)*.75,Z=(pz-j*8)*.75,hi=X%1+Z%1>1?1:0;
    const ax=i*8+(Math.floor(X)+hi)/.75,az=j*8+(Math.floor(Z)+hi)/.75;
    assert.ok(Math.abs(y-lane.sample(ax,az).renderY-dx*(px-ax)-dz*(pz-az))<.002);
  }
});
