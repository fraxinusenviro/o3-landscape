'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../island'),T=require('../islandtravel'),OSM=require('../osm');
const config=(seed=314,arch=314,density=100,townSeed=42)=>({
  seed,size:1000,relief:1,island:I.settings({city:{arch,density},townSeed})
});

test('city suffix is optional and round-trips independently of the Studio selection',()=>{
  assert.equal(I.encode({}),'12000:maritime:65:75:2:42:0:0:1');
  const o={...config().island,x:100,z:-82,auto:false};
  assert.deepEqual(I.decode(I.encode(o)),o);
  assert.equal(I.decode(I.encode(o)).city.arch,314);
  assert.equal(I.settings({city:{density:1000}}).city.density,125);
});

test('restyling preserves the survey, terrain and lot lines',()=>{
  const a=I.generate(config()),b=I.generate(config(314,98)),c=I.generate(config(314,98,65));
  assert.deepEqual(a.H,b.H);
  assert.deepEqual(a.city,b.city);
  assert.deepEqual(a.roads,b.roads);
  assert.deepEqual(a.buildings.map(b=>b.rings),b.buildings.map(b=>b.rings));
  assert.notDeepEqual(a.buildings,b.buildings);
  assert.deepEqual(c.city.blocks,b.city.blocks);
  assert.ok(c.buildings.length<b.buildings.length);
});

for(const seed of [1,314,8119,999999])test('occupied lots, road graph and tidal crossings, seed '+seed,()=>{
  const p=config(seed,42,100,seed),g=I.generate(p),s=T.surface(g,p),ctl=T.controller(s,0,0);
  assert.equal(g.span,4000);
  assert.equal(s.bridges.length,3);
  assert.ok(g.buildings.length>=400&&g.buildings.length<=800);
  assert.equal(g.city.parcels.length,g.buildings.length);
  assert.equal(new Set(g.buildings.map(b=>b.id)).size,g.buildings.length);
  for(const [i,b] of g.buildings.entries()){
    const lot=g.city.parcels[i];
    assert.equal(lot.id,b.parcel);
    assert.ok(s.blocked(b.x,b.z,.1));
    for(const [x,z] of b.rings[0]){
      assert.ok(x>lot.west&&x<lot.east&&z>Math.min(lot.front,lot.back)&&z<Math.max(lot.front,lot.back));
      const a=s.sample(x,z);
      assert.ok(a.depth<0&&a.road>2);
    }
  }
  for(const r of g.roads)assert.equal(ctl.inspectRoute(r.line),null,r.name);
  for(const bridge of s.bridges){
    const a=s.sample(bridge.x,bridge.z);
    assert.ok(a.depth>0&&a.deck>0&&a.wadeDepth===0);
  }
  const [a,b]=g.centres;
  for(const dest of g.centres)assert.ok(T.roadRoute(g.roads,a.x,a.z,dest));
  const route=T.roadRoute(g.roads,a.x,a.z,b);
  assert.ok(ctl.startRoute(route.line));
  for(let i=0;i<1800&&ctl.s.touring;i++)ctl.tick({},.1);
  assert.ok(Math.hypot(ctl.s.x-b.x,ctl.s.z-b.z)<.5,ctl.s.message);
});

test('Studio square and Travel agree on building geometry and elevations',()=>{
  const p=config(),g=I.generate(p),w=I.windowFor(g,p),s=T.surface(g,p),[ox,oz]=I.origin(g,p);
  assert.ok(w.buildings.length>100);
  for(const b of w.buildings){
    const original=g.buildings.find(h=>h.id===b.id);
    assert.deepEqual(b.rings[0],original.rings[0].map(([x,z])=>[x-ox,z-oz]));
    assert.equal(w.height(b.x,b.z),s.height(original.x,original.z));
  }
  const mesh=OSM.buildMesh(w.buildings,w.height);
  assert.ok(mesh.indices.length&&mesh.verts.every(Number.isFinite));
});

test('a tour visits both banks and returns to Market Square',()=>{
  const p=config(),g=I.generate(p),[market]=g.centres;
  const ctl=T.controller(T.surface(g,p),market.x,market.z);
  assert.ok(ctl.tour(g.roads,[0,4,1,3,2,0].map(i=>g.centres[i])));
  let south=false;
  for(let i=0;i<5000&&ctl.s.touring;i++){
    ctl.tick({},.1);south||=ctl.s.z>100;
  }
  assert.ok(south&&!ctl.s.touring);
  assert.ok(Math.hypot(ctl.s.x-market.x,ctl.s.z-market.z)<.5);
});
