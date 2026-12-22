'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const PD=require('../planetdrive'),T=require('../islandtravel');

test('the same vehicles are available in Studio and Planet',()=>{
  const ids=['raptor','atv','wrx','bmw1m','atst'];
  assert.deepEqual(Object.keys(PD.SPECS),ids);
  const select=fs.readFileSync('index.html','utf8').match(/<select id="driveVehicle">(.*?)<\/select>/s)[1];
  assert.deepEqual(Array.from(select.matchAll(/value="([^"]+)"/g),m=>m[1]),ids);
});

test('route planning connects generated planet roads at shared towns',()=>{
  const point=a=>[Math.sin(a),0,Math.cos(a)];
  const P=Float32Array.from([0,.01,.02,.02,.03,.04,.10,.11].flatMap(point)),L=[0,3,6,8];
  const route=PD.roadRoute({P,L},10000,point(.01),point(.04));
  assert.equal(route.points.length,4);
  assert.ok(Math.abs(route.length-300)<.02);
  assert.ok(Math.abs(route.at(150)[0]-Math.sin(.025))<1e-5);
  assert.equal(PD.roadRoute({P,L},10000,point(0),point(.11)),null);
  assert.ok(PD.roadRoute({P,L},10000,point(.01)).length>90);
});

test('island tile levels keep their detail briefly when the camera crosses a split threshold',()=>{
  const split=new Set(),s={x:0,z:0,y:40,agl:40,mode:'fly'};
  T.tiles(s,10800,null,split);
  assert.ok(split.size>0);
  let retained=false;
  for(let x=1;x<90&&!retained;x++){
    const next={...s,x},fresh=new Set(),held=new Set();
    T.tiles(next,10800,null,fresh);
    T.tiles(next,10800,split,held);
    retained=[...split].some(id=>!fresh.has(id)&&held.has(id));
  }
  assert.ok(retained,'a split tiles stays resident across a small camera movement');
});

test('planet flight targets retain height above sea level and then hold terrain clearance',()=>{
  const src=fs.readFileSync('planetview.js','utf8');
  const from=src.indexOf('  const FLIGHT='),to=src.indexOf('  function syncModes()',from);
  assert.ok(from>0&&to>from);
  const R=12000,cam={pos:[0,0,R+140],pitch:0,mode:'fly'},keys=new Set();
  const len=a=>Math.hypot(...a),unit=a=>a.map(x=>x/(len(a)||1)),mix3=(a,b,s,t)=>a.map((x,i)=>x*s+b[i]*t);
  const ground=x=>45+x*300;
  const world={R,water(x,y,z,res,out){out[0]=out[1]=ground(x);return 0;}};
  const c={len,unit,mix3,cam,keys,world,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),yaw(){},
    basis(){const u=unit(cam.pos);return {h:[u[2],0,-u[0]],r:[0,1,0]};},
    slide(t,d){const u=unit(cam.pos);cam.pos=mix3(u,t,Math.cos(d/R),Math.sin(d/R)).map(x=>x*len(cam.pos));},
    document:{},$p:()=>({setAttribute(){}}),NAV:require('../controls')};
  vm.createContext(c);vm.runInContext(src.slice(from,to)+'\nthis.flight={FLIGHT,flightStep,flightTarget,flightCapture};',c);
  const {FLIGHT,flightStep,flightTarget,flightCapture}=c.flight;
  flightTarget(160);
  const step=(forward,n)=>{for(let i=0;i<n;i++)flightStep(.05,(a,b)=>a==='w'?forward:0);};
  step(1,110);
  assert.ok(unit(cam.pos)[0]>.02);
  assert.ok(Math.abs(len(cam.pos)-R-160)<.1);
  FLIGHT.mode='agl';flightCapture();
  const desired=FLIGHT.target;
  step(1,90);step(0,140);
  assert.ok(Math.abs(len(cam.pos)-R-ground(unit(cam.pos)[0])-desired)<.1);
});

test('Island loads the correct model for each vehicle, its wheels apart and the walker skinnable',async()=>{
  const loaded=[];
  const flat={v:[0,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,0,0,1,0,1,0,0,0],idx:[0,1,2],color:[.5,.5,.5,1]};
  const c={module:{exports:{}},fetch:async url=>{loaded.push(url);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0)};},
    DRIVE:{MAT:{trim:[null,[.25,18,.125,.5]]}},
    parseGLB:async()=>({parts:[flat]}),
    OzoneFigure:{parse:async()=>({out:flat.v,scale:2,foot:0,index:flat.idx,ranges:[{start:0,count:3,color:flat.color}],clips:{idle:{}}}),skin(){}}};
  vm.createContext(c);vm.runInContext(fs.readFileSync('planetdrive.js','utf8'),c);
  const api=c.module.exports;
  for(const id of ['raptor','atv','wrx']){
    const parts=await api.travelParts(id);
    // The body and four wheels apart, so the island can steer and turn the wheels (13 floats a vertex).
    assert.equal(parts.body.length+parts.wheels.reduce((n,w)=>n+w.data.length,0),39);
    assert.equal(parts.wheels.length,4);
    assert.deepEqual([...parts.body.slice(9,13)],[.25,18,.125,.5]);
    for(const w of parts.wheels){assert.equal(w.c.length,3);assert.ok(w.c.every(Number.isFinite));}
    assert.ok([...parts.body,...parts.wheels.flatMap(w=>[...w.data])].every(Number.isFinite));
  }
  // The walker is kept skinnable (drawn in its walk), centred over the vehicle.
  const walker=(await api.travelParts('atst')).walker;
  assert.ok(walker&&walker.centre.every(Number.isFinite));
  assert.deepEqual(loaded,['vehicles/raptor_4x4_mobile.glb','vehicles/atv_4x4_mobile.glb','vehicles/wrx_sti.glb','vehicles/at_st.glb']);
});
