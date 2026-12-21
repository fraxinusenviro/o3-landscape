'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../erosion'),I=require('../island');

// A small cone island: land in a ring of sea, with noise so there is something to wear.
function cone(n,seed){
  const H=new Float32Array(n*n),sea=new Uint8Array(n*n);let a=seed;
  const r=()=>{a=(a*1103515245+12345)&0x7fffffff;return a/0x7fffffff;};
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i,d=Math.hypot(i-n/2,j-n/2)/(n/2);
    const h=300*(0.8-d)+15*(r()-.5);H[k]=h>0?h:-10;sea[k]=h>0?0:1;}
  return {H,sea};
}

test('strength 0 changes nothing',()=>{
  const {H,sea}=cone(64,1),h=H.slice();
  assert.equal(E.erode(H,64,30,{strength:0,fixed:sea}),null);
  assert.deepEqual(H,h);
});

test('the sea and the coast are kept; land is worn, not raised overall; the same seed gives the same ground',()=>{
  const n=96,{H,sea}=cone(n,7),h0=H.slice(),r=E.erode(H,n,30,{strength:.6,fixed:sea,seed:5});
  let vol0=0,vol=0;
  for(let k=0;k<n*n;k++){
    if(sea[k]){assert.equal(H[k],h0[k]);continue;}
    assert.ok(H[k]>0,'land stays above the sea');
    vol0+=h0[k];vol+=H[k];
  }
  assert.ok(r.stats.cut<-1,'something was cut');
  assert.ok(r.stats.fill>0,'something was laid down');
  assert.ok(Number.isFinite(vol)&&vol<vol0*1.15);
  const {H:H2,sea:s2}=cone(n,7);E.erode(H2,n,30,{strength:.6,fixed:s2,seed:5});
  assert.deepEqual(H2,H);
});

test('an island with erosion keeps its coast and area; its id carries the erosion and older ids decode to none',()=>{
  const base={seed:4211,relief:1,size:1000,forest:'mixed'};
  const a=I.generate({...base,island:I.settings({diameter:3000,settlement:0})}),b=I.generate({...base,island:I.settings({diameter:3000,settlement:0,erosion:60})});
  assert.deepEqual(b.sea,a.sea);assert.equal(b.area,a.area);
  assert.equal(a.erosion,null);assert.ok(b.erosion.cut<0);
  assert.notDeepEqual(b.H,a.H);
  const o=I.settings({diameter:3000,erosion:60}),id=I.encode(o);
  assert.match(id,/:e60$/);assert.deepEqual(I.settings(I.decode(id)),o);
  // An id written before 1.93 (no erosion) is an island without it, and is written back the same.
  const old=I.encode(I.settings({diameter:3000}));
  assert.doesNotMatch(old,/:e\d/);assert.equal(I.decode(old).erosion,0);assert.equal(I.encode(I.decode(old)),old);
  // With a biome mix as well.
  const m=I.settings({diameter:3000,erosion:35,mix:[['sprucefir',60],['meadow',40]]});
  assert.deepEqual(I.settings(I.decode(I.encode(m))),m);
  // A city's ground is not eroded, so its id is the same with or without.
  assert.equal(I.encode(I.settings({city:{preset:'harbour'},erosion:60})),I.encode(I.settings({city:{preset:'harbour'}})));
});

test('a soft layer (1.97): worn first and faster, never negative, none on the sea; without it nothing changes',()=>{
  const E=require('../erosion.js'),n=96,cell=10,H0=new Float32Array(n*n),fixed=new Uint8Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const k=y*n+x,d=Math.hypot(x-n/2,y-n/2)/(n/2);H0[k]=Math.max(0,1-d)*120+Math.sin(x*0.37)*Math.cos(y*0.29)*6;if(d>0.9){fixed[k]=1;H0[k]=0;}}
  const run=(soft,plan)=>{const H=H0.slice();const r=E.erode(H,n,cell,{strength:0.7,fixed,seed:5,soft,plan});return {H,r};};
  const a=run(),b=run();assert.deepEqual(a.H,b.H);assert.equal(a.r.soft,null);
  const S=new Float32Array(n*n).fill(4),s1=run(S),s3=run(S,{softK:5});
  for(let k=0;k<n*n;k++){assert.ok(s1.r.soft[k]>=0);if(fixed[k])assert.equal(s1.r.soft[k],0);}
  assert.equal(S[0],4,'the thickness given is not changed');
  const cut=(r)=>r.change.reduce((t,v)=>t+Math.max(0,-v),0);assert.ok(cut(s3.r)>cut(a.r),'a softer cover is worn more');
});
