'use strict';
/* City Creator 2.0, panel 6 (Urban activity): the settings in the source id, the plan city.js lays down (street lamps,
 * parked cars and car parks, bus and tram lines) and the street life cityactivity.js moves around the camera in Travel. */
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../island'),T=require('../islandtravel'),City=require('../city'),CA=require('../cityactivity');
global.OzoneIsland=I;
const config=city=>({seed:42,size:1000,relief:1,island:I.settings({city})});
const cache=new Map();
function city(c){
  const k=JSON.stringify(c);
  if(!cache.has(k)){const p=config(c),g=I.generate(p);cache.set(k,{p,g,s:T.surface(g,p)});}
  return cache.get(k);
}

test('the activity settings ride in the c2 source id and differ by preset',()=>{
  const o=I.settings({city:{preset:'harbour',traffic:90,transit:0,lighting:15,rhythm:0}});
  assert.match(I.encode(o),/-tr90-tn0-pg\d+-cm\d+-lt15-ry0-fu\d+-gd\d+-wk1-mn5-we\d+-mh\d+$/);
  assert.deepEqual(I.decode(I.encode(o)),o);
  // A 1.90 source id, made before these settings, still opens, with the preset's activity.
  const old=I.encode(I.settings({city:{preset:'village'}})).replace(/-pe\d+.*$/,'');
  assert.equal(I.decode(old).city.traffic,City.preset('village').traffic);
  const v=City.preset('village'),m=City.preset('metro');
  for(const key of ['pedestrians','traffic','transit','parking','commerce','lighting'])assert.ok(m[key]>v[key],key);
});

