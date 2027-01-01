/* OZONE — THE SHAPE OF A CAR, AND WHAT A KNOCK DOES TO IT (4.7). Two things about a car's body that are neither its picture nor its physics.
 *
 *  SHAPE   What one stands on. field(verts, index) lays a car's own mesh (carpack.js) on a grid of CELL metres, along it and across it, and
 *          keeps the highest thing in each cell: its bonnet, its windscreen, its roof, its boot, a pickup's bed with the sides round it, a bus's
 *          roof. top(S, a, b) is how high that is at a place on it (a ahead of its middle, b to its right; −1: nothing of it is there), and
 *          rest(S, origin, R, x, z) the same for a car that lies anyhow (a street that climbs, a wreck on a kerb). cityphysics.js stands a
 *          walker on it (perch) and keeps them out of what is too high to step onto (standing).
 *  DAMAGE  What is left of a knock. A car has at most DENTS dents { p (where on it), n (the way it was pushed), r, d (how far and how deep, m) },
 *          the state of its four windows (0 whole, 1 crazed, 2 gone), its four lamps, and whether its radiator is open. hit(D, S, p, n, dv)
 *          adds one knock: dv is the change of speed it gave (m/s), which is what a body feels of a crash whatever struck it. → what happened
 *          just then ([{ type: 'dent' | 'crack' | 'shatter' | 'lamp' | 'steam', at }]), for the glass that flies and the noise. pack(D, out)
 *          writes it as the shader's uniforms (islandflight.js); drive(D) is what it does to a car one is driving.
 * Plain arithmetic, no DOM or GL. A car's own axes: x ahead, y up, z to its right, its origin on the ground under its middle (cityactivity.js). */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.OzoneCarDamage=factory();
})(typeof self==='object'?self:this,function(){
  'use strict';
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),CELL=.1,NONE=-1;
  /* ------------------------------------------------------------------------------------------------- the shape */
  /** The top of a mesh: verts (stride floats each, position first), index (or none: three vertices a triangle). → { x0, z0, cell, nx, nz,
   *  h (the highest thing in each cell; −1: nothing), len, wide (half the body's length and width, its mirrors not counted), tall }. */
  function field(verts,index,stride=13,cell=CELL){
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,tall=0;const nv=verts.length/stride;
    for(let i=0;i<nv;i++){const x=verts[i*stride],y=verts[i*stride+1],z=verts[i*stride+2];if(x<x0)x0=x;if(x>x1)x1=x;if(z<z0)z0=z;if(z>z1)z1=z;if(y>tall)tall=y;}
    const nx=Math.max(1,Math.ceil((x1-x0)/cell)),nz=Math.max(1,Math.ceil((z1-z0)/cell)),h=new Float32Array(nx*nz).fill(NONE);
    const put=(i,j,y)=>{if(i>=0&&j>=0&&i<nx&&j<nz&&y>h[j*nx+i])h[j*nx+i]=y;},nt=index?index.length/3:nv/3;
    for(let t=0;t<nt;t++){
      const a=(index?index[t*3]:t*3)*stride,b=(index?index[t*3+1]:t*3+1)*stride,c=(index?index[t*3+2]:t*3+2)*stride;
      const ax=(verts[a]-x0)/cell,az=(verts[a+2]-z0)/cell,bx=(verts[b]-x0)/cell,bz=(verts[b+2]-z0)/cell,cx=(verts[c]-x0)/cell,cz=(verts[c+2]-z0)/cell,ay=verts[a+1],by=verts[b+1],cy=verts[c+1];
      put(Math.floor(ax),Math.floor(az),ay);put(Math.floor(bx),Math.floor(bz),by);put(Math.floor(cx),Math.floor(cz),cy);
      const den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(den)<1e-9)continue;
      const i0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),i1=Math.min(nx-1,Math.floor(Math.max(ax,bx,cx))),j0=Math.max(0,Math.floor(Math.min(az,bz,cz))),j1=Math.min(nz-1,Math.floor(Math.max(az,bz,cz)));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const px=i+.5,pz=j+.5,u=((bz-cz)*(px-cx)+(cx-bx)*(pz-cz))/den,v=((cz-az)*(px-cx)+(ax-cx)*(pz-cz))/den,w=1-u-v;
        if(u<-.02||v<-.02||w<-.02)continue;const y=u*ay+v*by+w*cy;if(y>h[j*nx+i])h[j*nx+i]=y;
      }
    }
    // A gap a hand wide between two things (a cab and its box, a door and its mirror) is not somewhere to fall into: it is as high as the lower side.
    for(let pass=0;pass<2;pass++){const was=h.slice();
      for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){if(was[j*nx+i]>=0)continue;
        const l=i>0?was[j*nx+i-1]:NONE,r=i<nx-1?was[j*nx+i+1]:NONE,f=j>0?was[(j-1)*nx+i]:NONE,k=j<nz-1?was[(j+1)*nx+i]:NONE;
        if(l>=0&&r>=0)h[j*nx+i]=Math.min(l,r);else if(f>=0&&k>=0)h[j*nx+i]=Math.min(f,k);}}
    // The body's own width: what sticks out of it for less than a third of its length (a mirror) is not its side.
    let wide=0;for(let j=0;j<nz;j++){let n=0;for(let i=0;i<nx;i++)if(h[j*nx+i]>.25)n++;if(n>nx*.5)wide=Math.max(wide,Math.abs(z0+(j+.5)*cell)+cell*.5);}
    return {x0,z0,cell,nx,nz,h,len:Math.max(x1,-x0),wide:Math.min(wide||Math.max(z1,-z0),Math.max(z1,-z0)),tall};
  }
  /** How high the car's top is at (a ahead of its middle, b to its right), m above its wheels' ground; −1 where there is nothing of it. */
  function top(S,a,b){
    const u=(a-S.x0)/S.cell-.5,v=(b-S.z0)/S.cell-.5,i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j,nx=S.nx,nz=S.nz,h=S.h;
    const at=(p,q)=>p<0||q<0||p>=nx||q>=nz?NONE:h[q*nx+p],near=at(fu<.5?i:i+1,fv<.5?j:j+1);if(near<0)return NONE;
    let h00=at(i,j),h10=at(i+1,j),h01=at(i,j+1),h11=at(i+1,j+1);if(h00<0)h00=near;if(h10<0)h10=near;if(h01<0)h01=near;if(h11<0)h11=near;
    return (h00*(1-fu)+h10*fu)*(1-fv)+(h01*(1-fu)+h11*fu)*fv;
  }
  /** The same in the world, for a car whose origin is at `origin` and whose axes are R (row-major 3 × 3, cityphysics.js): how high (world y) its
   *  top is under (x, z), or null. Good while it is more or less on its wheels (R[4] > .5); what lies on its side or its roof is a box. */
  function rest(S,origin,R,x,z){
    const dx=x-origin[0],dz=z-origin[2];let y=origin[1]+S.tall*.6,H=NONE;
    for(let k=0;k<5;k++){
      const dy=y-origin[1],a=R[0]*dx+R[3]*dy+R[6]*dz,p=R[1]*dx+R[4]*dy+R[7]*dz,b=R[2]*dx+R[5]*dy+R[8]*dz;
      H=top(S,a,b);if(H<0)return null;y+=(H-p)/Math.max(.5,R[4]);
    }
    return y;
  }
  /* ------------------------------------------------------------------------------------------------ the damage */
  const DENTS=4,DEEP=.5,FELT=1,ZONES=['front','rear','left','right'],BOX={len:2.2,wide:.9,tall:1.5};
  const fresh=()=>({dents:[],glass:[0,0,0,0],lamps:[0,0,0,0],steam:0,alarm:0,wear:0,hits:0});
  /** Where the windows' middles are, and the lamps (front left, front right, rear left, rear right), on a body of that size. */
  const panes=S=>[[.28*S.len,S.tall*.8,0],[-.62*S.len,S.tall*.8,0],[-.1*S.len,S.tall*.75,-S.wide],[-.1*S.len,S.tall*.75,S.wide]];
  const lampsOf=S=>[[S.len*.96,.68,-S.wide*.72],[S.len*.96,.68,S.wide*.72],[-S.len*.96,.8,-S.wide*.72],[-S.len*.96,.8,S.wide*.72]];
  /**
   * One knock. D: the car's damage (fresh()); S: its shape ({ len, wide, tall } at least; none: a saloon's); p: where, in its own axes (it is
   * brought onto the body if it is off it; p[1] null: at bumper height); n: the way the blow went, in its own axes (into the car); dv: the change
   * of speed it gave the car (m/s). o.roof: it came down on its roof (a roll). → what happened: [{ type, at (its own axes), zone | lamp, d }].
   */
  function hit(D,S,p,n,dv,o={}){
    S=S||BOX;const out=[];if(!(dv>FELT))return out;
    const at=[clamp(p[0],-S.len,S.len),clamp(p[1]==null?.55:p[1],.2,S.tall),clamp(p[2],-S.wide,S.wide)];
    let l=Math.hypot(n[0],n[1],n[2]);const dir=l>1e-6?[n[0]/l,n[1]/l,n[2]/l]:[-Math.sign(at[0])||-1,0,0];
    // It lands on the car's skin: from where it was aimed, back the way it came to the side or the end it came in by.
    if(Math.hypot(dir[0],dir[2])>.3){let t=1e9;if(dir[0]>1e-6)t=Math.min(t,(at[0]+S.len)/dir[0]);else if(dir[0]<-1e-6)t=Math.min(t,(at[0]-S.len)/dir[0]);if(dir[2]>1e-6)t=Math.min(t,(at[2]+S.wide)/dir[2]);else if(dir[2]<-1e-6)t=Math.min(t,(at[2]-S.wide)/dir[2]);if(t<1e8&&t>0){at[0]-=dir[0]*t;at[2]-=dir[2]*t;}}
    const d=clamp((dv-FELT)*.05,0,DEEP),r=clamp(.42+.075*dv,.5,Math.min(1.5,S.len*.6));
    D.hits++;D.wear=Math.min(1,D.wear+dv*dv/420);
    // A knock where there is a dent already makes that one deeper; a fifth takes the place of the shallowest, or is lost in the nearest.
    let near=null,far=1e9;for(const q of D.dents){const s=Math.hypot(q.p[0]-at[0],q.p[1]-at[1],q.p[2]-at[2]);if(s<far){far=s;near=q;}}
    let dent=null;
    if(near&&far<Math.max(near.r,r)*.6)dent=near;
    else if(D.dents.length<DENTS){dent={p:at,n:dir,r,d:0};D.dents.push(dent);}
    else{const low=D.dents.reduce((a,q)=>q.d<a.d?q:a);if(low.d<d){low.p=at;low.n=dir;low.r=r;low.d=0;dent=low;}else dent=near;}
    if(dent){
      const was=dent.d,k=was/(was+d||1);dent.d=Math.min(DEEP+.08,Math.hypot(was,d));dent.r=Math.max(dent.r,r);
      if(was>0){for(let i=0;i<3;i++){dent.p[i]=dent.p[i]*k+at[i]*(1-k);dent.n[i]=dent.n[i]*k+dir[i]*(1-k);}l=Math.hypot(...dent.n)||1;dent.n=dent.n.map(v=>v/l);}
      out.push({type:'dent',at:dent.p.slice(),d:dent.d,r:dent.r});
    }
    // Glass: the nearer the window, the more of the knock it takes. Crazed at 1, out of its frame at 2.
    const P=panes(S);
    for(let z=0;z<4;z++){
      const s=Math.hypot(P[z][0]-at[0],P[z][2]-at[2]),w=o.roof?.6:Math.max(0,1-s/(1.6*S.len)),was=D.glass[z],now=Math.min(2,was+w*Math.max(0,dv-2.2)/3.2);
      D.glass[z]=now;if(was<1&&now>=1&&now<2)out.push({type:'crack',zone:z,at:P[z]});if(was<2&&now>=2)out.push({type:'shatter',zone:z,at:P[z]});
    }
    // Lamps: one that a dent reaches is out.
    lampsOf(S).forEach((q,i)=>{if(D.lamps[i])return;for(const e of D.dents)if(e.d>.07&&Math.hypot(q[0]-e.p[0],q[2]-e.p[2])<e.r*.75){D.lamps[i]=1;out.push({type:'lamp',lamp:i,at:q});return;}});
    // The radiator: a deep one in the nose, and it steams.
    if(!D.steam&&dent&&dent.d>.2&&dent.p[0]>S.len*.45){D.steam=1;out.push({type:'steam',at:[S.len*.72,Math.min(S.tall,1.05),0]});}
    return out;
  }
  /** Time goes by: an alarm stops, steam thins (it is gone in two minutes). */
  function tick(D,dt){if(D.alarm>0)D.alarm=Math.max(0,D.alarm-dt);if(D.steam>0&&D.steam<2)D.steam=Math.min(2,D.steam+dt/120);}
  /** How much steam is left, 0 to 1. */
  const steaming=D=>D&&D.steam>0&&D.steam<2?clamp((2-D.steam)*1.6,0,1):0;
  /** (4.10) Got going again by somebody with a hammer: the dents beaten out as far as they will come, the radiator stopped, most of what was worn put right.
   *  It still looks it. → D */
  function patch(D){D.dents=D.dents.map(q=>({...q,d:q.d*.42})).filter(q=>q.d>.05);D.steam=0;D.alarm=0;D.wear*=.25;D.glass=D.glass.map(v=>v>=1?0:v);let odd=false;D.lamps=D.lamps.map(v=>v&&!odd?(odd=true,1):0);return D;}
  /** What it does to a car that is driven: pull (rad/s for each m/s: to the right +), top (the share of its speed it still has). */
  function drive(D){
    if(!D||!D.hits)return {pull:0,top:1};
    let side=0;for(const q of D.dents)if(q.p[0]>0)side+=q.d*clamp(q.p[2]*2,-1,1)*(.4+.6*q.d/DEEP);
    return {pull:clamp(side*.02,-.012,.012),top:1-.35*D.wear-(D.steam?.1:0)};
  }
  /** The shader's uniforms (islandflight.js): out.dent (4 × [x, y, z, r]), out.push (4 × [the way × the depth, how far it sags]), out.glass
   *  (the four windows), out.state ([how many dents, the alarm, a seed, the wear]). → true if there is anything to show. */
  function pack(D,out,seed=0){
    out.dent.fill(0);out.push.fill(0);
    D.dents.forEach((q,i)=>{out.dent.set([q.p[0],q.p[1],q.p[2],q.r],i*4);out.push.set([q.n[0]*q.d,q.n[1]*q.d,q.n[2]*q.d,q.d>.24&&q.p[1]<.9?(q.d-.24)*.5:0],i*4);});
    for(let i=0;i<4;i++)out.glass[i]=D.glass[i];
    const any=D.dents.length>0||D.glass.some(g=>g>=1)||D.alarm>0;
    out.state[0]=any?Math.max(1,D.dents.length):0;out.state[1]=D.alarm>0?1:0;out.state[2]=seed;out.state[3]=D.wear;
    return any;
  }
  const uniforms=()=>({dent:new Float32Array(16),push:new Float32Array(16),glass:new Float32Array(4),state:new Float32Array(4)});
  /** A point and a direction of the world in a body's own axes: origin [x, y, z], R its rotation (row-major, cityphysics.js). */
  const into=(origin,R,p)=>{const d=[p[0]-origin[0],p[1]-origin[1],p[2]-origin[2]];return [R[0]*d[0]+R[3]*d[1]+R[6]*d[2],R[1]*d[0]+R[4]*d[1]+R[7]*d[2],R[2]*d[0]+R[5]*d[1]+R[8]*d[2]];};
  const turned=(R,v)=>[R[0]*v[0]+R[3]*v[1]+R[6]*v[2],R[1]*v[0]+R[4]*v[1]+R[7]*v[2],R[2]*v[0]+R[5]*v[1]+R[8]*v[2]];
  /* What the shader does with it. VERT: after a photographed car's own shape is made (q, in its own axes; data its normal) and before it is laid
   * on the street. FRAG_PAINT: on its paint; FRAG_GLASS: on its windows. `harm` goes from one to the other: how dented, the glass, where on it. */
  const GLSL={
    uniforms:'uniform vec4 uDent[4],uDentP[4],uGlassH,uHarm;',
    // q, data: the place and normal in the car's own axes. → harm.x: how dented here (0–1).
    dent:`float dentIn(inout vec3 q,inout vec3 data,vec3 at){
      float most=0.;
      for(int k=0;k<4;k++){
        vec4 D=uDent[k];if(D.w<=0.)continue;vec3 o=at-D.xyz;float s=length(o)/D.w;if(s>=1.)continue;
        float f=1.-s*s*(3.-2.*s),deep=length(uDentP[k].xyz);
        float fold=.78+.3*sin(dot(at,vec3(17.,23.,19.))+uHarm.z)*sin(dot(at,vec3(-11.,7.,29.))+uHarm.z*1.7);
        q+=uDentP[k].xyz*f*fold;q.y-=uDentP[k].w*f*(1.-smoothstep(.3,.9,at.y));
        data=normalize(data-o/max(length(o),.001)*(6.*s*(1.-s)*deep/D.w)*1.4+.5*f*(fold-.78)*vec3(.6,.3,.6));
        most=max(most,f*clamp(deep/.3,.25,1.));
      }
      q.y=max(q.y,min(at.y,.06));return most;
    }`,
  };
  return {CELL,DENTS,DEEP,FELT,ZONES,BOX,field,top,rest,fresh,hit,patch,tick,steaming,drive,pack,uniforms,panes,lampsOf,into,turned,GLSL};
});
