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
 *  SHAPES  (4.7) Given the streets' cars' own shapes (shapes(), cardamage.js field), a walker stands on a car's real top (perch) and is kept
 *          out of what of it is too high to step onto (standing), a wreck is the size of the car it was (rigid), and what is stood on is
 *          found again a frame later (where). collide(), burst() and cascade() say where each thing was hit and how hard, for its dents.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./cardamage'));
  else root.OzoneCityPhysics=factory(root.OzoneCarDamage);
})(typeof self==='object'?self:this,function(CD){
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
  let next=1,SHAPES=null;
  /** (4.7) The shapes of the streets' cars, in their models' order (cardamage.js field): what perch() and standing() go by, and a wreck's size. */
  const shapes=list=>{SHAPES=CD&&list&&list.length?list:null;return SHAPES;};
  const shapeOf=t=>!SHAPES||t.wide||t.tall?null:t.kind==='car'||t.kind==='parked'?SHAPES[Math.min(SHAPES.length-1,Math.floor((t.variant||0)/8))]:t.kind==='bus'?SHAPES[18]||null:null;
  const frameOf=t=>t.slope&&(t.slope[0]||t.slope[1])?mul(yawR(t.h),lieR(t.slope[0],t.slope[1])):yawR(t.h);
  /** A rigid box at (x, y foot, z) turned to heading h, from the street life (variant and phase as cityactivity.js). */
  function rigid(kind,x,y,z,h,o={}){
    const K=kind==='prop'?{he:o.he.map(v=>Math.max(v,.06)),m:o.m,e:o.soft?.05:.14,mu:o.round?.36:o.soft?.95:.72}:KINDS[kind],S=kind==='car'&&SHAPES?SHAPES[Math.min(SHAPES.length-1,Math.floor((o.variant||0)/8))]:null,m=K.m;
    const he=S?[S.len,S.tall/2,S.wide]:K.he; // (4.7) a car is the size of the car it is: a van lies as a van, not as a saloon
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
  /** One step of a rigid body. env: ground(x, z, y) → y (y: how high it asks from); wall(x, z, r, y) → {nx, nz, depth} | null; g: gravity, if it is not the usual. */
  function stepRigid(b,dt,env){
    const g=env.g??G;b.v[1]-=g*dt;
    if(b.kind==='person'&&b.phase<-1.4&&b.phase>-1.5){const to=Math.hypot(...b.v)>2.2?-1.41:-1.49;b.phase+=clamp(to-b.phase,-.25*dt,.6*dt);} // their limbs fly, then lie (citizens.js)
    const small=b.kind==='prop'&&Math.max(b.he[0],b.he[1],b.he[2])<.8,level=small?env.ground(b.c[0],b.c[2],b.c[1]):0; // a small thing: one look at the ground does for its eight corners
    for(let k=0;k<3;k++)b.c[k]+=b.v[k]*dt;
    const W=b.w,Wm=[0,-W[2],W[1],W[2],0,-W[0],-W[1],W[0],0],dR=mul(Wm,b.R);
    b.R=orthonormal(b.R.map((v,i)=>v+dR[i]*dt));
    // The world inverse inertia, applied: R · diag(invI) · Rᵀ · x.
    const Iinv=x=>{const q=applyT(b.R,x);return apply(b.R,[q[0]*b.invI[0],q[1]*b.invI[1],q[2]*b.invI[2]]);};
    // A car on its wheels rolls along its length and drags across it.
    const go=Math.hypot(b.v[0],b.v[2]),mu=b.kind==='car'&&b.R[4]>.85&&go>.05?b.mu*(.3+.7*Math.abs(b.v[0]*b.R[2]+b.v[2]*b.R[8])/go):b.mu;
    let contacts=0,lift=0;
    for(const s of CORNERS){
      const r=apply(b.R,[s[0]*b.he[0],s[1]*b.he[1],s[2]*b.he[2]]),p=[b.c[0]+r[0],b.c[1]+r[1],b.c[2]+r[2]];
      const gy=small?level:env.ground(p[0],p[2],p[1]),depth=gy-p[1];if(depth<=0)continue;
      contacts++;lift=Math.max(lift,depth);
      const vp=[b.v[0]+W[1]*r[2]-W[2]*r[1],b.v[1]+W[2]*r[0]-W[0]*r[2],b.v[2]+W[0]*r[1]-W[1]*r[0]];
      const n=[0,1,0],vn=vp[1];
      if(vn<0){
        if(b.bumps&&vn<-2.2&&b.bumps.length<24)b.bumps.push(s[0],s[1],s[2],-vn); // (4.7) what it came down on, for its dents (islandflight.js)
        const rn=cross(r,n),k=1/b.m+dot(cross(Iinv(rn),r),n),j=-(1+b.e)*vn/k;
        for(let i=0;i<3;i++)b.v[i]+=j*n[i]/b.m;
        const dw=Iinv(cross(r,[0,j,0]));for(let i=0;i<3;i++)W[i]+=dw[i];
        // Friction at the corner: against its sliding, at most mu times the push.
        const vq=[b.v[0]+W[1]*r[2]-W[2]*r[1],0,b.v[2]+W[0]*r[1]-W[1]*r[0]],vt=Math.hypot(vq[0],vq[2]);
        if(vt>1e-4){
          const t=[vq[0]/vt,0,vq[2]/vt],rt=cross(r,t),kt=1/b.m+dot(cross(Iinv(rt),r),t),jt=-Math.min(vt/kt,mu*j);
          for(let i=0;i<3;i++)b.v[i]+=jt*t[i]/b.m;
          const dw2=Iinv(cross(r,t.map(v=>v*jt)));for(let i=0;i<3;i++)W[i]+=dw2[i];
        }
      }
    }
    if(contacts){
      b.c[1]+=lift*.8;const wm=Math.hypot(...W),d=Math.exp(b.kind==='prop'?-(1.5+Math.min(6,b.age*.8))*dt:-(b.kind==='person'?4:2.2)*Math.min(1,wm/4)*dt); // a fast spin is braked; a slow topple is left to finish
      for(let i=0;i<3;i++)W[i]*=d;
      // Sliding on the ground: Coulomb friction on the whole body, so it comes to rest however it lies.
      const sp=Math.hypot(b.v[0],b.v[2]),dec=mu*g*dt*Math.min(1,contacts/(b.kind==='prop'?1:3));
      if(sp>0){const k=Math.max(0,sp-dec)/sp;b.v[0]*=k;b.v[2]*=k;}
    }
    // Walls: out of them, and the velocity into them turned back.
    if(env.wall){const n=env.wall(b.c[0],b.c[2],Math.max(b.he[0],b.he[2])*.8,b.c[1]-b.he[1]);if(n&&n.depth>0){
      b.c[0]+=n.nx*n.depth;b.c[2]+=n.nz*n.depth;const vn=b.v[0]*n.nx+b.v[2]*n.nz;if(vn<0){if(b.bumps&&vn<-1.5&&b.bumps.length<24)b.bumps.push(9,n.nx,n.nz,-vn);b.v[0]-=1.3*vn*n.nx;b.v[2]-=1.3*vn*n.nz;W[1]*=.6;}}}
    // At rest: slow and touching the ground for a while.
    const slack=b.kind==='prop'?1+b.age*.12:1,moving=Math.hypot(b.v[0],b.held?0:b.v[1],b.v[2])>.3*slack||Math.hypot(...W)>.6*slack; // a light thing may rock for ever: less so the longer it has
    b.still=(contacts>=2||b.held)&&!moving?b.still+dt:0;
    if(b.still>(contacts>=3||b.held?.8:2.5)){b.asleep=true;b.v=[0,0,0];b.w=[0,0,0];}
  }
  /** One step of a hinge: θ'' = (3g/2L) sin θ, a rod falling about its foot, until it lies on the ground. */
  function stepHinge(b,dt,env){
    const L=b.L,lie=Math.PI/2-Math.max(-.3,Math.min(.4,Math.atan2(env.ground(b.base[0]+b.dir[0]*L*.8,b.base[2]+b.dir[2]*L*.8,b.base[1])-b.base[1],L*.8)));
    b.om+=(3*(env.g??G)/(2*L))*Math.sin(Math.max(.02,b.th))*dt;b.th+=b.om*dt;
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
  const LAMP_SNAP=2.5,TALL={car:1.5,parked:1.5,person:1.75,lamp:6.4,bus:3.1,tram:3.4};
  /**
   * What the vehicle P {x, z, yaw, speed, slip, yawRate, half: [half width, half length], mass} hits among the things near
   * it: [{kind: 'car'|'parked'|'person'|'lamp'|'bus'|'tram', x, y, z, h, vx, vz, len, ref}] and the loose bodies. Returns
   * {dv: [x, z] (the vehicle's change of velocity), along (where on it, m ahead of its middle), jolt, spawn: [bodies to
   * add], remove: [refs to take from the street], hits: [{kind, speed}]}. Each thing is hit at most once a call.
   */
  function collide(P,things,bodies,rnd=Math.random){
    const out={dv:[0,0],along:0,jolt:0,spawn:[],remove:[],hits:[]};
    const fx=Math.sin(P.yaw),fz=-Math.cos(P.yaw),rx=Math.cos(P.yaw),rz=Math.sin(P.yaw);
    const loose=!!P.body,slow=loose&&Math.hypot(P.speed,P.slip)<1.5; // a wreck does the hitting (cascade)
    let vx=P.speed*fx+P.slip*rx,vz=P.speed*fz+P.slip*rz;
    const A=P.half[1]*.62,R=P.half[0],mine=[A,0,-A].map(a=>[P.x+fx*a,P.z+fz*a,R,a]);
    const touch=list=>{let best=null;for(const [px,pz,pr,a] of mine)for(const [qx,qz,qr] of list){const d=Math.hypot(qx-px,qz-pz),depth=pr+qr-d;if(depth>0&&(!best||depth>best.depth))best={depth,nx:(qx-px)/(d||1),nz:(qz-pz)/(d||1),along:a,x:(px+qx)/2,z:(pz+qz)/2};}return best;};
    const knock=(dvx,dvz,along,jolt)=>{out.dv[0]+=dvx;out.dv[1]+=dvz;vx+=dvx;vz+=dvz;if(Math.abs(along)>Math.abs(out.along))out.along=along;out.jolt=Math.max(out.jolt,jolt);};
    // Loose bodies first (wrecks are shoved again), then the street.
    for(const b of bodies){
      if(b.mode!=='rigid'||b.c[1]-b.he[1]>P.y+2.5)continue;
      const f=apply(b.R,[1,0,0]),h=Math.atan2(f[2],f[0]),c=touch(circles(b.c[0],b.c[2],h,b.kind==='person'||b.kind==='prop'?b.kind:b.kind==='bus'?'bus':'car',b.kind==='car'?b.he[0]:0,b.he));
      if(!c)continue;
      const rel=(b.v[0]-vx)*c.nx+(b.v[2]-vz)*c.nz;if(rel>=0)continue;
      const j=-(1+.25)*rel/(1/P.mass+1/b.m);
      b.v[0]+=j*c.nx/b.m;b.v[2]+=j*c.nz/b.m;b.v[1]+=Math.min(3,j/b.m*.15);b.asleep=false;b.still=0;
      b.w[1]+=(rnd()-.5)*j/b.m*.4;b.age=0;
      if(b.kind==='prop'){knock(-j*c.nx/P.mass,-j*c.nz/P.mass,c.along,Math.min(.15,b.m/2000));continue;}
      knock(-j*c.nx/P.mass,-j*c.nz/P.mass,c.along,.15);out.hits.push({kind:'wreck',speed:-rel,body:b,at:[c.x,c.z],n:[c.nx,c.nz],dv:j/b.m,back:j/P.mass});
    }
    for(const t of things){
      if(loose&&(t.done||P.low>t.y+(TALL[t.kind]||t.he&&t.he[1]*2||2)||P.high<t.y-.3||slow&&t.kind==='person'))continue;
      if(Math.hypot(t.x-P.x,t.z-P.z)>P.half[1]+(t.len||2.2)+14)continue;
      const c=touch(circles(t.x,t.z,t.h,t.kind==='parked'?'car':t.kind,t.len,t.he));
      if(!c)continue;
      const tvx=t.vx||0,tvz=t.vz||0,rel=(tvx-vx)*c.nx+(tvz-vz)*c.nz;
      if(rel>=0)continue;
      const closing=-rel,m=MASS[t.kind],M=m===undefined?t.m:m;
      // What a wreck touches softly, or is too light to move, stands, and the wreck is stopped by it.
      if(loose&&m!==Infinity&&(closing<1.2||1.22*closing/(1+M/P.mass)<(t.kind==='person'?.8:.7)||t.kind==='lamp'&&P.mass<400)){knock(rel*c.nx,rel*c.nz,c.along,0);continue;}
      if(m===Infinity){ // a bus or a tram: the vehicle comes off it
        knock((1+.2)*rel*c.nx,(1+.2)*rel*c.nz,c.along,.35);
        out.hits.push({kind:t.kind,speed:closing,at:[c.x,c.z],n:[c.nx,c.nz],back:1.2*closing});continue;
      }
      if(t.kind==='prop'){
        // Street furniture. Bolted down, it stands to a slow knock; else it goes the way it was struck, up and over if light.
        if(closing<t.hold||closing<.4&&t.m>P.mass*.1){knock((1+.15)*rel*c.nx,(1+.15)*rel*c.nz,c.along,.12);out.hits.push({kind:'prop',name:t.name,speed:closing,stood:true,at:[c.x,c.z],n:[c.nx,c.nz],back:1.15*closing});continue;}
        const e=.2,j=(1+e)*closing/(1/P.mass+1/t.m),dv=Math.min(j/t.m,closing*.78),hold=Math.min(closing*.3,t.hold*.14);
        knock(-(j/P.mass+hold)*c.nx,-(j/P.mass+hold)*c.nz,c.along,Math.min(.3,.03+t.m/1500+t.hold*.02));
        out.remove.push(t.ref);out.hits.push({kind:'prop',name:t.name,speed:closing,x:t.x,y:t.y,z:t.z,ref:t.ref,m:t.m,at:[c.x,c.z],n:[c.nx,c.nz],back:j/P.mass+hold});
        if(t.hinge){const f=hinge('prop',t.x,t.y,t.z,t.h,vx||c.nx,vz||c.nz,clamp(closing/t.hinge*.8,.4,6),{L:t.hinge});f.prop=t.ref;f.m=t.m;out.spawn.push(f);continue;}
        const b=rigid('prop',t.x,t.y,t.z,t.h,{he:t.he,m:t.m,round:t.round,soft:t.soft}),light=clamp(1-t.m/400,0,1),up=t.soft?.5:1;
        b.prop=t.ref;b.v=[dv*c.nx+(rnd()-.5)*dv*.18,Math.min(6.5,dv*(.05+.2*light*up)),dv*c.nz+(rnd()-.5)*dv*.18];
        const over=clamp(dv/Math.max(.3,t.he[1]*2)*(.12+.45*light)*up,0,13);b.w=[c.nz*over+(rnd()-.5)*over*.6,(rnd()-.5)*(2+dv*.35)*light,-c.nx*over+(rnd()-.5)*over*.6];
        out.spawn.push(b);continue;
      }
      if(t.kind==='lamp'&&closing<LAMP_SNAP){ // too slow to snap it: the post stands, the vehicle comes off it
        knock((1+.2)*rel*c.nx,(1+.2)*rel*c.nz,c.along,.2);out.hits.push({kind:'lamp',speed:closing,stood:true,at:[c.x,c.z],n:[c.nx,c.nz],back:1.2*closing});continue;
      }
      // The knock between the two (a little bounce), and what it does to the thing hit.
      const e=t.kind==='person'?.1:.22,j=(1+e)*closing/(1/P.mass+1/m),dv=j/m;
      knock(-j*c.nx/P.mass,-j*c.nz/P.mass,c.along,t.kind==='person'?.08:.3);
      out.remove.push(t.ref);out.hits.push({kind:t.kind,speed:closing,variant:t.variant,at:[c.x,c.z],n:[c.nx,c.nz],dv,back:j/P.mass}); // (4.7) at, n: where and which way; dv, back: what it did to the speed of the thing hit and of what hit it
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
      out.spawn.push(b);out.hits[out.hits.length-1].body=b;if(t.kind==='parked')b.parked=true;
    }
    if(loose)for(const t of things)if(out.remove.includes(t.ref)&&t.ref)t.done=true;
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
  /* A BLOW OR A BLAST (3.0). What a game's fist, or something much larger, does to what stands about.
   * P { x, z, y (the ground there), r, aim (yaw: the way it goes; else outward from the middle; pull: inward), arc (how far to either side of
   * aim it reaches, rad), v (m/s given to a thing of mass m or less; the heavier, the less), up (m/s upward), m, spin, even (as hard at the
   * edge as in the middle), only(t) → false spares it }. → { spawn, remove, hits } as collide(). Buses and trams keep to their routes. */
  function burst(P,things,bodies,rnd=Math.random){
    const out={spawn:[],remove:[],hits:[]},fx=Math.sin(P.aim||0),fz=-Math.cos(P.aim||0),aimed=P.aim!=null,v0=P.v||0,m0=P.m||80,up0=P.up||0,spin=P.spin??1;
    const reachOf=list=>{let best=Infinity;for(const [x,z,r] of list){const dx=x-P.x,dz=z-P.z,l=Math.hypot(dx,dz);if(P.arc&&l>.35&&(dx*fx+dz*fz)/l<Math.cos(P.arc))continue;best=Math.min(best,l-r);}return best;};
    const blow=(x,z,m,d)=>{let nx=x-P.x,nz=z-P.z;const l=Math.hypot(nx,nz);if(aimed){nx=fx+(l>.1?nx/l*.25:0);nz=fz+(l>.1?nz/l*.25:0);}else if(l<.05){const a=rnd()*6.2831853;nx=Math.cos(a);nz=Math.sin(a);}
      const q=Math.hypot(nx,nz)||1,s=P.pull?-1:1,k=(P.even?1:1-.65*clamp(d/P.r,0,1))*Math.min(1,Math.sqrt(m0/m));return {nx:s*nx/q,nz:s*nz/q,v:v0*k,up:up0*k};};
    const turn=(b,q)=>{const w=clamp((q.v+q.up)*.45,0,11)*spin/(1+b.m/900);b.w=[q.nz*w+(rnd()-.5)*w,(rnd()-.5)*w*.8,-q.nx*w+(rnd()-.5)*w];};
    for(const b of bodies){
      if(b.mode!=='rigid'||Math.abs(b.c[1]-P.y)>P.r+3)continue;const d=reachOf([[b.c[0],b.c[2],Math.max(b.he[0],b.he[2])*.7]]);if(d>P.r)continue;const q=blow(b.c[0],b.c[2],b.m,Math.max(0,d));if(q.v+q.up<.5)continue;
      for(const [i,n] of [[0,q.nx],[2,q.nz]]){const now=b.v[i],want=n*q.v;b.v[i]=Math.abs(want)>Math.abs(now)||want*now<0?now*.25+want:now;}b.v[1]=Math.max(b.v[1],q.up);turn(b,q);b.asleep=false;b.still=0;b.age=0;if(!P.pull&&b.m>40)out.hits.push({kind:'wreck',speed:q.v});
    }
    for(const t of things){
      if(Math.abs(t.y-P.y)>P.r+2||MASS[t.kind]===Infinity||P.only&&!P.only(t))continue;
      const d=reachOf(circles(t.x,t.z,t.h,t.kind==='parked'?'car':t.kind,t.len,t.he));if(d>P.r)continue;
      const m=MASS[t.kind]??t.m,q=blow(t.x,t.z,m,Math.max(0,d)),hard=q.v+q.up*.5;
      if(t.kind==='prop'){
        if(hard<t.hold||hard<.6){if(hard>1.5)out.hits.push({kind:'prop',name:t.name,speed:hard,stood:true});continue;}
        out.remove.push(t.ref);out.hits.push({kind:'prop',name:t.name,speed:hard,x:t.x,y:t.y,z:t.z,ref:t.ref,m:t.m});
        if(t.hinge){const f=hinge('prop',t.x,t.y,t.z,t.h,q.nx,q.nz,clamp(hard/t.hinge*.8,.4,6),{L:t.hinge});f.prop=t.ref;f.m=t.m;out.spawn.push(f);continue;}
        const b=rigid('prop',t.x,t.y,t.z,t.h,{he:t.he,m:t.m,round:t.round,soft:t.soft});b.prop=t.ref;b.v=[q.nx*q.v,q.up,q.nz*q.v];turn(b,q);out.spawn.push(b);continue;
      }
      if(t.kind==='lamp'){
        if(hard<LAMP_SNAP*2){if(hard>1.5)out.hits.push({kind:'lamp',speed:hard,stood:true});continue;}
        out.remove.push(t.ref);out.hits.push({kind:'lamp',speed:hard});out.spawn.push(hinge('lamp',t.x,t.y,t.z,t.h,q.nx,q.nz,clamp(hard/7,.4,2.6),{variant:t.variant}));continue;
      }
      if(hard<(t.kind==='person'?1:.8))continue;
      if(t.kind==='person'&&P.spare&&P.spare(t,q)){out.hits.push({kind:'person',speed:hard,variant:t.variant,spared:true});continue;} // staggered, not thrown: a game has them now (games/pigeoncity/brawl.js)
      const person=t.kind==='person',b=rigid(person?'person':'car',t.x,t.y,t.z,t.h,person?{variant:t.variant,phase:-1.45}:{variant:t.variant,slope:t.slope});
      b.v=[(t.vx||0)*.4+q.nx*q.v,q.up,(t.vz||0)*.4+q.nz*q.v];turn(b,q);out.remove.push(t.ref);out.hits.push(person?{kind:t.kind,speed:hard,variant:t.variant}:{kind:t.kind,speed:hard,variant:t.variant,body:b,at:[t.x-q.nx*1.2,t.z-q.nz*1.2],n:[q.nx,q.nz],dv:q.v});out.spawn.push(b);if(t.kind==='parked')b.parked=true;
    }
    return out;
  }
  /* ONE ON FOOT AMONG THE TRAFFIC (3.1). A vehicle is a box one cannot walk into: standing() is the deepest of those a walker's circle is in, as
   * islandtravel.js touch() gives a wall. One that comes at them faster than THROW knocks them down as it would anybody (collide, above): thrown(). */
  const WIDE={car:.92,parked:.92,bus:1.27,tram:1.3},ROOF={car:1.5,parked:1.5,bus:3.1,tram:3.4},THROW=2.6;
  /** → {nx, nz (away from it), depth, vx, vz (its own), closing (m/s, at the walker standing still), m, kind, t} or null. things: as near() gives
   *  them (a vehicle may bring its own `wide` and `tall`); bodies: what is loose. y: where the walker's soles are. */
  /* A CAR CAN BE STOOD ON (4.6). How high its top is along it, as a share of its roof's height: u from −1 (the back) to 1 (the front):
   * a boot, a rear window, a roof, a windscreen, a bonnet. A bus, a tram and a wreck are as high all the way along. */
  const ramp=(u,a,b,from,to)=>from+(to-from)*clamp((u-a)/(b-a),0,1),STEP_ONTO=.45;
  const profile=(kind,u)=>kind==='car'||kind==='parked'?(u<-.42?ramp(u,-.74,-.42,.66,1):ramp(u,.08,.5,1,.62)):1;
  function standing(x,z,y,r,things,bodies){
    let best=null;
    const box=(cx,cz,h,long,wide,low,high,vx,vz,m,kind,t)=>{
      if(y>high-.15||y+1.7<low)return;const c=Math.cos(h),s=Math.sin(h),dx=x-cx,dz=z-cz,a=dx*c+dz*s,b=dz*c-dx*s;if(Math.abs(a)>long+r||Math.abs(b)>wide+r)return;
      if(kind!=='shape'&&y>low+(high-low)*profile(kind,clamp(a/long,-1,1))-STEP_ONTO)return; // one who is as high as it is here is on it, or stepping up it, and not against it
      const ex=clamp(a,-long,long),ez=clamp(b,-wide,wide);let na=a-ex,nb=b-ez,l=Math.hypot(na,nb),depth;
      if(l>1e-6){depth=r-l;na/=l;nb/=l;if(depth<=0)return;}else{const pa=long-Math.abs(a),pb=wide-Math.abs(b);if(pa<pb){na=Math.sign(a)||1;nb=0;depth=pa+r;}else{na=0;nb=Math.sign(b)||1;depth=pb+r;}}
      const nx=na*c-nb*s,nz=na*s+nb*c,closing=vx*nx+vz*nz;if(!best||closing>best.closing+.5||closing>best.closing-.5&&depth>best.depth)best={nx,nz,depth,vx,vz,closing,m,kind:kind==='shape'?t.mode?'wreck':t.kind:kind,t};
    };
    /* (4.7) A car whose shape is known (cardamage.js). From the ground it is its whole plan, as it was; to one who is up on it, or beside it in the
     * air, only what of it is more than a step higher than their soles: a cab behind a pickup's bed, a van's back from a car's roof. */
    const shaped=(S,o,R,h,vx,vz,m,kind,t)=>{
      if(y>o[1]+S.tall+.4||y+1.7<o[1]-.4)return;const dx=x-o[0],dz=z-o[2];if(dx*dx+dz*dz>(S.len+r+.2)*(S.len+r+.2))return;
      if(y<o[1]+GROUND+R[3]*(R[0]*dx+R[6]*dz)+R[5]*(R[2]*dx+R[8]*dz)){box(o[0],o[2],h,S.len,S.wide,o[1]-1,o[1]+S.tall*4,vx,vz,m,'shape',t);return;}
      const lim=y+STEP_ONTO,here=CD.rest(S,o,R,x,z);
      if(here!=null&&here>lim){box(o[0],o[2],h,S.len,S.wide,o[1]-1,o[1]+S.tall*4,vx,vz,m,'shape',t);return;} // in the middle of it: out by its nearest side
      let sx=0,sz=0,depth=0;
      for(let k=0;k<8;k++){
        const ux=RING[k*2],uz=RING[k*2+1],e=CD.rest(S,o,R,x+ux*r,z+uz*r);if(e==null||e<=lim)continue;
        let lo=0,hi=r;for(let i=0;i<3;i++){const mid=(lo+hi)/2,q=CD.rest(S,o,R,x+ux*mid,z+uz*mid);if(q!=null&&q>lim)hi=mid;else lo=mid;}
        sx+=ux*(r-hi);sz+=uz*(r-hi);depth=Math.max(depth,r-hi);
      }
      const l=Math.hypot(sx,sz);if(l<1e-6||depth<=0)return;
      const nx=-sx/l,nz=-sz/l,closing=here!=null?0:vx*nx+vz*nz; // one who is on it goes with it
      if(!best||closing>best.closing+.5||closing>best.closing-.5&&depth>best.depth)best={nx,nz,depth,vx,vz,closing,m,kind,t};
    };
    for(const t of things)if(WIDE[t.kind]){const S=shapeOf(t),m=MASS[t.kind]===Infinity?14000:MASS[t.kind]||1350;
      if(S)shaped(S,[t.x,t.y,t.z],frameOf(t),t.h,t.vx||0,t.vz||0,m,t.kind,t);
      else box(t.x,t.z,t.h,t.len||(t.kind==='bus'?6:t.kind==='tram'?13:2.2),t.wide||WIDE[t.kind],t.y,t.y+(t.tall||ROOF[t.kind]),t.vx||0,t.vz||0,m,t.kind,t);}
    for(const b of bodies||[]){if(b.mode!=='rigid'||b.kind!=='car'&&b.kind!=='bus')continue;if(Math.hypot(b.c[0]-x,b.c[2]-z)>8+b.he[0])continue;
      const S=b.R[4]>.5&&b.kind==='car'&&SHAPES?shapeOf(b):null;
      if(S){const q=pose(b);shaped(S,q.origin,b.R,Math.atan2(b.R[6],b.R[0]),b.v[0],b.v[2],b.m,'wreck',b);continue;}
      const f=foot(b);box(b.c[0],b.c[2],f.h,f.long,f.wide,f.low,f.high,b.v[0],b.v[2],b.m,'wreck',b);}
    return best;
  }
  const GROUND=.3,RING=[1,0,.7071,.7071,0,1,-.7071,.7071,-1,0,-.7071,-.7071,0,-1,.7071,-.7071];
  /** What there is to stand on at (x, z) for feet at y (they step up STEP_ONTO, no more): { y, vx, vz } the top of it and how it moves, or null. */
  function perch(x,z,y,things,bodies){
    let best=null;
    const box=(cx,cz,h,long,wide,low,high,vx,vz,kind,key)=>{
      const c=Math.cos(h),s=Math.sin(h),dx=x-cx,dz=z-cz,a=dx*c+dz*s,b=dz*c-dx*s;if(Math.abs(a)>long||Math.abs(b)>wide)return;
      const top=low+(high-low)*profile(kind,a/long)*(1-.1*clamp((Math.abs(b)/wide-.6)/.4,0,1));if(y<top-STEP_ONTO-.06||best&&best.y>=top)return;best={y:top,vx,vz,key,x:cx,z:cz,h};
    };
    // (4.7) Its own top, where its shape is known: bonnet, windscreen, roof, boot, a bed, a deck; and nothing past its edge.
    const shaped=(S,o,R,h,vx,vz,key)=>{
      const dx=x-o[0],dz=z-o[2];if(dx*dx+dz*dz>(S.len+.3)*(S.len+.3)||y<o[1]+GROUND+R[3]*(R[0]*dx+R[6]*dz)+R[5]*(R[2]*dx+R[8]*dz))return; // on the street it stands on, kerb and all, one is not on it
      const top=CD.rest(S,o,R,x,z);if(top==null||y<top-STEP_ONTO-.06||best&&best.y>=top)return;best={y:top,vx,vz,key,x:o[0],z:o[2],h};
    };
    for(const t of things)if(WIDE[t.kind]){const S=shapeOf(t),k=keyOf(t);
      if(S)shaped(S,[t.x,t.y,t.z],frameOf(t),t.h,t.vx||0,t.vz||0,k);
      else box(t.x,t.z,t.h,t.len||(t.kind==='bus'?6:t.kind==='tram'?13:2.2),t.wide||WIDE[t.kind],t.y,t.y+(t.tall||ROOF[t.kind]),t.vx||0,t.vz||0,t.kind,k);}
    for(const b of bodies||[]){if(b.mode!=='rigid'||b.kind!=='car'&&b.kind!=='bus')continue;if(Math.hypot(b.c[0]-x,b.c[2]-z)>8+b.he[0])continue;
      const S=b.R[4]>.5&&b.kind==='car'&&SHAPES?shapeOf(b):null;
      if(S){shaped(S,pose(b).origin,b.R,Math.atan2(b.R[6],b.R[0]),b.v[0],b.v[2],b);continue;}
      const f=foot(b);box(b.c[0],b.c[2],f.h,f.long,f.wide,f.low,f.high,b.v[0],b.v[2],'wreck',b.asleep?null:b);}
    return best;
  }
  /* RIDDEN (4.7). What is stood on is known by a key (what drives: the car itself; a wreck: its body; what is parked does not move and has none),
   * and where(key) is where it is now { x, z, h }: islandflight.js carries whoever stands on it by how that changed, round a corner too. */
  const keyOf=t=>t.ref&&t.ref.o||t.who||null;
  function where(key,things,bodies){
    if(!key)return null;
    if(key.mode==='rigid')return bodies&&bodies.includes(key)?{x:key.c[0],z:key.c[2],h:Math.atan2(key.R[6],key.R[0])}:null;
    for(const t of things)if(keyOf(t)===key)return {x:t.x,z:t.z,h:t.h};
    return null;
  }
  /** Somebody of 75 kg on foot, struck so: the body they become, thrown as any other (collide). c: from standing(); v: their own velocity. */
  function thrown(x,y,z,h,c,o={},rnd=Math.random){
    const b=rigid('person',x,y,z,h,{variant:o.variant,phase:-1.45}),vx=o.vx||0,vz=o.vz||0,closing=clamp(c.closing-(vx*c.nx+vz*c.nz),0,40),sp=Math.min(1.1*closing/(1+75/c.m),closing*.9);
    b.v=[vx+sp*c.nx+(c.vx-vx)*.15,1+closing*.24,vz+sp*c.nz+(c.vz-vz)*.15];b.w=[(rnd()-.5)*8,(rnd()-.5)*6,(rnd()-.5)*8+(closing>4?-6:0)];return b;
  }
  /* PILE-UPS (2.7). What has been struck strikes in its turn. foot() is how a body lies in plan, whichever way up it is. */
  function foot(b){
    const A=[0,1,2].map(i=>({x:b.R[i]*b.he[i],y:b.R[3+i]*b.he[i],z:b.R[6+i]*b.he[i]})),L=A.reduce((a,q)=>Math.hypot(q.x,q.z)>Math.hypot(a.x,a.z)?q:a),long=Math.hypot(L.x,L.z),h=Math.atan2(L.z,L.x);
    let wide=0,up=0;for(const q of A){if(q!==L)wide+=(q.z*Math.cos(h)-q.x*Math.sin(h))**2;up+=Math.abs(q.y);}
    return {h,long,wide:Math.max(.06,Math.sqrt(wide)),low:b.c[1]-up,high:b.c[1]+up};
  }
  const reach=b=>Math.hypot(b.he[0],b.he[1],b.he[2]);
  /** Two loose bodies that touch: pushed apart, and knocked on (with spin) if they were closing. → the closing speed, m/s. */
  function clash(a,b,rnd=Math.random){
    const fa=foot(a),fb=foot(b),over=Math.min(fa.high,fb.high)-Math.max(fa.low,fb.low);if(over<=.02)return 0;
    let c=null;
    for(const [px,pz,pr] of circles(a.c[0],a.c[2],fa.h,'prop',0,[fa.long,0,fa.wide]))for(const [qx,qz,qr] of circles(b.c[0],b.c[2],fb.h,'prop',0,[fb.long,0,fb.wide])){
      const d=Math.hypot(qx-px,qz-pz),depth=pr+qr-d;if(depth>0&&(!c||depth>c.depth))c={depth,nx:d>1e-4?(qx-px)/d:1,nz:d>1e-4?(qz-pz)/d:0,x:px+(qx-px)*pr/(pr+qr),z:pz+(qz-pz)*pr/(pr+qr)};}
    if(!c)return 0;
    const wa=a.asleep?0:1/a.m,wb=b.asleep?0:1/b.m;
    if(over<c.depth&&over<.45&&Math.abs(a.c[1]-b.c[1])>.3){ // one on the other: held up, and dragged to its speed
      const [top,low]=a.c[1]>b.c[1]?[a,b]:[b,a];if(top.asleep)return 0;
      const fall=low.v[1]-top.v[1];top.c[1]+=Math.min(.12,Math.max(0,over-.04)*.7);if(fall>0)top.v[1]=low.v[1]+(fall>2?.18*fall:0);
      for(const i of [0,2])top.v[i]+=(low.v[i]-top.v[i])*.08;for(let i=0;i<3;i++)top.w[i]*=.93;
      top.held=true;if(fall>2.5&&low.asleep&&top.m>low.m*.2){low.asleep=false;low.still=0;low.age=0;}
      return fall>2.5?fall:0;
    }
    if(wa+wb===0)return 0;
    const apart=Math.min(.22,c.depth*.6)/(wa+wb);
    a.c[0]-=c.nx*apart*wa;a.c[2]-=c.nz*apart*wa;b.c[0]+=c.nx*apart*wb;b.c[2]+=c.nz*apart*wb;
    const n=[c.nx,0,c.nz],p=[c.x,(Math.min(fa.high,fb.high)+Math.max(fa.low,fb.low))/2,c.z],ra=p.map((v,i)=>v-a.c[i]),rb=p.map((v,i)=>v-b.c[i]);
    const at=(q,r)=>{const u=cross(q.w,r);return q.v.map((v,i)=>v+u[i]);},inv=(q,x)=>{const u=applyT(q.R,x);return apply(q.R,u.map((v,i)=>v*q.invI[i]));};
    const va=at(a,ra),vb=at(b,rb),rel=(vb[0]-va[0])*n[0]+(vb[2]-va[2])*n[2];if(rel>=-.05)return 0;
    const k=1/a.m+1/b.m+dot(cross(inv(a,cross(ra,n)),ra),n)+dot(cross(inv(b,cross(rb,n)),rb),n),j=-(1+Math.min(a.e,b.e)+.04)*rel/k;
    const slide=[vb[0]-va[0]-rel*n[0],0,vb[2]-va[2]-rel*n[2]],vt=Math.hypot(...slide),jt=vt>1e-3?-Math.min(.3*j,vt/k)/vt:0,J=[j*n[0]+jt*slide[0],0,j*n[2]+jt*slide[2]];
    for(const [q,r,s] of [[a,ra,-1],[b,rb,1]]){
      const dv=j/q.m;if(q.asleep&&dv<.15)continue;q.asleep=false;q.still=0;if(dv>1)q.age=0;
      const dw=inv(q,cross(r,J));for(let i=0;i<3;i++){q.v[i]+=s*J[i]/q.m;q.w[i]=clamp(q.w[i]+s*dw[i],-14,14);}
      if(dv>3.5&&q.kind==='car'){q.v[1]+=Math.min(3.5,(dv-3)*.4);q.w[0]+=(rnd()-.5)*dv*.3;q.w[2]+=(rnd()-.5)*dv*.3;} // a hard one lifts it
    }
    return -rel;
  }
  /** What the loose bodies hit among the things of the street (as collide() takes them): each knocks as a vehicle of its own mass
   *  would. → { spawn, remove, hits, jolt }; a thing struck is loose from then on, and strikes the next. */
  function cascade(bodies,things,o={}){
    const out={spawn:[],remove:[],hits:[],jolt:0};
    for(const b of bodies){
      if(b.mode!=='rigid'||b.kind==='prop'&&b.m<60)continue;
      const r=reach(b),v=Math.hypot(b.v[0],b.v[2]),near=things.filter(t=>!t.done&&(v>.4||Math.hypot(t.vx||0,t.vz||0)>2)&&Math.hypot(t.x-b.c[0],t.z-b.c[2])<r+(t.len||2.2)+1);
      if(!near.length)continue;
      const f=foot(b),c=Math.cos(f.h),s=Math.sin(f.h);
      const k=collide({body:true,x:b.c[0],y:f.low,z:b.c[2],low:f.low,high:f.high,yaw:f.h+Math.PI/2,speed:b.v[0]*c+b.v[2]*s,slip:b.v[2]*c-b.v[0]*s,half:[f.wide,f.long],mass:b.m,zest:(o.zest||0)*.6},near,[],o.rnd);
      if(k.dv[0]||k.dv[1]){
        b.v[0]+=k.dv[0];b.v[2]+=k.dv[1];if(Math.hypot(...k.dv)>.3){b.asleep=false;b.still=0;}
        b.w[1]=clamp(b.w[1]+(c*k.dv[1]-s*k.dv[0])*-k.along*.3,-9,9); // struck ahead of its middle, it swings
      }
      for(const h of k.hits)h.by=b;
      out.spawn.push(...k.spawn);out.remove.push(...k.remove);out.hits.push(...k.hits);out.jolt=Math.max(out.jolt,k.jolt);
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
        step(b,dt,env);b.held=false;}
      // Between themselves: a wreck into a wreck, a body into a bin. Small things do not trouble each other.
      let hard=0;
      for(let i=1;i<bodies.length;i++){const a=bodies[i];if(a.mode!=='rigid')continue;const ra=reach(a);
        for(let j=0;j<i;j++){const b=bodies[j];if(b.mode!=='rigid'||a.asleep&&b.asleep||a.m<60&&b.m<60)continue;
          const d=ra+reach(b);if(Math.abs(a.c[0]-b.c[0])<d&&Math.abs(a.c[2]-b.c[2])<d&&Math.abs(a.c[1]-b.c[1])<d){const v=clash(a,b,o.rnd);if(v>hard)hard=v;if(v>1.5&&o.clashed)o.clashed(a,b,v);}}}
      return hard;
    }
    return {bodies,add,update,clear:()=>bodies.length=0,o};
  }
  return {shapes,shapeOf,where,KINDS,MASS,LAMP_SNAP,rigid,hinge,pose,step,collide,burst,standing,perch,profile,thrown,THROW,clash,cascade,foot,world,circles,yawR,axisR,mul,apply,upOf,orthonormal};
});
