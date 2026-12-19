'use strict';
/* City Creator 2.0 (city.js generate2): settings in the source id, the six starting cities, and a road network every
 * Travel vehicle can drive, with bridges over real water and buildings on dry ground clear of the streets. */
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../island'),T=require('../islandtravel'),PW=require('../procworld'),City=require('../city'),OSM=require('../osm');
global.OzoneIsland=I;
const config=(city,seed=42,townSeed=42)=>({seed,size:1000,relief:1,island:I.settings({city,townSeed})});

test('City 2.0 settings round-trip through the island source id, preset and custom alike',()=>{
  for(const id of City.PRESET_IDS){
    const o=I.settings({city:{preset:id}}),src=I.encode(o);
    assert.match(src,/:c2-[a-z0-9-]+$/);
    assert.deepEqual(I.decode(src),o,id);
    const p=PW.normalize({seed:7,size:1000,relief:1,island:o});
    assert.equal(PW.sourceId(PW.parseSource(PW.sourceId(p),1000)),PW.sourceId(p));
  }
  const custom=I.settings({city:{preset:'custom',pattern:'radial',setting:'mountain',pop:12345,orient:47,place:1,px:51000,pz:48000,style:'nordic'}});
  assert.deepEqual(I.decode(I.encode(custom)),custom);
  assert.equal(custom.city.v,2);
  assert.equal(I.settings({city:{preset:'harbour',pop:10**9,slope:-5}}).city.pop,500000);
  // Atlantic Harbour 1.0 is untouched: no preset, no `v`, the c1 suffix.
  assert.equal(I.settings({city:{arch:7,density:90}}).city.v,undefined);
  assert.match(I.encode(I.settings({city:{arch:7,density:90}})),/:c1-7-90$/);
});

test('the six starting cities differ in size, setting and street pattern',()=>{
  const seen=new Set();
  for(const id of Object.keys(City.PRESETS)){
    const c=City.preset(id);
    seen.add(c.setting+'/'+c.pattern+'/'+c.pop);
    assert.equal(c.preset,id);
  }
  assert.equal(seen.size,6);
  assert.ok(City.extentOf(City.preset('village'))<City.extentOf(City.preset('harbour')));
  assert.ok(City.extentOf(City.preset('harbour'))<City.extentOf(City.preset('metro')));
});

function drivable(p){
  const g=I.generate(p),s=T.surface(g,p),ctl=T.controller(s,g.centres[0].x,g.centres[0].z);
  assert.ok(g.roads.length>20&&g.buildings.length>100,'a town: '+g.roads.length+' roads, '+g.buildings.length+' buildings');
  for(const r of g.roads)assert.equal(ctl.inspectRoute(r.line),null,r.name);
  for(const b of s.bridges){const a=s.sample(b.x,b.z);assert.ok(a.depth>0&&a.deck>0&&a.wadeDepth===0);}
  for(const d of g.centres)assert.ok(T.roadRoute(g.roads,g.centres[0].x,g.centres[0].z,d),d.name);
  for(const b of g.buildings){
    assert.ok(s.blocked(b.x,b.z,.1));
    for(const [x,z] of b.rings[0]){const a=s.sample(x,z);assert.ok(a.depth<0&&a.road>1,b.id);}
  }
  assert.equal(new Set(g.buildings.map(b=>b.id)).size,g.buildings.length);
  return g;
}

for(const id of ['village','valley'])test('streets, bridges and buildings of the '+id+' are all usable in Travel',()=>{
  const g=drivable(config({preset:id}));
  assert.equal(g.city.v,2);
  assert.ok(g.city.tour.length>=2&&g.city.tour[0]===0&&g.city.tour.at(-1)===0);
});

test('a river valley town bridges its river',()=>{
  const g=I.generate(config({preset:'valley',bridges:100}));
  assert.ok(g.roads.some(r=>r.bridge));
  for(const r of g.roads.filter(r=>r.bridge))assert.equal(r.line.length,2);
});

for(const pattern of City.PATTERNS)test('the '+pattern+' street pattern makes one connected network',()=>{
  const p=config({preset:'custom',pattern,pop:6000,setting:pattern==='linear'?'valley':'coastal'},11,5);
  const g=I.generate(p);
  assert.equal(g.city.settings.pattern,pattern);
  assert.ok(g.roads.length>15,pattern+': '+g.roads.length+' roads');
  for(const d of g.centres)assert.ok(T.roadRoute(g.roads,g.centres[0].x,g.centres[0].z,d),pattern+' → '+d.name);
});

test('every setting makes land and water the city can use',()=>{
  for(const setting of City.SETTINGS){
    const g=I.generate(config({preset:'custom',setting,pop:4000},3,9));
    assert.ok(g.sea.some(Boolean)||g.lake.some(Boolean),setting+' has water');
    assert.ok(g.buildings.length>50,setting+': '+g.buildings.length+' buildings');
  }
});

test('a new architecture seed restyles the same streets and lots; the generator is repeatable',()=>{
  const a=I.generate(config({preset:'village'})),b=I.generate(config({preset:'village',arch:98})),c=I.generate(config({preset:'village'}));
  assert.deepEqual(a.roads,c.roads);
  assert.deepEqual(a.buildings,c.buildings);
  assert.deepEqual(a.roads,b.roads);
  assert.deepEqual(a.buildings.map(b=>b.rings),b.buildings.map(b=>b.rings));
  assert.notDeepEqual(a.buildings.map(b=>b.colour),b.buildings.map(b=>b.colour));
});

test('the Studio square of a City 2.0 city has its buildings, streets and smooth urban ground',()=>{
  const p=config({preset:'village'}),g=I.generate(p),w=I.windowFor(g,p),s=T.surface(g,p),[ox,oz]=I.origin(g,p);
  assert.ok(w.buildings.length>50&&w.roads.length>10);
  for(const b of w.buildings.slice(0,200)){
    const original=g.buildings.find(h=>h.id===b.id);
    assert.ok(Math.abs(w.height(b.x,b.z)-s.height(original.x,original.z))<1e-9);
  }
  assert.ok(I.urbanAt(g,ox,oz)>.9,'the square opens on the town');
  const mesh=OSM.buildMesh(w.buildings,w.height);
  assert.ok(mesh.indices.length&&mesh.verts.every(Number.isFinite));
});
