'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../island'),PW=require('../procworld'),OSM=require('../osm'),GIS=require('../gis');
const settings=opts=>({seed:4211,relief:1,size:1000,forest:'mixed',island:I.settings(opts)});
for(const [type,diameter] of Object.entries({maritime:12000,granite:3000,lowlands:40000,highlands:8000})){
  test(type+' coast, drainage, extent, structures and Studio paint',()=>{
    const p=settings({type,diameter}),g=I.generate(p),w=I.windowFor(g,p);
    assert.ok(Math.abs(g.area/(Math.PI*(diameter/2000)**2)-1)<.02);
    for(let i=0;i<g.n;i++){
      for(const k of [i,i*g.n,i*g.n+g.n-1,g.n*(g.n-1)+i])assert.equal(g.sea[k],1);
    }
    assert.ok(Object.keys(g.share).length>=8);
    assert.ok(g.streams.length);
    for(const k of g.streams){
      const r=g.next[k];assert.ok(r>=0);
      assert.ok(g.sea[r]||g.flow[r]>=g.flow[k]);
    }
    const m=w.layout(256);
    assert.ok(m.grid.some(Boolean)&&m.brushes.every(b=>PW.BIOMES[b.b]));
    const mesh=OSM.buildMesh(w.buildings,w.height);
    assert.equal(mesh.count,w.buildings.length);assert.ok(mesh.verts.every(Number.isFinite));
    assert.equal(new Set(g.buildings.map(b=>b.id)).size,g.buildings.length);
    const s=I.sampler(g);
    for(const b of g.buildings) for(const [x,z] of b.rings[0]){
      const k=s.key(x,z);assert.ok(!g.sea[k]&&!g.lake[k]);
    }
    for(const line of w.streams(1200))assert.equal(line.area.length,line.length);
    if(type==='maritime'){
      assert.ok(w.buildings.length>5);assert.equal(g.centres.length,3);
      assert.equal(g.roads.filter(r=>r.name==='Island road').length,2);
      const land=GIS.buildLand({}, {n:256,width:p.size,depth:p.size,lat:45,lon:-63});
      for(const b of w.buildings)GIS.fillPolygon(b.rings,256,p.size,p.size,k=>{land.built[k]=255;});
      for(const r of w.roads)GIS.strokeLine(r.line,r.half,256,p.size,p.size,land.road);
      assert.ok(land.road.some(Boolean)&&land.built.some(Boolean));
    }
  });
}
test('development and local extent leave regional heights and streams invariant',()=>{
  const p=settings({diameter:3000}),g=I.generate(p),h=I.generate(settings({diameter:3000,settlement:0,forestCover:0}));
  assert.deepEqual(g.H,h.H);assert.deepEqual(g.streams,h.streams);
  assert.equal(h.buildings.length+h.roads.length,0);
  assert.ok(Object.keys(h.share).every(b=>!PW.BIOMES[b][1]));
  assert.deepEqual(I.settings(I.decode(I.encode(p.island))),p.island);
  const f=I.windowFor(g,p),t=I.windowFor(g,{...p,size:2000});
  for(let i=-350;i<350;i+=17)assert.equal(f.height(i,i),t.height(i,i));
});
