/* Continuous island travel. East is +x, north is -z. The camera and tile
 * sampler share one island-space surface, independent of Studio extent. */
(function(root, factory) {
  if(typeof module==='object' && module.exports) module.exports=factory(require('./island'),require('./procworld'),require('./controls'));
  else root.IslandTravel=factory(root.OzoneIsland,root.OzoneProcWorld,root.OzoneControls);
})(typeof self==='object'?self:this,function(I,PW,NAV){
  'use strict';
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const bin=(x,z)=>Math.floor(x/64)+65536*Math.floor(z/64);
  function bins(){
    const map=new Map();
    return {
      add(item,x0,z0,x1,z1){
        for(let i=Math.floor(x0/64);i<=Math.floor(x1/64);i++)
          for(let j=Math.floor(z0/64);j<=Math.floor(z1/64);j++){
            const id=i+65536*j;
            if(!map.has(id))map.set(id,[]);
            map.get(id).push(item);
          }
      },
      get:(x,z)=>map.get(bin(x,z))
    };
  }
  function nearWall(ring,x,z,radius){
    let inside=false;
    for(let i=1;i<ring.length;i++){
      const [a,b]=ring[i-1],[u,v]=ring[i],dx=u-a,dz=v-b;
      const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1);
      if((x-a-t*dx)**2+(z-b-t*dz)**2<=radius*radius)return true;
      if((b>z)!==(v>z)&&x<a+dx*(z-b)/dz)inside=!inside;
    }
    return inside;
  }
  function surface(g,p){
    const {key,swell}=I.sampler(g);
    const world=I.windowFor(g,{...p,size:g.span,island:{...p.island,auto:false,x:0,z:0}});
    const roads=bins(),homes=bins(),streams=bins(),crossings=bins(),bridges=[];
    // Soften regional raster boundaries without moving water or the drainage model.
    const offset=PW.makeNoise(p.seed+419);
    function cover(x,z,k){
      if(!g.biome[k])return 0;
      const scale=g.cell*.82;
      return g.biome[key(x+scale*offset(x/61,z/63),z+scale*offset(z/79,x/51))]||g.biome[k];
    }
    function segment(index,[x,z],[u,v],half,paved){
      const dx=u-x,dz=v-z,pad=half+6;
      index.add({x,z,dx,dz,len2:dx*dx+dz*dz||1,half,paved},
        Math.min(x,u)-pad,Math.min(z,v)-pad,Math.max(x,u)+pad,Math.max(z,v)+pad);
    }
    // A home's bin reaches past its walls: 22 m, or half a large footprint's diagonal and a little more.
    for(const b of g.buildings){const r=Math.max(22,Math.hypot(b.w||0,b.depth||0)/2+4);homes.add(b,b.x-r,b.z-r,b.x+r,b.z+r);}
    const pt=k=>[k%g.n*g.cell-g.span/2,Math.floor(k/g.n)*g.cell-g.span/2];
    for(const k of g.streams)segment(streams,pt(k),pt(g.next[k]),.55+1.1*Math.sqrt(g.flow[k]/1e6),false);
    for(const road of g.roads){
      for(let i=1;i<road.line.length;i++)segment(roads,road.line[i-1],road.line[i],road.half,road.paved);
      if(road.bridge&&road.city){
        // A city bridge is one straight span between its two ends (Atlantic Harbour's all run south).
        const [[x0,z0],[x1,z1]]=road.line,length=Math.hypot(x1-x0,z1-z0),ux=(x1-x0)/length,uz=(z1-z0)/length;
        const x=(x0+x1)/2,z=(z0+z1)/2,margin=length/2;
        const bridge={x,z,ux,uz,margin,halfSpan:margin-5,width:road.half,paved:true,city:true};
        crossings.add(bridge,Math.min(x0,x1)-road.half*Math.abs(uz),Math.min(z0,z1)-road.half*Math.abs(ux),Math.max(x0,x1)+road.half*Math.abs(uz),Math.max(z0,z1)+road.half*Math.abs(ux));
        bridges.push(bridge);
        continue;
      }
      if(road.name==='Driveway'||g.city)continue;
      // A regional grid node on a straight road is not a physical break.
      // Extend the search across those nodes so a deck can straddle one.
      const points=[];
      for(const point of road.line){
        if(points.length>=2){
          const [a,b]=points.slice(-2),dx=b[0]-a[0],dz=b[1]-a[1];
          const ex=point[0]-b[0],ez=point[1]-b[1];
          if(Math.abs(dx*ez-dz*ex)<1e-6&&dx*ex+dz*ez>0)points.pop();
        }
        points.push(point);
      }
      for(let i=1;i<points.length;i++)addCrossings(road,points[i-1],points[i]);
    }
    function addCrossings(road,start,end){
      const [x,z]=start,dx=end[0]-x,dz=end[1]-z,length=Math.hypot(dx,dz);
      if(length<10)return;
      const ux=dx/length,uz=dz/length;
      const candidates=new Set();
      for(let along=0;along<=length+32;along+=32){
        const d=Math.min(along,length);
        for(const stream of streams.get(x+d*ux,z+d*uz)||[])candidates.add(stream);
      }
      for(const stream of candidates){
        const cross=ux*stream.dz-uz*stream.dx;
        const sine=Math.abs(cross)/Math.sqrt(stream.len2);
        if(sine<.35)continue;
        const sx=stream.x-x,sz=stream.z-z;
        const along=(sx*stream.dz-sz*stream.dx)/cross;
        const t=(sx*uz-sz*ux)/cross;
        if(t<0||t>1||along<=0||along>=length)continue;
        const halfSpan=(stream.half+1.3+road.half*Math.sqrt(1-sine*sine))/sine;
        const margin=halfSpan+4;
        if(along<margin||length-along<margin)continue;
        const cx=x+along*ux,cz=z+along*uz;
        if(world.height(cx,cz)<1||g.lake[key(cx,cz)]||crossings.get(cx,cz)?.some(b=>Math.hypot(b.x-cx,b.z-cz)<b.margin+margin))continue;
        const bridge={x:cx,z:cz,ux,uz,halfSpan,margin,width:road.half,paved:road.paved};
        const pad=margin+road.half+2;
        crossings.add(bridge,cx-pad,cz-pad,cx+pad,cz+pad);
        bridges.push(bridge);
      }
    }
    function deckHeight(bridge,along,side){
      const {x,z,ux,uz,halfSpan,margin}=bridge;
      if(bridge.city){
        const t=clamp(.5+.5*along/margin,0,1);
        return (1-t)*world.height(x-margin*ux-side*uz,z-margin*uz+side*ux)+t*world.height(x+margin*ux-side*uz,z+margin*uz+side*ux)+4*t*(1-t)*1.4;
      }
      const blend=clamp((margin-Math.abs(along))/(margin-halfSpan),0,1);
      return world.height(x+along*ux-side*uz,z+along*uz+side*ux)+1.1*blend*blend*(3-2*blend);
    }
    function deckAt(x,z){
      for(const b of crossings.get(x,z)||[]){
        const dx=x-b.x,dz=z-b.z,along=dx*b.ux+dz*b.uz,side=dz*b.ux-dx*b.uz;
        if(Math.abs(along)<b.margin&&Math.abs(side)<=b.width)return deckHeight(b,along,side);
      }
      return -Infinity;
    }
    function edge(index,x,z,out){
      let best=6;
      const items=index.get(x,z);
      if(items)for(const s of items){
        const a=x-s.x,b=z-s.z,t=clamp((a*s.dx+b*s.dz)/s.len2,0,1);
        const d=Math.sqrt((a-s.dx*t)**2+(b-s.dz*t)**2)-s.half;
        if(d<best){best=d;if(out)out.paved=s.paved;}
      }
      return best;
    }
    function blocked(x,z,radius){
      return !!homes.get(x,z)?.some(b=>nearWall(b.rings[0],x,z,radius));
    }
    function sample(x,z,o={}){
      const k=key(x,z),h=world.height(x,z);
      o.biome=cover(x,z,k);
      o.paved=false;
      o.road=edge(roads,x,z,o);
      o.river=edge(streams,x,z);
      o.water=Math.max(0,g.lake[k]);
      // Lower the visible stream surface slightly below the adjacent bank.
      o.deck=deckAt(x,z);
      const stream=o.river<0&&h>0&&(o.road>.1||o.deck>-Infinity);
      o.marine=!stream&&!g.lake[k]&&h<.6?swell(x,z):0;
      o.ground=h;
      o.depth=stream?Math.max(o.water-h,.12):o.water-h;
      o.renderY=stream?Math.max(h-.18,o.water):Math.max(h,o.water);
      o.y=Math.max(stream?h-.3:h,o.water,o.deck);
      o.wadeDepth=o.deck>=o.y?0:o.depth;
      return o;
    }
    // Fixed lattice and independent hashes keep the same tree in every tile.
    const mix=(i,j,s)=>{
      let k=Math.imul(i,1597334677)^Math.imul(j,3812015801)^Math.imul(p.seed+s,2246822519);
      k=Math.imul(k^(k>>>16),0x7feb352d);k=Math.imul(k^(k>>>15),0x846ca68b);
      return ((k^(k>>>16))>>>0)/4294967296;
    };
    function tree(i,j){
      let x=(i+.12+.76*mix(i,j,1))*6,z=(j+.12+.76*mix(i,j,2))*6;
      let b=I.names[cover(x,z,key(x,z))];
      // Street trees occupy the boulevard beyond the sidewalk. Test
      // each footprint, including warehouses with wide frontages.
      if(g.city&&b==='meadow'&&(g.city.v===2?I.urbanAt(g,x,z)>.5:Math.abs(x)<640&&Math.abs(z)<565)){
        const verge=edge(roads,x,z);
        if(verge>2.9&&verge<5.6&&mix(i,j,3)<.66&&!blocked(x,z,3.4)){
          return {x,z,y:world.height(x,z),h:6+5*mix(i,j,5),broad:true,model:1,tone:mix(i,j,6)};
        }
      }
      // An orchard's trees stand on the lattice itself: rows 6 m apart, each tree a little under 5 m.
      if(b==='orchard'||I.names[cover((i+.5)*6,(j+.5)*6,key((i+.5)*6,(j+.5)*6))]==='orchard'){x=(i+.5)*6;z=(j+.5)*6;b=I.names[cover(x,z,key(x,z))];
        if(b!=='orchard'||mix(i,j,3)>.94||edge(roads,x,z)<2.6||edge(streams,x,z)<1.3)return null;if(homes.get(x,z)?.some(h=>(x-h.x)**2+(z-h.z)**2<18**2))return null;
        const y=world.height(x,z);if(y<=Math.max(0,g.lake[key(x,z)])+.15)return null;return {x,z,y,h:4.2+1.2*mix(i,j,5),broad:true,model:1,tone:mix(i,j,6)};}
      const def=PW.BIOMES[b];
      const stand=offset(x/86,z/86);
      if(!def?.[1]||mix(i,j,3)>def[2]*(1+.42*stand)||edge(roads,x,z)<2.6||edge(streams,x,z)<1.3)return null;
      if(homes.get(x,z)?.some(h=>(x-h.x)**2+(z-h.z)**2<18**2))return null;
      const y=world.height(x,z);
      if(y<=Math.max(0,g.lake[key(x,z)])+.15)return null;
      const broad=b==='hardwood'||b==='birch'||((b==='mixedwood'||b==='floodplain')&&mix(i,j,4)>.48);
      const model=b==='hemlock'?2:b==='birch'?3:+broad;
      const height=b==='krummholz'?3:b==='swamp'?9:b==='birch'?13:b==='pine'||b==='hemlock'?22:17;
      return {x,z,y,h:height*(.63+.52*mix(i,j,5)+.25*stand),broad,model,tone:mix(i,j,6)};
    }
    function trunk(x,z,r){
      for(let i=Math.floor((x-r)/6);i<=Math.floor((x+r)/6);i++)
        for(let j=Math.floor((z-r)/6);j<=Math.floor((z+r)/6);j++){
          const t=tree(i,j);if(t&&t.h>4&&(x-t.x)**2+(z-t.z)**2<r*r)return true;
        }
      return false;
    }
    // A half-metre lattice, streamed in 8 m blocks. Keep the road
    // shoulder, open water, bare substrates and building footprints clear.
    function grassBlock(i,j){
      const points=[],a={};
      for(let u=i*16;u<i*16+16;u++)for(let v=j*16;v<j*16+16;v++){
        const x=(u+mix(u,v,11))*.5,z=(v+mix(u,v,12))*.5;
        sample(x,z,a);
        const [woods,heath,rock,sand]=materials[a.biome];
        if(rock||sand||a.depth>-.06||a.river<.4||a.road<(g.city?2.7:.9)||blocked(x,z,.3))continue;
        const patch=offset(x/4,z/4);
        if(mix(u,v,13)>.86-.38*woods+.42*patch)continue;
        const wet=['marsh','saltmarsh','fen','floodplain'].includes(I.names[a.biome]);
        const h=(.16+.27*mix(u,v,14))*(1-.3*woods+.24*patch)*(wet?1.55:1);
        points.push(x,a.ground-.035,z,h,wet?2:heath,mix(u,v,15));
      }
      return new Float32Array(points);
    }
    // Small colonies on the forest floor. Use the same half-metre sites
    // already cleared of water, buildings and roads by grassBlock.
    function fernSites(points) {
      const groups=[[],[]];
      for(let k=0;k<points.length;k+=6){
        const x=points[k],z=points[k+2],r=points[k+5];
        if(r>.036||offset(x*.15,z*.15)<.06)continue;
        const id=I.names[g.biome[key(x,z)]];
        const wet=id==='swamp'||id==='floodplain';
        if(!wet&&!['mixedwood','hardwood','birch','hemlock','sprucefir'].includes(id))continue;
        groups[+wet].push(x,points[k+1],z,.28+8.6*r+(wet?.14:0),+wet,r/.036);
      }
      return groups;
    }
    function flightFloor(x,z,base){
      let floor=base;
      for(const b of homes.get(x,z)||[]){
        if(nearWall(b.rings[0],x,z,2))floor=Math.max(floor,world.height(b.x,b.z)+(b.height||6)+4);
      }
      for(let i=Math.floor((x-4)/6);i<=Math.floor((x+4)/6);i++){
        for(let j=Math.floor((z-4)/6);j<=Math.floor((z+4)/6);j++){
          const t=tree(i,j);
          if(t&&Math.hypot(t.x-x,t.z-z)<Math.max(1.5,.24*t.h))floor=Math.max(floor,t.y+t.h);
        }
      }
      return floor;
    }
    // Embed low stones in the same heightfield as trees.
    function rockBlock(i,j){
      const groups=[[],[],[],[],[]],a={};
      for(let u=i*8;u<i*8+8;u++)for(let v=j*8;v<j*8+8;v++){
        const x=(u+mix(u,v,21))*2,z=(v+mix(u,v,22))*2;
        sample(x,z,a);
        if(a.depth>-.08||a.road<(g.city?2.7:2)||a.river<-.15||blocked(x,z,.8))continue;
        if(I.names[a.biome]==='wavecut' && a.ground<5){
          // Parallel beds with individually rotated cobbles lodged in the gaps.
          const strike=.22+.16*offset(x/83,z/83),broken=mix(u,v,24);
          const shelf=broken>.48,shape=shelf?(broken>.76?4:3):0;
          const size=shelf?1.15+2.1*mix(u,v,25):.13+.46*mix(u,v,25);
          if(mix(u,v,23)<.68&&!blocked(x,z,size*.6)&&a.road>size*.6)
            groups[shape].push(x,a.ground-.04,z,size,1,shelf?strike+.04*mix(u,v,26):mix(u,v,26));
          continue;
        }
        const [,heath,rock,sand]=materials[a.biome];
        const bank=a.river<1.5,coast=sand&&a.ground<6;
        const density=rock?.46:bank?.30:coast?.18:heath?.09:.018;
        if(mix(u,v,23)>density)continue;
        const size=.13+(rock?.97:.48)*mix(u,v,24)**2;
        const shape=bank||coast?0:rock?1:2;
        groups[shape].push(x,a.ground-.04,z,size,0,mix(u,v,25));
      }
      return groups.map(points=>new Float32Array(points));
    }
    return {sample,blocked,tree,trunk,grassBlock,fernSites,rockBlock,flightFloor,bridges,deckHeight,height:world.height,limit:g.span/2-2};
  }
  // Trunk roads share exact regional-grid nodes at their junctions.
  // Insert the current position projected onto the nearest road segment.
  function roadRoute(roads, x, z, destination){
    const nodes=new Map();
    function node(point){
      const key=point.join('/');
      if(!nodes.has(key))nodes.set(key,{point,links:[]});
      return nodes.get(key);
    }
    let nearest=null;
    for(const road of roads){
      if(!road.city&&road.name!=='Island road')continue;
      for(let i=1;i<road.line.length;i++){
        const a=node(road.line[i-1]),b=node(road.line[i]);
        if(a===b)continue;
        a.links.push(b);b.links.push(a);
        const dx=b.point[0]-a.point[0],dz=b.point[1]-a.point[1];
        const t=clamp(((x-a.point[0])*dx+(z-a.point[1])*dz)/(dx*dx+dz*dz),0,1);
        const point=[a.point[0]+t*dx,a.point[1]+t*dz];
        const gap=Math.hypot(x-point[0],z-point[1]);
        if(!nearest||gap<nearest.gap)nearest={a,b,t,point,gap};
      }
    }
    const end=nodes.get([destination.x,destination.z].join('/'));
    if(!nearest||!end)return null;
    const start=nearest.t===0?nearest.a:nearest.t===1?nearest.b:{point:nearest.point,links:[nearest.a,nearest.b]};
    const previous=new Map([[start,null]]);
    if(roads.some(r=>r.city)){
      // Urban blocks form loops. Minimise metres travelled, including a
      // partial first link when the driver is between junctions.
      // A binary heap keeps this quick on a city of thousands of junctions.
      const distance=new Map([[start,0]]),heap=[[0,start]];
      const push=item=>{heap.push(item);for(let i=heap.length-1;i;){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
      const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;for(let i=0;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
      while(heap.length){
        const [du,u]=pop();
        if(du>distance.get(u))continue;
        if(u===end)break;
        for(const v of u.links){
          const d=du+Math.hypot(u.point[0]-v.point[0],u.point[1]-v.point[1]);
          if(d>=(distance.get(v)??Infinity))continue;
          distance.set(v,d);previous.set(v,u);push([d,v]);
        }
      }
    }else{
      // Island roads form a tree, so there is only one path.
      const queue=[start];
      for(let i=0;i<queue.length&&!previous.has(end);i++){
        for(const next of queue[i].links)if(!previous.has(next)){
          previous.set(next,queue[i]);queue.push(next);
        }
      }
    }
    if(!previous.has(end))return null;
    const line=[];
    for(let current=end;current;current=previous.get(current))line.push(current.point);
    line.reverse();
    let length=0;
    for(let i=1;i<line.length;i++)length+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);
    return {line,length,gap:nearest.gap};
  }
  // The walker's eye and pace and the flight speeds are the application's (controls.js), the same on a planet.
  const FLIGHT_SPEEDS=Object.freeze([...NAV.FLIGHT_SPEEDS]),EYE=NAV.EYE;
  const FLIGHT_CLEARANCE=3,FLIGHT_CEILING=12000;
  function controller(surface,x,z){
    const s={x,z,y:0,mode:'fly',yaw:0,pitch:-.42,speed:0,message:''};
    const at=()=>surface.sample(s.x,s.z);
    s.vehicle={WB:3.57,half:[1.18,2.95],eye:[0,2.1,0],cam:[1.9,8.6],top:1.08};
    s.altitudeMode='asl';s.speedIndex=1;
    let vx=0,vz=0;
    function altitudeDatum(){
      return s.altitudeMode==='agl'?at().y:0;
    }
    function setAltitude(value){
      if(s.mode!=='fly'||!Number.isFinite(value))return;
      s.altitudeTarget=clamp(value,s.altitudeMode==='agl'?FLIGHT_CLEARANCE:0,FLIGHT_CEILING);
    }
    function nudgeAltitude(delta){
      setAltitude(s.altitudeTarget+delta);
    }
    function toggleAltitudeMode(){
      if(s.mode!=='fly')return;
      s.altitudeMode=s.altitudeMode==='agl'?'asl':'agl';
      setAltitude(s.y-altitudeDatum());
    }
    function cycleSpeed(){
      s.speedIndex=(s.speedIndex+1)%FLIGHT_SPEEDS.length;
    }
    function stopFlight(){
      if(s.mode!=='fly')return;
      s.cruise=false;vx=vz=0;s.speed=0;s.verticalSpeed=0;
      setAltitude(s.y-altitudeDatum());
    }
    function fly(input,dt){
      const axis=key=>clamp(input[key]||0,-1,1);
      const turn=axis('turn'),lift=axis('lift');
      const direct=axis('forward'),side=axis('side');
      if(direct<0||input.brake)s.cruise=false;
      s.yaw+=turn*1.65*dt;
      s.pitch=clamp(s.pitch+axis('pitch')*dt,-1.53,1.42);
      const forward=s.cruise?1:direct;
      const scale=Math.max(1,Math.hypot(forward,side));
      const max=input.fast?NAV.FLIGHT_BOOST:FLIGHT_SPEEDS[s.speedIndex];
      const east=Math.sin(s.yaw),north=Math.cos(s.yaw);
      const targetX=input.brake?0:(forward*east+side*north)*max/scale;
      const targetZ=input.brake?0:(side*east-forward*north)*max/scale;
      const response=1-Math.exp(-(input.brake?15:5)*dt);
      vx+=(targetX-vx)*response;vz+=(targetZ-vz)*response;
      if(!forward&&!side&&Math.hypot(vx,vz)<.04)vx=vz=0;
      const startX=s.x,startZ=s.z;
      const x=clamp(s.x+vx*dt,-surface.limit,surface.limit),z=clamp(s.z+vz*dt,-surface.limit,surface.limit);
      const boundary=x!==s.x+vx*dt||z!==s.z+vz*dt;
      if(x!==s.x+vx*dt)vx=0;
      if(z!==s.z+vz*dt)vz=0;
      s.x=x;s.z=z;s.speed=Math.hypot(vx,vz);
      const floor=at().y;
      const limit=input.fast?55:s.speedIndex===0?9:24;
      if(lift){
        if(!s.lifting)setAltitude(s.y-altitudeDatum());
        nudgeAltitude(lift*limit*dt);
      }else if(s.lifting){
        setAltitude(s.y-altitudeDatum());
      }
      s.lifting=!!lift;
      const planned=clamp(altitudeDatum()+s.altitudeTarget,floor+FLIGHT_CLEARANCE,FLIGHT_CEILING);
      let safe=floor+FLIGHT_CLEARANCE;
      const obstacle=surface.flightFloor?.(x,z,floor)??floor;
      safe=Math.max(safe,obstacle+FLIGHT_CLEARANCE);
      const segments=Math.ceil(Math.hypot(x-startX,z-startZ)/4);
      for(let i=1;i<segments;i++){
        const px=startX+(x-startX)*i/segments,pz=startZ+(z-startZ)*i/segments;
        const ground=surface.sample(px,pz).y;
        safe=Math.max(safe,(surface.flightFloor?.(px,pz,ground)??ground)+FLIGHT_CLEARANCE);
      }
      let anticipate=safe;
      // Look beneath the flight path so the floor can raise the camera
      // before a ridge. Leave the selected altitude intact for open terrain.
      for(const time of [.18,.42,.8]){
        const px=clamp(x+vx*time,-surface.limit,surface.limit),pz=clamp(z+vz*time,-surface.limit,surface.limit);
        const ground=surface.sample(px,pz).y;
        const top=surface.flightFloor?.(px,pz,ground)??ground;
        anticipate=Math.max(anticipate,top+FLIGHT_CLEARANCE);
      }
      const target=clamp(Math.max(planned,anticipate),safe,FLIGHT_CEILING);
      const rate=clamp((target-s.y)*2.8,-limit,anticipate>planned?Math.max(60,limit):limit);
      const smooth=1-Math.exp(-7*dt);
      const vertical=s.verticalSpeed+(rate-s.verticalSpeed)*smooth;
      const y=clamp(s.y+vertical*dt,safe,FLIGHT_CEILING);
      s.verticalSpeed=dt?(y-s.y)/dt:0;
      s.y=y;
      s.message=boundary?'Ocean boundary':anticipate>altitudeDatum()+s.altitudeTarget+.5?'Clearance assist':'';
    }
    // Optional guided drive along the generated network. Keep arc length
    // in metres. Manual input takes over at the current speed and position.
    let route=null;
    function stopTour(){route=null;s.touring=false;}
    function tour(roads,stops){
      if(s.touring){stopTour();s.speed=0;return;}
      if(stops?.length){
        const trip=[];
        let x=s.x,z=s.z;
        for(const stop of stops){
          const leg=roadRoute(roads,x,z,stop);
          if(!leg){s.message='No road connection';return;}
          trip.push(...leg.line.slice(trip.length?1:0));
          x=stop.x;z=stop.z;
        }
        return startRoute(trip);
      }
      let best=Infinity,line=null;
      for(const r of roads)if(r.city||r.name==='Island road'){
        for(const reverse of [false,true]){
          const [x,z]=r.line[reverse?r.line.length-1:0];
          const d=Math.hypot(x-s.x,z-s.z);
          if(d<best){best=d;line=reverse?r.line.slice().reverse():r.line;}
        }
      }
      if(line)startRoute(line);
    }
    function inspectRoute(line){
      let [x,z]=line[0],height=surface.sample(x,z).y;
      let reason=groundCheck(x,z,true);
      if(reason)return {x,z,reason};
      for(let i=1;i<line.length;i++){
        const [a,b]=line[i-1],[u,v]=line[i],length=Math.hypot(u-a,v-b);
        if(!length)continue;
        const count=Math.ceil(length/.35),step=length/count;
        for(let k=1;k<=count;k++){
          x=a+(u-a)*k/count;z=b+(v-b)*k/count;
          const next=surface.sample(x,z).y;
          reason=groundCheck(x,z,true);
          if(reason||Math.abs(next-height)>.7*step+.0001)return {x,z,reason:reason||'Steep slope'};
          height=next;
        }
      }
      return null;
    }
    function startRoute(line){
      if(line.length<2){s.message='Already at destination';return false;}
      const [x,z]=line[0];
      const reason=groundCheck(x,z,true);
      if(reason){s.message='Route blocked · '+reason;return false;}
      s.x=x;s.z=z;mode('drive');
      const distances=[0];
      for(let j=1;j<line.length;j++){
        const [a,b]=line[j-1],[u,v]=line[j];
        distances.push(distances[j-1]+Math.hypot(u-a,v-b));
      }
      const length=distances[distances.length-1];
      function point(distance){
        let a=0,b=line.length-1;
        while(b-a>1){const m=(a+b)>>1;if(distances[m]<distance)a=m;else b=m;}
        const t=clamp((distance-distances[a])/(distances[b]-distances[a]||1),0,1);
        return [line[a][0]*(1-t)+t*line[b][0],line[a][1]*(1-t)+t*line[b][1]];
      }
      route={point,length,progress:0};s.touring=true;s.remaining=length;
      s.yaw=Math.atan2(line[1][0]-x,z-line[1][1]);
      return true;
    }
    function follow(dt){
      // Check heading changes ahead to brake before tight bends.
      const [a,b]=route.point(route.progress+10),[u2,v2]=route.point(route.progress+28);
      const bend=Math.abs(Math.atan2((a-s.x)*(v2-b)-(b-s.z)*(u2-a),
        (a-s.x)*(u2-a)+(b-s.z)*(v2-b)));
      const target=Math.min(18*s.vehicle.top/1.08,Math.sqrt(60/Math.max(.01,bend)),Math.sqrt(10*(route.length-route.progress)));
      s.speed+=clamp(target-s.speed,-6*dt,4*dt);
      let move=Math.min(route.length-route.progress,s.speed*dt);
      while(move>0){
        const step=Math.min(.35,move),[x,z]=route.point(route.progress+step);
        const reason=groundCheck(x,z,true);
        if(reason||Math.abs(surface.sample(x,z).y-at().y)>.7*step+.0001){
          s.message=reason||'Steep slope';s.speed=0;stopTour();return s;
        }
        s.x=x;s.z=z;route.progress+=step;move-=step;
        s.y=at().y+s.vehicle.eye[1];roll(step);
      }
      const [u,v]=route.point(route.progress+Math.max(8,s.speed*.85));
      const delta=Math.atan2(u-s.x,s.z-v)-s.yaw;
      const turn=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*6);
      s.yaw+=turn;
      // The front wheels at the angle that turn takes (the bicycle model run backwards).
      steerTo(dt>0?Math.atan(turn/dt*s.vehicle.WB/Math.max(1,Math.abs(s.speed))):0,dt);
      s.remaining=route.length-route.progress;
      if(s.remaining<.04){s.message='Route complete';s.speed=0;stopTour();}
      return s;
    }
    // The rig's state (drawn by islandflight.js as planetdrive.js's rig): the front wheels' angle (rad, right +) and the
    // wheels' turn (rad, from the ground covered: a walker's gait is paced by it too).
    s.steer=0;s.spin=0;s.bodyRoll=0;
    function roll(distance){s.spin+=distance/(s.vehicle?.WR||.5);}
    function steerTo(angle,dt){s.steer+=clamp(clamp(angle,-.6,.6)-s.steer,-2.2*dt,2.2*dt);}
    function groundCheck(x,z,drive){
      const a=surface.sample(x,z);
      if((a.wadeDepth??a.depth)>(drive?(s.vehicle.wade??.35):.55))return 'Deep water';
      if(surface.blocked(x,z,drive?s.vehicle.half[0]+.17:.42))return 'Building';
      if(surface.trunk(x,z,drive?s.vehicle.half[0]+.04:.37))return 'Tree';
      return '';
    }
    function place(x,z,altitude=150){
      stopTour();
      s.x=clamp(x,-surface.limit,surface.limit);s.z=clamp(z,-surface.limit,surface.limit);
      s.bodyPitch=0;s.bodyRoll=0;s.eyeY=null;
      s.mode='fly';s.y=clamp(at().y+altitude,at().y+FLIGHT_CLEARANCE,FLIGHT_CEILING);
      stopFlight();s.lifting=false;s.message='';s.pitch=-.42;
    }
    function mode(next){
      stopTour();
      if(next==='fly'&&s.mode==='fly')return true;
      if(next==='fly'){place(s.x,s.z,Math.max(35,s.y-at().y));return true;}
      if(next!=='walk'&&next!=='drive')return false;
      const problem=groundCheck(s.x,s.z,next==='drive');
      if(problem){s.message=problem+' · choose clear ground';return false;}
      s.bodyPitch=0;s.bodyRoll=0;s.steer=0;s.eyeY=null;
      s.mode=next;s.speed=0;s.pitch=-.09;s.message='';s.y=at().y+(next==='drive'?s.vehicle.eye[1]:EYE);
      return true;
    }
    function tick(input,dt){
      dt=clamp(dt,0,.1);
      step(input,dt);
      if(s.mode==='drive'){
        // Dampen the view independently of the collision surface.
        const {grade,height,bank}=axles();
        s.bodyPitch+=(Math.atan(grade)-s.bodyPitch)*(1-Math.exp(-6*dt));
        s.bodyRoll+=(Math.atan(bank)-s.bodyRoll)*(1-Math.exp(-6*dt));
        const eye=s.eyeY??s.y;
        s.eyeY=clamp(eye+(height+s.vehicle.eye[1]-eye)*(1-Math.exp(-14*dt)),s.y-.32,s.y+.32);
      }
      return s;
    }
    function axles(){
      const half=s.vehicle.WB/2;
      const x=Math.sin(s.yaw)*half,z=-Math.cos(s.yaw)*half;
      const front=surface.sample(s.x+x,s.z+z).y,rear=surface.sample(s.x-x,s.z-z).y;
      // Across: the right side is (cos yaw, sin yaw); the bank is right side up.
      const TR=s.vehicle.TR||1.6,track=TR/2,rx=Math.cos(s.yaw)*track,rz=Math.sin(s.yaw)*track;
      const right=surface.sample(s.x+rx,s.z+rz).y,left=surface.sample(s.x-rx,s.z-rz).y;
      return {grade:clamp((front-rear)/s.vehicle.WB,-.7,.7),bank:clamp((right-left)/TR,-.6,.6),height:(front+rear)*.5};
    }
    function step(input,dt){
      if(s.mode==='fly'){fly(input,dt);return s;}
      const drive=s.mode==='drive',here=at();
      const axis=key=>clamp(input[key]||0,-1,1);
      const forward=axis('forward'),side=axis('side'),turn=axis('turn');
      if(route){
        if(forward||side||turn||input.brake)stopTour();
        else return follow(dt);
      }
      const steer=clamp(side+turn,-1,1);
      // Bicycle model with reduced steering lock at road speeds.
      const lock=steer*.54/(1+.013*s.speed*s.speed);
      s.yaw+=dt*(drive?s.speed/s.vehicle.WB*Math.tan(lock):turn*1.65);
      if(drive)steerTo(lock,dt);
      s.pitch=clamp(s.pitch+axis('pitch')*dt,-1.53,1.42);
      const road=here.road<.6;
      const max=drive?(road?(here.paved?26:17):10)*s.vehicle.top/1.08:(input.fast?NAV.RUN:NAV.WALK);
      const stopping=input.brake||(drive&&s.speed*forward<0);
      const goal=stopping?0:forward*(drive&&forward<0?6:max);
      let rate=max*8;
      if(drive){
        const grip=road?(here.paved?1:.78):.57;
        const slope=9.81*axles().grade;
        if(stopping)rate=12*grip;
        else if(forward&&Math.abs(goal)>Math.abs(s.speed))rate=Math.max(.6,6*grip-slope*Math.sign(forward));
        else rate=Math.max(.4,1.6+(1-grip)*6+slope*Math.sign(s.speed));
      }
      s.speed+=clamp(goal-s.speed,-rate*dt,rate*dt);
      const strafe=drive?0:side*max,cs=Math.cos(s.yaw),sn=Math.sin(s.yaw);
      const dx=(s.speed*sn+strafe*cs)*dt,dz=(-s.speed*cs+strafe*sn)*dt;
      const distance=Math.hypot(dx,dz),steps=Math.max(1,Math.ceil(distance/.36));
      if(distance>0){
        s.message='';
        for(let i=0;i<steps;i++){
          const nx=s.x+dx/steps,nz=s.z+dz/steps;
          let reason=Math.max(Math.abs(nx),Math.abs(nz))>surface.limit?'Ocean boundary':'';
          if(!reason){
            reason=groundCheck(nx,nz,drive);
            const next=surface.sample(nx,nz);
            if(!reason&&Math.abs(next.y-at().y)>(drive?.7:1.25)*distance/steps)reason='Steep slope';
          }
          if(reason){s.message=reason;s.speed=0;break;}
          s.x=nx;s.z=nz;
          if(drive)roll(Math.sign(s.speed)*distance/steps);
        }
      }
      const floor=at().y;
      s.y=floor+(drive?s.vehicle.eye[1]:EYE);
      return s;
    }
    place(x,z);
    return {s,place,mode,tick,tour,startRoute,inspectRoute,setAltitude,nudgeAltitude,toggleAltitudeMode,cycleSpeed,stopFlight};
  }
  // Planar quadtree with shared nodes and skirts. The tile list is bounded
  // by screen distance, independent of the area already travelled.
  function tiles(s,half,previous,split){
    let size=64;
    while(size<2*half)size*=2;
    const out=[],reach=Math.min(half*2,3800+Math.max(0,s.y)*6);
    function visit(x,z,w){
      const dx=Math.max(0,Math.abs(x+w/2-s.x)-w/2),dz=Math.max(0,Math.abs(z+w/2-s.z)-w/2);
      const d=Math.hypot(dx,dz);
      if(d>reach)return;
      const id=x+','+z+','+w,keep=previous?.has(id);
      const agl=Math.max(0,s.agl||0),nearFly=s.mode==='fly'&&agl<120;
      // s.lod: the view's height in pixels over the height the distances were tuned at (islandflight.js, stream.js), so a
      // tile is split where its cells would be the same size on the screen whatever the screen.
      const range=(nearFly?1.18:1.03)*(keep?1.16:1)*(s.lod||1);
      if(w>32&&d<w*range&&w>Math.max(32,agl*(nearFly?.44:.55)/(keep?1.12:1))){
        split?.add(id);
        for(const i of [0,w/2])for(const j of [0,w/2])visit(x+i,z+j,w/2);
      }else out.push({x,z,w,d,id});
    }
    visit(-size/2,-size/2,size);
    return out.sort((a,b)=>a.d-b.d);
  }
  const N=24;
  function topology(){
    const idx=[],edge=[];
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const a=i+j*(N+1);
      idx.push(a,a+N+1,a+1,a+1,a+N+1,a+N+2);
    }
    for(let i=0;i<N;i++)edge.push(i);
    for(let j=0;j<N;j++)edge.push(N+j*(N+1));
    for(let i=N;i>0;i--)edge.push(i+N*(N+1));
    for(let j=N;j>0;j--)edge.push(j*(N+1));
    const start=(N+1)**2;
    for(let i=0;i<edge.length;i++){
      const j=(i+1)%edge.length;
      idx.push(edge[i],edge[j],start+i,start+i,edge[j],start+j);
    }
    return {edge,idx:new Uint16Array(idx)};
  }
  const layout=topology();
  // Four material channels carry forest floor, heath, exposed rock and
  // beach fractions. Grass takes the remaining area. Interpolate across ecotones.
  // Only terrain carries the last channel, marine exposure.
  const PROP_STRIDE=13,STRIDE=PROP_STRIDE+1;
  function material(name){
    if(!name||name.endsWith('beach')||name==='dune'||name==='mudflat'||name==='erg'||name==='desert'||name==='plowed')return [0,0,0,1];
    if(name==='reg')return [0,0,.6,.4];
    if(name==='desertscrub')return [0,.35,.2,.45];
    if(name==='wavecut'||name==='outcrop'||name==='lichen')return [0,0,1,0];
    if(['barren','bog','blueberry','krummholz','thicket'].includes(name))return [0,1,0,0];
    return PW.BIOMES[name]?.[1]?[1,0,0,0]:[0,0,0,0];
  }
  const materials=I.names.map(material);
  function mesh(t,surface){
    const v=new Float32Array(((N+1)**2+layout.edge.length)*STRIDE),a={},step=t.w/N;
    for(let j=0,k=0;j<=N;j++)for(let i=0;i<=N;i++){
      const x=t.x+i*step,z=t.z+j*step;
      surface.sample(x,z,a);
      const c=PW.BIOMES[I.names[a.biome]]?.[0]||[169,157,124];
      v[k++]=x;v[k++]=a.renderY;v[k++]=z;
      v[k++]=c[0]/255;v[k++]=c[1]/255;v[k++]=c[2]/255;
      v[k++]=a.depth;v[k++]=a.deck>-Infinity?6:a.road;v[k++]=a.paved?1:0;
      if(a.river<3&&(a.road>.1||a.deck>-Infinity))v[k-3]=Math.max(a.depth,-a.river*.2);
      const weights=materials[a.biome];
      for(let c=0;c<4;c++)v[k++]=weights[c];
      v[k++]=a.marine;
    }
    // Project the nearby crowns onto the ground along the sun vector.
    // Generate from a halo so shading agrees across visible tile boundaries.
    if(t.w<=256){
      const shade=new Float32Array((N+1)**2);
      for(let i=Math.floor((t.x-26)/6);i<=Math.floor((t.x+t.w+9)/6);i++)
        for(let j=Math.floor((t.z-9)/6);j<=Math.floor((t.z+t.w+22)/6);j++){
          const tree=surface.tree(i,j);
          if(!tree)continue;
          const r=(tree.broad?.28:.21)*tree.h+step*.45;
          const cx=tree.x+.4*tree.h-t.x,cz=tree.z-.29*tree.h-t.z;
          for(let iz=Math.max(0,Math.floor((cz-r)/step));iz<=Math.min(N,(cz+r)/step);iz++)
            for(let ix=Math.max(0,Math.floor((cx-r)/step));ix<=Math.min(N,(cx+r)/step);ix++){
              const k=iz*(N+1)+ix;
              const q=((ix*step-cx)**2+(iz*step-cz)**2)/(r*r);
              shade[k]=Math.max(shade[k],.55*clamp(1.6*(1-q),0,1)*Math.min(1,3/step));
            }
        }
      for(let k=0;k<shade.length;k++)if(shade[k]){
        for(let c=3;c<6;c++)v[k*STRIDE+c]*=1-shade[k];
      }
    }
    let offset=(N+1)**2*STRIDE;
    for(const i of layout.edge){
      v.copyWithin(offset,i*STRIDE,(i+1)*STRIDE);v[offset+1]-=step*2.5;offset+=STRIDE;
    }
    return v;
  }
  return {surface,controller,roadRoute,FLIGHT_SPEEDS,tiles,mesh,material,STRIDE,PROP_STRIDE,indices:layout.idx};
});
