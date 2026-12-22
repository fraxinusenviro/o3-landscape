/* OZONE — knocks and wreckage for Travel (2.0). What a driven vehicle does to the street: cars it hits are shoved, spun and,
 * hit hard enough, rolled over; people are thrown; street lamps snap at the base and fall; trees it breaks (islandtravel.js
 * knock) topple over. Plain arithmetic, no DOM or GL: islandflight.js gathers what is near (cityactivity.js near), asks
 * collide() what the vehicle hit, applies the knock to the vehicle (islandtravel.js impulse), and draws each body by its
 * place and rotation.
 *
 *  BODIES  Rigid boxes (a car, a bus, a person) with a mass, a velocity and a spin, falling under gravity onto the ground
 *          at their eight corners: each corner below the ground is pushed back with an impulse at that corner, which is
 *          what makes a car hit on its side roll and a thrown person tumble, then slide to rest. Hinges (a lamp, a tree)
 *          turn about their foot from upright to lying along the ground, gathering speed as they go, and bounce once.
 *  FRAMES  x east, y up, z south (islandtravel.js). A body's rotation R (row-major 3 × 3) takes its own axes (x forward,
 *          y up, z right: cityactivity.js meshes) to the world's; heading h is R = [[cos h, 0, −sin h], [0, 1, 0],
 *          [sin h, 0, cos h]], so its forward is (cos h, sin h) in x and z, as the street life's heading.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.OzoneCityPhysics=factory();
})(typeof self==='object'?self:this,function(){
  'use strict';
  const G=9.81,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  /* -------------------------------------------------------------------------------------------- 3 × 3 rotations */
  const yawR=h=>{const c=Math.cos(h),s=Math.sin(h);return [c,0,-s,0,1,0,s,0,c];};
  const mul=(A,B)=>{const o=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[i*3+j]=A[i*3]*B[j]+A[i*3+1]*B[3+j]+A[i*3+2]*B[6+j];return o;};
  const apply=(R,v)=>[R[0]*v[0]+R[1]*v[1]+R[2]*v[2],R[3]*v[0]+R[4]*v[1]+R[5]*v[2],R[6]*v[0]+R[7]*v[1]+R[8]*v[2]];
  /** Lying on a slope: rise over run along the body (nose up +) and across it (right side up +). */
  const lieR=(p,b)=>orthonormal([1,-p,0,p,1,b,0,-b,1]);
  const applyT=(R,v)=>[R[0]*v[0]+R[3]*v[1]+R[6]*v[2],R[1]*v[0]+R[4]*v[1]+R[7]*v[2],R[2]*v[0]+R[5]*v[1]+R[8]*v[2]];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  /** Rotation by angle a about the unit axis k (Rodrigues). */
  function axisR(k,a){
    const c=Math.cos(a),s=Math.sin(a),t=1-c,[x,y,z]=k;
    return [t*x*x+c,t*x*y-s*z,t*x*z+s*y, t*x*y+s*z,t*y*y+c,t*y*z-s*x, t*x*z-s*y,t*y*z+s*x,t*z*z+c];
  }
  /** Gram–Schmidt on the columns, so a rotation stays one however long it is integrated. */
  function orthonormal(R){
    let a=[R[0],R[3],R[6]],b=[R[1],R[4],R[7]];
    const la=Math.hypot(...a);a=a.map(v=>v/la);
    const d=dot(a,b);b=b.map((v,i)=>v-d*a[i]);const lb=Math.hypot(...b);b=b.map(v=>v/lb);
    const c=cross(a,b);
    return [a[0],b[0],c[0],a[1],b[1],c[1],a[2],b[2],c[2]];
  }
  /** World "up" of a rotation: its own y axis. */
  const upOf=R=>[R[1],R[4],R[7]];

  /* ----------------------------------------------------------------------------------------------- the bodies */
  // Half sizes (forward, up, right; m), mass (kg), and how the mesh's own origin (at its foot) sits below the middle.
  const KINDS={
    car:{he:[2.2,.76,.9],m:1350,e:.18,mu:.65},
    bus:{he:[6,1.55,1.25],m:12000,e:.12,mu:.7},
    person:{he:[.16,.86,.26],m:75,e:.12,mu:.8},
    lamp:{L:6.4,m:160},
    prop:{L:2.6,m:18}, // street furniture (cityworks.js near): its own half sizes and mass come with it
    tree:{L:10,m:900},
  };
  let next=1;
  /** A rigid box at (x, y foot, z) turned to heading h, from the street life (variant and phase as cityactivity.js). */
  function rigid(kind,x,y,z,h,o={}){
    const K=kind==='prop'?{he:o.he.map(v=>Math.max(v,.06)),m:o.m,e:o.soft?.05:.14,mu:o.round?.36:o.soft?.95:.72}:KINDS[kind],he=K.he,m=K.m;
    return {id:next++,kind,mode:'rigid',he,m,e:K.e,mu:K.mu,variant:o.variant||0,phase:o.phase??-1,
      c:[x,y+he[1],z],v:[0,0,0],w:[0,0,0],R:o.slope?mul(yawR(h),lieR(o.slope[0],o.slope[1])):yawR(h),age:0,still:0,asleep:false,
      invI:[3/(m*(he[1]*he[1]+he[2]*he[2])),3/(m*(he[0]*he[0]+he[2]*he[2])),3/(m*(he[0]*he[0]+he[1]*he[1]))]};
  }
  /** A post or a stem standing at (x, y, z), heading h, that falls toward (dx, dz) at an initial rate (rad/s). */
  function hinge(kind,x,y,z,h,dx,dz,rate,o={}){
    const l=Math.hypot(dx,dz)||1,ux=dx/l,uz=dz/l;
    return {id:next++,kind,mode:'hinge',L:o.L||KINDS[kind].L,base:[x,y,z],yaw:yawR(h),axis:[uz,0,-ux],dir:[ux,0,uz],
      th:0,om:rate,bounced:false,age:0,asleep:false,variant:o.variant||0,phase:o.phase??0,tree:o.tree||null,
      R:yawR(h),c:[x,y,z]};
  }
  /** The body's place for drawing: the mesh's origin (its foot) and its rotation. */
  function pose(b){
    if(b.mode==='hinge')return {origin:b.base,R:b.R};
    const foot=apply(b.R,[0,-b.he[1],0]);
    return {origin:[b.c[0]+foot[0],b.c[1]+foot[1],b.c[2]+foot[2]],R:b.R};
  }
  const CORNERS=[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]];
  /** One step of a rigid body. env: ground(x, z) → y; wall(x, z, r) → {nx, nz, depth} | null. */
  function stepRigid(b,dt,env){
    b.v[1]-=G*dt;
    const small=b.kind==='prop'&&Math.max(b.he[0],b.he[1],b.he[2])<.8,level=small?env.ground(b.c[0],b.c[2]):0; // a small thing: one look at the ground does for its eight corners
    for(let k=0;k<3;k++)b.c[k]+=b.v[k]*dt;
    const W=b.w,Wm=[0,-W[2],W[1],W[2],0,-W[0],-W[1],W[0],0],dR=mul(Wm,b.R);
    b.R=orthonormal(b.R.map((v,i)=>v+dR[i]*dt));
    // The world inverse inertia, applied: R · diag(invI) · Rᵀ · x.
    const Iinv=x=>{const q=applyT(b.R,x);return apply(b.R,[q[0]*b.invI[0],q[1]*b.invI[1],q[2]*b.invI[2]]);};
    let contacts=0,lift=0;
    for(const s of CORNERS){
      const r=apply(b.R,[s[0]*b.he[0],s[1]*b.he[1],s[2]*b.he[2]]),p=[b.c[0]+r[0],b.c[1]+r[1],b.c[2]+r[2]];
      const gy=small?level:env.ground(p[0],p[2]),depth=gy-p[1];if(depth<=0)continue;
      contacts++;lift=Math.max(lift,depth);
      const vp=[b.v[0]+W[1]*r[2]-W[2]*r[1],b.v[1]+W[2]*r[0]-W[0]*r[2],b.v[2]+W[0]*r[1]-W[1]*r[0]];
      const n=[0,1,0],vn=vp[1];
      if(vn<0){
        const rn=cross(r,n),k=1/b.m+dot(cross(Iinv(rn),r),n),j=-(1+b.e)*vn/k;
        for(let i=0;i<3;i++)b.v[i]+=j*n[i]/b.m;
        const dw=Iinv(cross(r,[0,j,0]));for(let i=0;i<3;i++)W[i]+=dw[i];
        // Friction at the corner: against its sliding, at most mu times the push.
        const vq=[b.v[0]+W[1]*r[2]-W[2]*r[1],0,b.v[2]+W[0]*r[1]-W[1]*r[0]],vt=Math.hypot(vq[0],vq[2]);
        if(vt>1e-4){
          const t=[vq[0]/vt,0,vq[2]/vt],rt=cross(r,t),kt=1/b.m+dot(cross(Iinv(rt),r),t),jt=-Math.min(vt/kt,b.mu*j);
          for(let i=0;i<3;i++)b.v[i]+=jt*t[i]/b.m;
          const dw2=Iinv(cross(r,t.map(v=>v*jt)));for(let i=0;i<3;i++)W[i]+=dw2[i];
        }
      }
    }
    if(contacts){
      b.c[1]+=lift*.8;const wm=Math.hypot(...W),d=Math.exp(b.kind==='prop'?-(1.5+Math.min(6,b.age*.8))*dt:-(b.kind==='person'?4:2.2)*Math.min(1,wm/4)*dt); // a fast spin is braked; a slow topple is left to finish
      for(let i=0;i<3;i++)W[i]*=d;
      // Sliding on the ground: Coulomb friction on the whole body, so it comes to rest however it lies.
      const sp=Math.hypot(b.v[0],b.v[2]),dec=b.mu*G*dt*Math.min(1,contacts/(b.kind==='prop'?1:3));
      if(sp>0){const k=Math.max(0,sp-dec)/sp;b.v[0]*=k;b.v[2]*=k;}
    }
    // Walls: out of them, and the velocity into them turned back.
    if(env.wall){const n=env.wall(b.c[0],b.c[2],Math.max(b.he[0],b.he[2])*.8);if(n&&n.depth>0){
      b.c[0]+=n.nx*n.depth;b.c[2]+=n.nz*n.depth;const vn=b.v[0]*n.nx+b.v[2]*n.nz;if(vn<0){b.v[0]-=1.3*vn*n.nx;b.v[2]-=1.3*vn*n.nz;W[1]*=.6;}}}
    // At rest: slow and touching the ground for a while.
    const slack=b.kind==='prop'?1+b.age*.12:1,moving=Math.hypot(...b.v)>.3*slack||Math.hypot(...W)>.6*slack; // a light thing may rock for ever: less so the longer it has
    b.still=contacts>=2&&!moving?b.still+dt:0;
    if(b.still>(contacts>=3?.8:2.5)){b.asleep=true;b.v=[0,0,0];b.w=[0,0,0];}
  }
  /** One step of a hinge: θ'' = (3g/2L) sin θ, a rod falling about its foot, until it lies on the ground. */
  function stepHinge(b,dt,env){
    const L=b.L,lie=Math.PI/2-Math.max(-.3,Math.min(.4,Math.atan2(env.ground(b.base[0]+b.dir[0]*L*.8,b.base[2]+b.dir[2]*L*.8)-b.base[1],L*.8)));
    b.om+=(3*G/(2*L))*Math.sin(Math.max(.02,b.th))*dt;b.th+=b.om*dt;
    if(b.th>=lie){b.th=lie;if(!b.bounced&&b.om>.8){b.om=-.22*b.om;b.bounced=true;}else{b.om=0;b.asleep=true;}}
    b.R=mul(axisR(b.axis,b.th),b.yaw);
    const top=apply(axisR(b.axis,b.th),[0,L*.5,0]);b.c=[b.base[0]+top[0],b.base[1]+top[1],b.base[2]+top[2]];
  }
  function step(b,dt,env){
    if(b.asleep){b.age+=dt;return;}
    b.age+=dt;
    if(b.mode==='hinge'){stepHinge(b,dt,env);return;}
    const n=Math.max(1,Math.ceil(dt/.008));for(let i=0;i<n;i++)stepRigid(b,dt/n,env);
  }

  /* ------------------------------------------------------------------------------------------------ the knocks */
  /** Circles covering a body's plan: [x, z, r][]: three along a car, more along a bus or a tram, one for a person. */
  function circles(x,z,h,kind,len,he){
    const fx=Math.cos(h),fz=Math.sin(h);
    if(kind==='prop'){ // along its longer way in plan
      const long=Math.max(he[0],he[2]),r=Math.max(.1,Math.min(he[0],he[2])),ux=he[0]>=he[2]?fx:-fz,uz=he[0]>=he[2]?fz:fx,n=long>r*1.2?Math.ceil((long-r)/r)+1:1,out=[];
      for(let i=0;i<n;i++){const a=n>1?-(long-r)+2*(long-r)*i/(n-1):0;out.push([x+ux*a,z+uz*a,r]);}
      return out;
    }
    if(kind==='person')return [[x,z,.32]];
    if(kind==='lamp')return [[x,z,.16]];
    const half=len||(kind==='bus'?6:kind==='tram'?13:2.2),r=kind==='bus'||kind==='tram'?1.25:.9,n=Math.max(3,Math.ceil(half/r)+1),out=[];
    for(let i=0;i<n;i++){const a=-half+r+(2*half-2*r)*i/(n-1);out.push([x+fx*a,z+fz*a,r]);}
    return out;
  }
  /** Masses of what is hit (kg); Infinity: does not move (a bus or a tram on its route). */
  const MASS={car:1350,parked:1350,person:75,lamp:160,bus:Infinity,tram:Infinity,body:0};
  const LAMP_SNAP=2.5;
  /**
   * What the vehicle P {x, z, yaw, speed, slip, yawRate, half: [half width, half length], mass} hits among the things near
   * it: [{kind: 'car'|'parked'|'person'|'lamp'|'bus'|'tram', x, y, z, h, vx, vz, len, ref}] and the loose bodies. Returns
   * {dv: [x, z] (the vehicle's change of velocity), along (where on it, m ahead of its middle), jolt, spawn: [bodies to
   * add], remove: [refs to take from the street], hits: [{kind, speed}]}. Each thing is hit at most once a call.
   */
  function collide(P,things,bodies,rnd=Math.random){
    const out={dv:[0,0],along:0,jolt:0,spawn:[],remove:[],hits:[]};
    const fx=Math.sin(P.yaw),fz=-Math.cos(P.yaw),rx=Math.cos(P.yaw),rz=Math.sin(P.yaw);
    let vx=P.speed*fx+P.slip*rx,vz=P.speed*fz+P.slip*rz;
    const A=P.half[1]*.62,R=P.half[0],mine=[A,0,-A].map(a=>[P.x+fx*a,P.z+fz*a,R,a]);
    const touch=list=>{let best=null;for(const [px,pz,pr,a] of mine)for(const [qx,qz,qr] of list){const d=Math.hypot(qx-px,qz-pz),depth=pr+qr-d;if(depth>0&&(!best||depth>best.depth))best={depth,nx:(qx-px)/(d||1),nz:(qz-pz)/(d||1),along:a,x:(px+qx)/2,z:(pz+qz)/2};}return best;};
    const knock=(dvx,dvz,along,jolt)=>{out.dv[0]+=dvx;out.dv[1]+=dvz;vx+=dvx;vz+=dvz;if(Math.abs(along)>Math.abs(out.along))out.along=along;out.jolt=Math.max(out.jolt,jolt);};
    // Loose bodies first (wrecks are shoved again), then the street.
    for(const b of bodies){
      if(b.mode!=='rigid'||b.c[1]-b.he[1]>P.y+2.5)continue;
      const f=apply(b.R,[1,0,0]),h=Math.atan2(f[2],f[0]),c=touch(circles(b.c[0],b.c[2],h,b.kind==='person'||b.kind==='prop'?b.kind:b.kind==='bus'?'bus':'car',0,b.he));
      if(!c)continue;
      const rel=(b.v[0]-vx)*c.nx+(b.v[2]-vz)*c.nz;if(rel>=0)continue;
      const j=-(1+.25)*rel/(1/P.mass+1/b.m);
      b.v[0]+=j*c.nx/b.m;b.v[2]+=j*c.nz/b.m;b.v[1]+=Math.min(3,j/b.m*.15);b.asleep=false;b.still=0;
      b.w[1]+=(rnd()-.5)*j/b.m*.4;b.age=0;
      if(b.kind==='prop'){knock(-j*c.nx/P.mass,-j*c.nz/P.mass,c.along,Math.min(.15,b.m/2000));continue;}
      knock(-j*c.nx/P.mass,-j*c.nz/P.mass,c.along,.15);out.hits.push({kind:'wreck',speed:-rel});
    }
    for(const t of things){
      if(Math.hypot(t.x-P.x,t.z-P.z)>P.half[1]+(t.len||2.2)+14)continue;
      const c=touch(circles(t.x,t.z,t.h,t.kind==='parked'?'car':t.kind,t.len,t.he));
      if(!c)continue;
      const tvx=t.vx||0,tvz=t.vz||0,rel=(tvx-vx)*c.nx+(tvz-vz)*c.nz;
      if(rel>=0)continue;
      const closing=-rel,m=MASS[t.kind];
      if(m===Infinity){ // a bus or a tram: the vehicle comes off it
        knock((1+.2)*rel*c.nx,(1+.2)*rel*c.nz,c.along,.35);
        out.hits.push({kind:t.kind,speed:closing});continue;
      }
      if(t.kind==='prop'){
        // Street furniture. Bolted down, it stands to a slow knock; else it goes the way it was struck, up and over if light.
        if(closing<t.hold||closing<.4&&t.m>P.mass*.1){knock((1+.15)*rel*c.nx,(1+.15)*rel*c.nz,c.along,.12);out.hits.push({kind:'prop',name:t.name,speed:closing,stood:true});continue;}
        const e=.2,j=(1+e)*closing/(1/P.mass+1/t.m),dv=Math.min(j/t.m,closing*.78),hold=Math.min(closing*.3,t.hold*.14);
        knock(-(j/P.mass+hold)*c.nx,-(j/P.mass+hold)*c.nz,c.along,Math.min(.3,.03+t.m/1500+t.hold*.02));
        out.remove.push(t.ref);out.hits.push({kind:'prop',name:t.name,speed:closing,x:t.x,y:t.y,z:t.z,ref:t.ref,m:t.m});
        if(t.hinge){const f=hinge('prop',t.x,t.y,t.z,t.h,vx||c.nx,vz||c.nz,clamp(closing/t.hinge*.8,.4,6),{L:t.hinge});f.prop=t.ref;f.m=t.m;out.spawn.push(f);continue;}
        const b=rigid('prop',t.x,t.y,t.z,t.h,{he:t.he,m:t.m,round:t.round,soft:t.soft}),light=clamp(1-t.m/400,0,1),up=t.soft?.5:1;
        b.prop=t.ref;b.v=[dv*c.nx+(rnd()-.5)*dv*.18,Math.min(6.5,dv*(.05+.2*light*up)),dv*c.nz+(rnd()-.5)*dv*.18];
        const over=clamp(dv/Math.max(.3,t.he[1]*2)*(.12+.45*light)*up,0,13);b.w=[c.nz*over+(rnd()-.5)*over*.6,(rnd()-.5)*(2+dv*.35)*light,-c.nx*over+(rnd()-.5)*over*.6];
        out.spawn.push(b);continue;
      }
      if(t.kind==='lamp'&&closing<LAMP_SNAP){ // too slow to snap it: the post stands, the vehicle comes off it
        knock((1+.2)*rel*c.nx,(1+.2)*rel*c.nz,c.along,.2);out.hits.push({kind:'lamp',speed:closing});continue;
      }
      // The knock between the two (a little bounce), and what it does to the thing hit.
      const e=t.kind==='person'?.1:.22,j=(1+e)*closing/(1/P.mass+1/m),dv=j/m;
      knock(-j*c.nx/P.mass,-j*c.nz/P.mass,c.along,t.kind==='person'?.08:.3);
      out.remove.push(t.ref);out.hits.push({kind:t.kind,speed:closing,variant:t.variant});
      if(t.kind==='lamp'){
        // Snapped at the foot, falling the way the vehicle was going.
        const fall=hinge('lamp',t.x,t.y,t.z,t.h,vx||c.nx,vz||c.nz,clamp(closing/6.4*.9,.4,2.6),{variant:t.variant});
        out.spawn.push(fall);continue;
      }
      if(t.kind==='person'){
        const b=rigid('person',t.x,t.y,t.z,t.h,{variant:t.variant,phase:-1.45});
        const carry=clamp(closing,0,40);
        // Thrown ahead at most of the vehicle's speed and up over its bonnet, turning over as it goes.
        const sp=Math.min(dv,closing*.9);
        b.v=[tvx+sp*c.nx+(vx-tvx)*.15,1+carry*.24,tvz+sp*c.nz+(vz-tvz)*.15];
        b.w=[(rnd()-.5)*8,(rnd()-.5)*6,(rnd()-.5)*8+(carry>4?-6:0)];
        out.spawn.push(b);continue;
      }
      // A car: shoved and spun about where it was hit, and, hit hard on its side, rolled over.
      const b=rigid('car',t.x,t.y,t.z,t.h,{variant:t.variant,slope:t.slope});
      b.v=[tvx+dv*c.nx,0,tvz+dv*c.nz];
      const f=[Math.cos(t.h),0,Math.sin(t.h)],r=[c.x-t.x,0,c.z-t.z],side=Math.abs(c.nx*f[2]-c.nz*f[0]); // 1: hit square on its side
      b.w[1]=clamp((r[2]*c.nx-r[0]*c.nz)*dv*.35,-5,5);
      if(dv>4.5){
        // A sideways blow below its middle trips it over the far wheels: a roll about its own length, and a lift.
        const roll=(dv-3)*.9*side,toward=Math.sign(c.nx*-f[2]+c.nz*f[0])||1;
        const k=apply(b.R,[1,0,0]);for(let i=0;i<3;i++)b.w[i]+=k[i]*roll*toward;
        b.v[1]+=Math.min(6,(dv-3)*.45*(.4+side));
        if(side<.5){const pk=apply(b.R,[0,0,1]);for(let i=0;i<3;i++)b.w[i]+=pk[i]*(dv-4)*.25*(rnd()<.5?1:-1);}
      }
      out.spawn.push(b);
    }
    // Mayhem (P.zest, 0..1): what is struck goes further, higher and turns over more than it would.
    if(P.zest>0&&out.spawn.length){
      const z=P.zest,hit=out.hits.reduce((a,h)=>Math.max(a,h.speed||0),0);
      if(hit>4)for(const b of out.spawn)if(b.mode==='rigid'){
        const far=1+.55*z;b.v[0]*=far;b.v[2]*=far;b.v[1]+=z*Math.min(7,(hit-4)*.42)*(b.kind==='car'?.7:1);
        for(let i=0;i<3;i++)b.w[i]=clamp(b.w[i]*(1+z),-16,16);
      }
    }
    return out;
  }
  /** The world of loose bodies: kept to `max` (the oldest at rest go first), stepped, and dropped when far away. */
  function world(env,o={}){
    const bodies=[],max=o.max||90;
    function add(list){for(const b of list){bodies.push(b);}
      while(bodies.length>max){let k=bodies.findIndex(b=>b.asleep);if(k<0)k=0;bodies.splice(k,1);}}
    function update(dt,cx,cz){
      dt=clamp(dt,0,.05);
      for(let k=bodies.length-1;k>=0;k--){const b=bodies[k];
        if(Math.hypot(b.c[0]-cx,b.c[2]-cz)>600||b.asleep&&b.age>(b.kind==='person'?40:240)){bodies.splice(k,1);continue;}
        step(b,dt,env);}
    }
    return {bodies,add,update,clear:()=>bodies.length=0};
  }
  return {KINDS,MASS,LAMP_SNAP,rigid,hinge,pose,step,collide,world,circles,yawR,axisR,mul,apply,upOf,orthonormal};
});
