/* Continuous island travel. East is +x, north is -z. The camera and tile
 * sampler share one island-space surface, independent of Studio extent. */
(function(root, factory) {
  if(typeof module==='object' && module.exports) module.exports=factory(require('./island'),require('./procworld'));
  else root.IslandTravel=factory(root.OzoneIsland,root.OzoneProcWorld);
})(typeof self==='object'?self:this,function(I,PW){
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
    const {key}=I.sampler(g);
    const world=I.windowFor(g,{...p,size:g.span,island:{...p.island,auto:false,x:0,z:0}});
    const roads=bins(),homes=bins(),streams=bins();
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
    for(const b of g.buildings)homes.add(b,b.x-22,b.z-22,b.x+22,b.z+22);
    for(const r of g.roads)for(let i=1;i<r.line.length;i++)segment(roads,r.line[i-1],r.line[i],r.half,r.paved);
    const pt=k=>[k%g.n*g.cell-g.span/2,Math.floor(k/g.n)*g.cell-g.span/2];
    for(const k of g.streams)segment(streams,pt(k),pt(g.next[k]),.55+1.1*Math.sqrt(g.flow[k]/1e6),false);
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
      o.ground=h;
      o.depth=o.water-h;
      o.y=Math.max(h,o.water);
      return o;
    }
    // Fixed lattice and independent hashes keep the same tree in every tile.
    const mix=(i,j,s)=>{
      let k=Math.imul(i,1597334677)^Math.imul(j,3812015801)^Math.imul(p.seed+s,2246822519);
      k=Math.imul(k^(k>>>16),0x7feb352d);k=Math.imul(k^(k>>>15),0x846ca68b);
      return ((k^(k>>>16))>>>0)/4294967296;
    };
    function tree(i,j){
      const x=(i+.12+.76*mix(i,j,1))*6,z=(j+.12+.76*mix(i,j,2))*6;
      const b=I.names[cover(x,z,key(x,z))],def=PW.BIOMES[b];
      if(!def?.[1]||mix(i,j,3)>def[2]||edge(roads,x,z)<2.6||edge(streams,x,z)<1.3)return null;
      if(homes.get(x,z)?.some(h=>(x-h.x)**2+(z-h.z)**2<18**2))return null;
      const y=world.height(x,z);
      if(y<=Math.max(0,g.lake[key(x,z)])+.15)return null;
      const broad=b==='hardwood'||b==='birch'||((b==='mixedwood'||b==='floodplain')&&mix(i,j,4)>.48);
      return {x,z,y,h:(b==='krummholz'?3:b==='swamp'?9:17)*(.57+.63*mix(i,j,5)),broad,tone:mix(i,j,6)};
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
        if(rock||sand||a.depth>-.06||a.river<.4||a.road<.9||blocked(x,z,.3))continue;
        const patch=offset(x/4,z/4);
        if(mix(u,v,13)>.86-.38*woods+.42*patch)continue;
        const h=(.16+.27*mix(u,v,14))*(1-.3*woods+.24*patch);
        points.push(x,a.ground-.035,z,h,heath,mix(u,v,15));
      }
      return new Float32Array(points);
    }
    return {sample,blocked,tree,trunk,grassBlock,height:world.height,limit:g.span/2-2};
  }
  function controller(surface,x,z){
    const s={x,z,y:0,mode:'fly',yaw:0,pitch:-.42,speed:0,message:''};
    const at=()=>surface.sample(s.x,s.z);
    // Optional guided drive along the generated network. Keep arc length
    // in metres. Manual input takes over at the current speed and position.
    let route=null;
    function stopTour(){route=null;s.touring=false;}
    function tour(roads){
      if(s.touring){stopTour();s.speed=0;return;}
      let best=Infinity,line=null;
      for(const r of roads)if(r.name==='Island road'){
        for(const reverse of [false,true]){
          const [x,z]=r.line[reverse?r.line.length-1:0];
          const d=Math.hypot(x-s.x,z-s.z);
          if(d<best){best=d;line=reverse?r.line.slice().reverse():r.line;}
        }
      }
      if(!line)return;
      const [x,z]=line[0];
      const reason=groundCheck(x,z,true);
      if(reason){s.message='Route blocked · '+reason;return;}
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
      route={point,length,progress:0};s.touring=true;
      s.yaw=Math.atan2(line[1][0]-x,z-line[1][1]);
    }
    function follow(dt){
      // Check heading changes ahead to brake before tight bends.
      const [a,b]=route.point(route.progress+10),[u2,v2]=route.point(route.progress+28);
      const bend=Math.abs(Math.atan2((a-s.x)*(v2-b)-(b-s.z)*(u2-a),
        (a-s.x)*(u2-a)+(b-s.z)*(v2-b)));
      const target=Math.min(18,Math.sqrt(60/Math.max(.01,bend)),Math.sqrt(10*(route.length-route.progress)));
      s.speed+=clamp(target-s.speed,-6*dt,4*dt);
      let move=Math.min(route.length-route.progress,s.speed*dt);
      while(move>0){
        const step=Math.min(.35,move),[x,z]=route.point(route.progress+step);
        const reason=groundCheck(x,z,true);
        if(reason||Math.abs(surface.sample(x,z).y-at().y)>.7*step+.0001){
          s.message=reason||'Steep slope';s.speed=0;stopTour();return s;
        }
        s.x=x;s.z=z;route.progress+=step;move-=step;
        s.y=at().y+2.1;
      }
      const [u,v]=route.point(route.progress+Math.max(8,s.speed*.85));
      const delta=Math.atan2(u-s.x,s.z-v)-s.yaw;
      s.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*6);
      s.remaining=route.length-route.progress;
      if(s.remaining<.04){s.message='Route complete';s.speed=0;stopTour();}
      return s;
    }
    function groundCheck(x,z,drive){
      const a=surface.sample(x,z);
      if(a.depth>(drive?.35:.55))return 'Deep water';
      if(surface.blocked(x,z,drive?1.35:.42))return 'Building';
      if(surface.trunk(x,z,drive?1.22:.37))return 'Tree';
      return '';
    }
    function place(x,z,altitude=150){
      stopTour();
      s.x=clamp(x,-surface.limit,surface.limit);s.z=clamp(z,-surface.limit,surface.limit);
      s.bodyPitch=0;s.eyeY=null;
      s.mode='fly';s.y=at().y+altitude;s.speed=0;s.message='';s.pitch=-.42;
    }
    function mode(next){
      stopTour();
      if(next==='fly'){place(s.x,s.z,Math.max(35,s.y-at().y));return true;}
      if(next!=='walk'&&next!=='drive')return false;
      const problem=groundCheck(s.x,s.z,next==='drive');
      if(problem){s.message=problem+' · choose clear ground';return false;}
      s.bodyPitch=0;s.eyeY=null;
      s.mode=next;s.speed=0;s.pitch=-.09;s.message='';s.y=at().y+(next==='drive'?2.1:1.74);
      return true;
    }
    function tick(input,dt){
      dt=clamp(dt,0,.1);
      step(input,dt);
      if(s.mode==='drive'){
        // Dampen the view independently of the collision surface.
        const {grade,height}=axles();
        s.bodyPitch+=(Math.atan(grade)-s.bodyPitch)*(1-Math.exp(-6*dt));
        const eye=s.eyeY??s.y;
        s.eyeY=clamp(eye+(height+2.1-eye)*(1-Math.exp(-14*dt)),s.y-.32,s.y+.32);
      }
      return s;
    }
    function axles(){
      const x=Math.sin(s.yaw)*1.45,z=-Math.cos(s.yaw)*1.45;
      const front=surface.sample(s.x+x,s.z+z).y,rear=surface.sample(s.x-x,s.z-z).y;
      return {grade:clamp((front-rear)/2.9,-.7,.7),height:(front+rear)*.5};
    }
    function step(input,dt){
      const fly=s.mode==='fly',drive=s.mode==='drive',here=at();
      const axis=key=>clamp(input[key]||0,-1,1);
      const forward=axis('forward'),side=axis('side'),turn=axis('turn');
      if(route){
        if(forward||side||turn||input.brake)stopTour();
        else return follow(dt);
      }
      const steer=clamp(side+turn,-1,1);
      // Bicycle model with reduced steering lock at road speeds.
      s.yaw+=dt*(drive?s.speed/2.9*Math.tan(steer*.54/(1+.013*s.speed*s.speed)):turn*1.65);
      s.pitch=clamp(s.pitch+axis('pitch')*dt,-1.53,1.42);
      const road=here.road<.6;
      const max=fly?(input.fast?260:62):drive?(road?(here.paved?26:17):10):(input.fast?5.8:2.1);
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
      const distance=Math.hypot(dx,dz),steps=fly?1:Math.max(1,Math.ceil(distance/.36));
      if(distance>0){
        s.message='';
        for(let i=0;i<steps;i++){
          const nx=s.x+dx/steps,nz=s.z+dz/steps;
          let reason=Math.max(Math.abs(nx),Math.abs(nz))>surface.limit?'Ocean boundary':'';
          if(!reason&&!fly){
            reason=groundCheck(nx,nz,drive);
            const next=surface.sample(nx,nz);
            if(!reason&&Math.abs(next.y-at().y)>(drive?.7:1.25)*distance/steps)reason='Steep slope';
          }
          if(reason){s.message=reason;s.speed=0;break;}
          s.x=nx;s.z=nz;
        }
      }
      const floor=at().y;
      s.y=fly?clamp(s.y+axis('lift')*(input.fast?130:28)*dt,floor+3,12000):floor+(drive?2.1:1.74);
      return s;
    }
    place(x,z);
    return {s,place,mode,tick,tour};
  }
  // Planar quadtree with shared nodes and skirts. The tile list is bounded
  // by screen distance, independent of the area already travelled.
  function tiles(s,half){
    let size=64;
    while(size<2*half)size*=2;
    const out=[],reach=Math.min(half*2,3800+Math.max(0,s.y)*6);
    function visit(x,z,w){
      const dx=Math.max(0,Math.abs(x+w/2-s.x)-w/2),dz=Math.max(0,Math.abs(z+w/2-s.z)-w/2);
      const d=Math.hypot(dx,dz);
      if(d>reach)return;
      if(w>32&&d<w*1.03&&w>Math.max(32,(s.agl||0)*.55)){
        for(const i of [0,w/2])for(const j of [0,w/2])visit(x+i,z+j,w/2);
      }else out.push({x,z,w,d,id:x+','+z+','+w});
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
  // The last four channels carry forest floor, heath, exposed rock and
  // beach fractions. Grass takes the remaining area. Interpolate across ecotones.
  const STRIDE=13;
  function material(name){
    if(!name||name.endsWith('beach')||name==='dune'||name==='mudflat')return [0,0,0,1];
    if(name==='outcrop'||name==='lichen')return [0,0,1,0];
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
      v[k++]=x;v[k++]=a.y;v[k++]=z;
      v[k++]=c[0]/255;v[k++]=c[1]/255;v[k++]=c[2]/255;
      v[k++]=a.depth;v[k++]=a.road;v[k++]=a.paved?1:0;
      if(a.river<3&&a.road>.1)v[k-3]=Math.max(a.depth,-a.river*.2);
      const weights=materials[a.biome];
      for(let c=0;c<4;c++)v[k++]=weights[c];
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
  return {surface,controller,tiles,mesh,material,STRIDE,indices:layout.idx};
});
