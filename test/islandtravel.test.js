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
  assert.ok(Math.max(...T.indices)<a.length/9);
  for(let i=0;i<=24;i++)assert.deepEqual(a.slice((i*25+24)*9,(i*25+25)*9),b.slice(i*225,i*225+9));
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
