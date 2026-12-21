'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../terraingen'),PW=require('../procworld');

test('settings are kept in range and in their steps; the id round-trips',()=>{
  const s=G.settings({extent:99,relief:'12',grid:300,shape:'nowhere',ridge:.333,seed:42});
  assert.equal(s.extent,72);assert.equal(s.relief,50);assert.equal(s.grid,512);assert.equal(s.shape,'massif');assert.equal(s.ridge,.33);assert.equal(s.seed,42);
  for(const o of [{},{shape:'island',sea:22,grid:768,extent:2.5,warp:1.23,valley:2.05,drops:0.7,seed:999999},{shape:'open',stream:0,steps:0,drops:0,thermal:0}]){
    const a=G.settings(o),id=G.sourceId(a);
    assert.match(id,/^proc:terrain:[a-z0-9-]+$/);assert.deepEqual(G.parseSource(id),a);
  }
  // 1536 and 2048 (1.96) are added at the end of the list, so an id made before them keeps its grid.
  for(const grid of [1536,2048]){const a=G.settings({grid});assert.equal(a.grid,grid);assert.deepEqual(G.parseSource(G.sourceId(a)),a);}
  assert.equal(G.parseSource(G.sourceId({grid:1024})).grid,1024);assert.match(G.sourceId({grid:1024}),/-gr3-/);
  assert.equal(G.parseSource('proc:hills:1:1:0:mixed'),null);assert.equal(PW.parseSource(G.sourceId({}),1000),null);
});

test('a landscape is made the same every time; erosion wears it; the sea is the base level',()=>{
  const o={grid:256,extent:1.5,relief:400,shape:'island',sea:20,seed:77,steps:12,drops:1};
  const a=G.generate(o),b=G.generate(o);
  assert.deepEqual(a.H,b.H);assert.equal(a.stages.length,4);assert.equal(a.level,80);
  assert.notDeepEqual(a.H,a.base);
  for(let k=0;k<a.H.length;k++)if(a.sea[k])assert.equal(a.H[k],a.base[k]);
  // Every land cell drains somewhere, and the largest catchment is a good share of the island.
  let land=0,mx=0;for(let k=0;k<a.H.length;k++)if(!a.sea[k]){land++;if(a.A[k]>mx)mx=a.A[k];}
  assert.ok(mx>land*a.cell*a.cell*0.01);
  for(const k of [0,255,256*255])assert.equal(a.sea[k],1);
});

test('open ground drains to the edge, and a Studio square of it samples the same heights and carries its streams',()=>{
  const r=G.generate({grid:256,extent:2,relief:500,shape:'massif',seed:5,steps:15,drops:.8});
  assert.equal(r.level,null);assert.equal(r.sea,null);
  const w=G.world(r,1000,PW),n=r.n,c=(n-1)/2;
  assert.equal(w.p.size,1000);assert.equal(w.salt,false);assert.equal(w.form,PW.LANDFORMS.hills);
  // The node at the middle of the grid, and between nodes a value between its neighbours.
  const k=Math.floor(c)*n+Math.floor(c);
  assert.ok(Math.abs(w.height((Math.floor(c)-c)*r.cell,(Math.floor(c)-c)*r.cell)-r.H[k])<1e-3);
  const lines=w.streams(1500);assert.ok(lines.length>0);
  for(const ln of lines){assert.ok(ln.length>1);assert.equal(ln.area.length,ln.length);for(let i=1;i<ln.area.length;i++)assert.ok(ln.area[i]>=ln.area[i-1]);}
});

test('glacial till (1.97): laid on the bedrock, worn faster than rock, absent by default',()=>{
  const o={grid:256,extent:2,relief:400,shape:'massif',seed:31,steps:12,drops:1};
  const none=G.generate(o);assert.equal(none.till0,null);assert.equal(none.soft,null);assert.equal(none.stages.length,4);
  assert.equal(G.parseSource('proc:terrain:sd31-gr0-ex4').till,0,'an id made before the till has none');
  const a=G.settings({...o,till:12,cover:'valleys',patch:0.3,psize:600,soft:4.5,ttalus:28});assert.deepEqual(G.parseSource(G.sourceId(a)),a);
  for(const cover of G.COVERS){
    const r=G.generate({...o,till:10,cover});
    assert.deepEqual(r.stages.map((s)=>s.id),['base','till','stream','particles','thermal'],cover);
    let laid=0,top=0;for(let k=0;k<r.H.length;k++){const t=r.till0[k];assert.ok(t>=0&&r.soft[k]>=0);if(t>0.3)laid++;if(t>top)top=t;assert.ok(Math.abs(r.stages[1].H[k]-r.stages[0].H[k]-t)<1e-3,'the till lies on the bedrock');}
    assert.ok(laid>200&&top<=12.01,cover+': '+laid+' cells, up to '+top);
  }
  // Patchy: a share of the ground, more with a larger share.
  const share=(p)=>{const r=G.generate({...o,till:10,cover:'patchy',patch:p,steps:0,drops:0,thermal:0});let c=0;for(const t of r.till0)if(t>0.3)c++;return c/r.till0.length;};
  const lo=share(0.2),hi=share(0.8);assert.ok(lo>0.05&&hi>lo+0.25,lo+' '+hi);
  // Erosion strips it: some of it is worn through to the rock, and soft till is cut deeper than rock would be.
  const t=G.generate({...o,till:10,cover:'blanket'}),hard=G.generate({...o,till:10,cover:'blanket',soft:1}),soft6=G.generate({...o,till:10,cover:'blanket',soft:6});
  let bare=0,cutSoft=0,cutHard=0;for(let k=0;k<t.H.length;k++){if(t.till0[k]>2&&t.soft[k]<0.1)bare++;cutSoft+=Math.max(0,-soft6.change[k]);cutHard+=Math.max(0,-hard.change[k]);}
  assert.ok(bare>50,'worn to rock in '+bare+' cells');assert.ok(cutSoft>cutHard*1.2,'till wears faster: '+cutSoft.toFixed(0)+' vs '+cutHard.toFixed(0));
});