test('the plan: lamps on the sidewalk, parked cars at the kerb, transit lines with their stops',()=>{
  const {g,s}=city({preset:'harbour'}),A=g.city.activity;
  assert.ok(A.lamps.length/3>2000,'lamps '+A.lamps.length/3);
  assert.ok(A.parked.length/4>2000,'parked '+A.parked.length/4);
  assert.ok(A.routes.length>=1);
  for(let i=0;i<A.lamps.length;i+=3*7){
    const x=A.lamps[i],z=A.lamps[i+1],a=s.sample(x,z);
    assert.ok(a.depth<=0&&!s.blocked(x,z,.2),'a lamp on dry, open ground at '+x+','+z);
    // Facing the street: its light falls nearer the road than the post stands.
    const [px,pz]=CA.poolOf(x,z,A.lamps[i+2]);
    assert.ok(s.sample(px,pz).road<a.road,'lamp '+i/3+' faces the street');
  }
  for(let i=0;i<A.parked.length;i+=4*11)assert.ok(!s.blocked(A.parked[i],A.parked[i+1],.3),'a parked car clear of buildings');
  const ends=new Set(g.roads.flatMap(r=>[r.line[0].join('/'),r.line.at(-1).join('/')]));
  for(const r of A.routes){
    assert.ok(['bus','tram'].includes(r.kind)&&/^#[0-9a-f]{6}$/.test(r.colour));
    assert.ok(r.length>=500&&r.line.length===r.half.length);
    assert.ok(ends.has(r.line[0].join('/'))&&ends.has(r.line.at(-1).join('/')),'a line runs between road ends');
    assert.ok(r.stops.every((q,k)=>q>0&&q<=r.length&&(!k||q>r.stops[k-1])),'stops in order along the line');
  }
});

test('activity settings change what goes on in the city, never its streets or buildings',()=>{
  const a=city({preset:'village'}).g,b=city({preset:'village',traffic:100,transit:0,parking:0,lighting:0}).g;
  assert.deepEqual(b.roads,a.roads);
  assert.equal(b.buildings.length,a.buildings.length);
  assert.deepEqual(b.buildings.map(x=>x.id+x.x+x.z),a.buildings.map(x=>x.id+x.x+x.z));
  const B=b.city.activity;
  assert.equal(B.lamps.length,0);assert.equal(B.parked.length,0);assert.equal(B.lots.length,0);assert.equal(B.routes.length,0);
  assert.ok(a.city.activity.lamps.length>0);
});

test('street life: rush hour busier than the small hours, cars on the road, people on the sidewalk',()=>{
  const {g,s}=city({preset:'harbour'}),c=g.centres[0];
  const sim=CA.create(g,{height:s.height,sampleY:(x,z)=>s.sample(x,z).y},{seed:5});
  const run=(h,n=90)=>{for(let i=0;i<n;i++)sim.update(1/30,c.x,c.z,h);return {...sim.counts};};
  const rush=run(8),small=run(3.5);
  assert.ok(rush.cars>3*small.cars,'cars at 08:00 '+rush.cars+', at 03:30 '+small.cars);
  const noon=run(12.5);
  assert.ok(noon.people>3*small.people,'people at noon '+noon.people+', at 03:30 '+small.people);
  run(17.5,300);
  const o=sim.out;
  assert.equal(o.cars.length,sim.counts.cars*CA.RIDE);
  for(let i=0;i<o.cars.length;i+=CA.RIDE){
    const a=s.sample(o.cars[i],o.cars[i+2]);
    assert.ok(a.road<.3,'a car on the road');
    assert.ok(Math.abs(o.cars[i+1]-a.y)<.6,'on the ground or the deck');
    assert.ok(Math.hypot(o.cars[i]-c.x,o.cars[i+2]-c.z)<820,'near the camera');
  }
  for(let i=0;i<o.people.length;i+=CA.STRIDE)assert.ok(!s.blocked(o.people[i],o.people[i+2],.2),'a person outside the buildings');
  assert.equal(o.transit.length,sim.counts.transit*CA.RIDE);
  // Statics: lamps and parked cars near the camera only.
  assert.ok(sim.counts.lamps>0&&sim.counts.parked>0);
  for(let i=0;i<o.lamps.length;i+=CA.STRIDE)assert.ok(Math.abs(o.lamps[i]-c.x)<=420&&Math.abs(o.lamps[i+2]-c.z)<=420);
});

test('cars, buses and parked cars lie along the street\'s slope, not level',()=>{
  const {g}=city({preset:'harbour'}),c=g.centres[0],grade=.1,hill=(x,z)=>50+grade*x;
  const sim=CA.create(g,{height:hill},{seed:5});for(let i=0;i<120;i++)sim.update(1/30,c.x,c.z,8);
  let n=0;
  for(const list of [sim.out.cars,sim.out.parked,sim.out.transit])for(let i=0;i<list.length;i+=CA.RIDE){n++;
    const h=list[i+3];assert.ok(Math.abs(list[i+6]-grade*Math.cos(h))<1e-3,'the slope along it: '+list[i+6]);
    assert.ok(Math.abs(list[i+7]+grade*Math.sin(h))<1e-3,'and across it: '+list[i+7]);assert.ok(Math.abs(list[i+1]-hill(list[i]))<.01,'its wheels on the ground');}
  assert.ok(n>20,'vehicles looked at: '+n);
});

test('cars keep their distance in a lane, and with the daily rhythm off the streets stay as busy all day',()=>{
  const {g,s}=city({preset:'harbour'}),c=g.centres[0];
  const sim=CA.create(g,{height:s.height},{seed:9});
  for(let i=0;i<600;i++)sim.update(1/20,c.x,c.z,17.3);
  const lanes=new Map();
  for(const car of sim.agents.cars){const k=car.i+'/'+car.dir;if(!lanes.has(k))lanes.set(k,[]);lanes.get(k).push(car.s);}
  let close=0,pairs=0;
  for(const list of lanes.values()){list.sort((a,b)=>a-b);for(let k=1;k<list.length;k++){pairs++;if(list[k]-list[k-1]<3)close++;}}
  assert.ok(close<=Math.max(2,pairs*.1),close+' of '+pairs+' cars bumper to bumper');
  const [t3]=CA.rhythm(3,false),[t8]=CA.rhythm(8,false);
  assert.equal(t3,t8);
  const [r3,p3]=CA.rhythm(3),[r8]=CA.rhythm(8),[r17]=CA.rhythm(17.3),[,p13]=CA.rhythm(12.5);
  assert.ok(r8>r3*3&&r17>r3*3&&p13>p3*3);
});

test('cars and buses go round a corner and into the next street by degrees, and never jump',()=>{
  for(const c2 of [{preset:'harbour'},{preset:'hillside'}]){
    const {g}=city(c2),c=g.centres[0],sim=CA.create(g,{height:()=>5},{seed:5}),dt=1/30,was=new Map();let turns=0,seen=0;
    for(let i=0;i<900;i++){
      sim.update(dt,c.x,c.z,8);
      for(const [list,out,rate] of [[sim.agents.cars,sim.out.cars,1.8],[sim.agents.transit.filter(b=>sim.routes[b.k].kind==='bus'),null,4.2]])list.forEach((o,k)=>{
        const a=out||sim.out.transit,j=(out?k:sim.agents.transit.indexOf(o))*CA.RIDE,q=[a[j],a[j+2],a[j+3]],p=was.get(o);was.set(o,q);if(!p)return;seen++;if(o.turn)turns++;
        const far=Math.hypot(q[0]-p[0],q[1]-p[1]),by=Math.abs(Math.atan2(Math.sin(q[2]-p[2]),Math.cos(q[2]-p[2])));
        assert.ok(far<.6,'it went '+far.toFixed(2)+' m in a thirtieth of a second');assert.ok(by<=rate*dt+1e-3,'it turned '+by.toFixed(3)+' rad at once');
      });
    }
    assert.ok(seen>20000&&turns>500,seen+' looked at, '+turns+' in a turn');
  }
});

test('the shapes are whole triangles in the prop layout, and Atlantic Harbour has no street life',()=>{
  const M=CA.meshes();
  for(const k of ['car','person','bus','tram','lamp']){
    assert.equal(M[k].length%(3*M.VERTEX),0,k);
    for(let i=0;i<M[k].length;i+=M.VERTEX)assert.ok(Number.isFinite(M[k][i])&&M[k][i+9]>=0&&M[k][i+9]<=11,k+' part');
  }
  const legacy=I.generate(config({arch:1,density:70}));
  assert.equal(legacy.city.activity,undefined);
  assert.equal(CA.create(legacy,{height:()=>0}),null);
});

test('street meshes keep unit normals, limb signs and lights at both distances',()=>{
  const M=CA.meshes();
  for(const k of ['car','farCar','person','farPerson','bus','tram']){
    const v=M[k],swings=new Set(),lights=new Set();
    assert.equal(v.length%(3*M.VERTEX),0);
    assert.ok(v.every(Number.isFinite),k);
    for(let i=0;i<v.length;i+=M.VERTEX){
      assert.ok(Math.abs(Math.hypot(v[i+6],v[i+7],v[i+8])-1)<1e-5,k);
      swings.add(v[i+10]);lights.add(v[i+11]);
    }
    if(/person/i.test(k))assert.deepEqual(swings,new Set([-1,0,1]));
    else assert.ok(lights.has(1)&&lights.has(2),k);
  }
  assert.ok(M.farCar.length<M.car.length/3&&M.farPerson.length<M.person.length/3);
});

test('distance batches preserve complete instances when the population shrinks or crosses the cutoff',()=>{
  const src=new Float32Array([2,1,3,4,5,6, 5,2,7,8,9,10, -6,3,3,1,2,3]);
  const a=CA.splitDistance(src,null,2,3,5);
  assert.deepEqual(a.near,src.slice(0,6));
  assert.deepEqual(a.far,new Float32Array([...src.slice(12),...src.slice(6,12)]));
  const b=CA.splitDistance(src.subarray(0,12),a.buffer,5,7,5);
  assert.equal(b.buffer,a.buffer);
  assert.deepEqual(b.near,src.slice(6,12));
  assert.deepEqual(b.far,src.slice(0,6));
});

test('the door pillars lie on the leaning side glass and face outward',()=>{
  const M=CA.meshes(),v=M.car;let n=0;
  for(let i=0;i<v.length;i+=M.VERTEX){
    const [x,y,z]=v.slice(i,i+3);
    if(v[i+9]!==2||y<.959||y>1.471||x<-.351||x>-.239||Math.abs(z)<.6)continue;
    n++;
    assert.ok(Math.abs(Math.abs(z)-(.79-.125*(y-.96)/.51))<.01,'stands proud of the glass at '+y);
    assert.ok(v[i+8]*z>0);
  }
  assert.equal(n,12);
});
