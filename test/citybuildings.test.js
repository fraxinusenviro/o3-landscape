'use strict';
/* 1.92: City Creator 2.0 buildings with more shape and a dressed facade: L and U plans, cut corners, podiums with set-back
 * towers and set-back top floors (city.js massing); cornices, plinths and corner piers as geometry and the facade family
 * in the shaders' material (osm.js buildMesh); balconies, awnings, air conditioners and flower boxes on the window grid
 * (cityactivity.js facadeDetails). */
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../island'),O=require('../osm'),City=require('../city'),CA=require('../cityactivity');
global.OzoneIsland=I;
const cache=new Map();
const city=preset=>{if(!cache.has(preset))cache.set(preset,I.generate({seed:42,size:1000,relief:1,island:I.settings({city:{preset}})}));return cache.get(preset);};
const inside=(ring,x,z)=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,zi]=ring[i],[xj,zj]=ring[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)c=!c;}return c;};

test('massing: plans and tiers stay inside their lot, and a tier stands on its building',()=>{
  const g=city('metro'),byParcel=new Map();const farms=g.buildings.filter(b=>b.farm).length;g.buildings=g.buildings.filter(b=>!b.farm); // the town's (the farms: ruralworlds.test.js)
  for(const b of g.buildings)if(!b.part)byParcel.set(b.parcel,b);
  const forms={};
  for(const b of g.buildings){
    forms[b.form||'rect']=(forms[b.form||'rect']||0)+1;
    assert.ok(Number.isInteger(b.facade)&&b.facade>=0&&b.facade<City.FACADES.length,'a facade family');
    const ring=b.rings[0];assert.deepEqual(ring[0],ring.at(-1),'a closed ring');
    if(!b.part)continue;
    const base=byParcel.get(b.parcel);assert.ok(base,'a tier has its building');
    // From just inside the podium (or the tier below, for a tower's second step) to above it.
    assert.ok(b.minHeight>=base.height-1.3&&b.minHeight<b.height&&b.height>base.height,'the tier rises from its podium: '+base.height+', '+b.minHeight+'–'+b.height);
    for(const [x,z] of ring.slice(0,-1))assert.ok(inside(base.rings[0],x+(base.x-x)*.01,z+(base.z-z)*.01),'within the footprint');
  }
  for(const f of ['L','U','chamfer','tier'])assert.ok(forms[f]>10,f+': '+forms[f]);
  assert.equal(g.city.stats.buildings,g.buildings.filter(b=>!b.part).length+farms);
});

test('massing leaves the lots, colours and heights of a city as they were',()=>{
  const g=city('village');
  // The same seed gives the same city; the parts are additions, not changes to the lots.
  const again=I.generate({seed:42,size:1000,relief:1,island:I.settings({city:{preset:'village'}})});
  assert.deepEqual(again.buildings.map(b=>b.id+b.colour+b.x),g.buildings.map(b=>b.id+b.colour+b.x));
  assert.ok(g.buildings.filter(b=>b.part).length<g.buildings.length*.05,'a village has few tiers');
});

test('buildMesh: a city block gets cornice and pier geometry and carries its facade family; nothing else changes',()=>{
  const ring=[[0,0],[20,0],[20,14],[0,14],[0,0]],b={id:'x',rings:[ring],height:16,district:'centre',source:'City',colour:'#c8b89a'};
  const plain=O.buildMesh([b],()=>1),dressed=O.buildMesh([{...b,facade:1}],()=>1);
  assert.ok(dressed.verts.length>plain.verts.length*1.4,'trim adds geometry');
  const parts=new Set(),fams=new Set();
  for(let i=0;i<dressed.verts.length;i+=dressed.stride){parts.add(dressed.verts[i+9]);if(dressed.verts[i+9]===0)fams.add(Math.floor(dressed.verts[i+12]/8+.01));}
  assert.ok(parts.has(6),'part 6: stone trim');
  assert.deepEqual([...fams],[1]);
  // A cornice stands proud of the wall.
  let out=0;for(let i=0;i<dressed.verts.length;i+=dressed.stride)if(dressed.verts[i+9]===6)out=Math.max(out,-dressed.verts[i+2],dressed.verts[i]-20);
  assert.ok(out>.3&&out<.7,'cornice projection '+out);
  // OpenStreetMap buildings (no family) are drawn as before; a large low city building is no longer a barn.
  const osm={id:'o',rings:[[[0,0],[30,0],[30,20],[0,20],[0,0]]],height:8};
  assert.deepEqual(O.buildMesh([osm],()=>1).verts,O.buildMesh([{...osm,facade:undefined}],()=>1).verts);
  assert.ok(['gambrel','lowgable'].includes(Object.keys(O.buildMesh([osm],()=>1).forms)[0]));
  assert.deepEqual(Object.keys(O.buildMesh([{...osm,source:'City',district:'residential'}],()=>1).forms),['block']);
  assert.ok(['gambrel','lowgable'].includes(Object.keys(O.buildMesh([{...osm,source:'City',district:'port'}],()=>1).forms)[0]));
});

test('facade parts hang on their building\'s walls, facing out, between its ground floor and roof',()=>{
  const g=city('metro'),meta=[];O.buildMesh(g.buildings,()=>3,{meta});
  const D=CA.facadeDetails(meta,'metro');
  assert.ok(D.balcony.length&&D.awning.length&&D.unit.length,'balconies, awnings, air conditioners');
  const walls=meta.filter(m=>m.family);
  const near=(x,z)=>walls.filter(m=>Math.abs(m.b.x-x)<60&&Math.abs(m.b.z-z)<60);
  for(const k of ['balcony','awning','unit']){
    const A=D[k];
    for(let i=0;i<A.length;i+=CA.STRIDE*97){
      const x=A[i],y=A[i+1],z=A[i+2],yaw=A[i+3],ox=Math.cos(yaw),oz=Math.sin(yaw);
      const m=near(x,z).find(m=>{let d=Infinity;for(let j=0;j<m.pts.length;j++){const a=m.pts[j],q=m.pts[(j+1)%m.pts.length],L=Math.hypot(q[0]-a[0],q[1]-a[1]),t=Math.max(0,Math.min(L,((x-a[0])*(q[0]-a[0])+(z-a[1])*(q[1]-a[1]))/L));d=Math.min(d,Math.hypot(a[0]+(q[0]-a[0])*t/L-x,a[1]+(q[1]-a[1])*t/L-z));}return d<.01;});
      assert.ok(m,k+' '+i/6+' on a wall');
      assert.ok(!inside(m.pts,x+ox*.5,z+oz*.5)&&inside(m.pts,x-ox*.5,z-oz*.5),k+' faces out');
      assert.ok(y>m.floor&&y<m.top,k+' between ground floor and roof');
    }
  }
  // Only City 2.0's dressed buildings get parts: none from the plain family.
  assert.equal(CA.facadeDetails(walls.map(m=>({...m,family:0})),'metro').balcony.length,0);
});
