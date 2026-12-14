/* HRDEM World Explorer — terrain hydrology and the Wetland Evidence Index (dependency-free, no DOM).
 *
 * Runs on a square elevation grid (row 0 = north) that may be LARGER than the
 * displayed area: the caller passes the area plus an analysis halo, so flow
 * accumulation, channels and depth to water near the display edge are computed
 * from the ground that actually drains into it.
 *
 * Products (per cell):
 *   filled    Priority-Flood depression fill + ε (Barnes et al. 2014) of the routing surface.
 *   dir       D8 receiver (-1 = drains off the window).
 *   area      Contributing area, m².
 *   channel   Modelled channel: area ≥ the initiation threshold; `strahler` its order.
 *   water     Open water: mapped waterbodies, HRDEM NoData, and detected flat surfaces.
 *   slope     tan β from the raw elevations.
 *   dtw       Cartographic depth to water (Murphy et al.): slope-weighted least-cost
 *             distance from the water cells (channels, mapped watercourses, open water), m.
 *   hand      Height above nearest drainage along the flow path, m.
 *   twi       ln(a / tan β), a = specific catchment area, tan β floored at 0.001.
 *   depr      Depression depth, m: fill of the RAW surface minus the raw surface
 *             (measured before any stream burning, which would open the basin).
 *   tpi       Topographic position at a 15 m radius, m (negative = concave).
 *   wei       The Wetland Evidence Index, 0–1, and `support`, the share of the
 *             evidence weight that resolved. NaN on open water and where nothing resolved.
 *
 * The WEI is the Fraxinus OZONE index (lib/wetlandEvidence.ts, profile `ns-hrdem-v1`),
 * restated here term for term: a weighted mean of five memberships, each a linear
 * ramp in the term's own units, multiplied by a slope gate. It is an INDEX of
 * terrain evidence, not a probability and not a delineation — nothing was fitted,
 * and soils and vegetation are not observed.
 *
 * Conditioning is OZONE's `standard` preset: mapped watercourses burned 2 m, then
 * selective breaching of barriers up to 30 m long and 5 m deep, then Priority-Flood.
 * Differences from OZONE, stated: depression depth is measured on the raw surface
 * (before burning as well as before breaching), flats are routed by the fill's ε
 * gradient rather than a separate flat-resolution pass, and the grid is the
 * explorer's ~2 m mesh rather than a 1 m study grid.
 */
(function(root){
'use strict';

const D8=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];

/** OZONE's shipped profile `ns-hrdem-v1`. full = μ 1, none = μ 0, in the term's units. */
const WEI_PROFILE={
  terms:{
    dtw:{weight:.30,full:.10,none:1.00},
    hand:{weight:.20,full:.50,none:4.00},
    twi:{weight:.18,full:12.0,none:6.50},
    depression:{weight:.17,full:.50,none:.05},
    tpi:{weight:.15,full:-.30,none:.10},
  },
  slopeGate:{full:.04,none:.15},   // tan β: ungated to 4 % grade, fully suppressed at 15 %
  classEdges:[.25,.45,.65,.85],    // unlikely | low | possible | likely | very likely
  candidateThreshold:.45,
  supportFloor:.6,
  mmuM2:500,
  tpiRadiusM:15,
};
const TWI_MIN_TAN=.001,BURN_DEPTH_M=2;

function transferMu(v,full,none){if(!Number.isFinite(v))return NaN;
  if(full<none){if(v<=full)return 1;if(v>=none)return 0;return(none-v)/(none-full);}
  if(v>=full)return 1;if(v<=none)return 0;return(v-none)/(full-none);}
function gateFactor(v,g){if(!Number.isFinite(v)||v<=g.full)return 1;if(v>=g.none)return 0;return(g.none-v)/(g.none-g.full);}

// Binary min-heap of (key, index) pairs, growable (Dijkstra pushes duplicates).
class Heap{constructor(n){this.k=new Float64Array(n);this.v=new Int32Array(n);this.n=0;}
  push(k,v){if(this.n===this.k.length){const K=new Float64Array(this.n*2),V=new Int32Array(this.n*2);K.set(this.k);V.set(this.v);this.k=K;this.v=V;}
    let i=this.n++;while(i>0){const p=(i-1)>>1;if(this.k[p]<=k)break;this.k[i]=this.k[p];this.v[i]=this.v[p];i=p;}this.k[i]=k;this.v[i]=v;}
  pop(){const v=this.v[0],k=this.k[--this.n],w=this.v[this.n];let i=0;for(;;){let c=2*i+1;if(c>=this.n)break;if(c+1<this.n&&this.k[c+1]<this.k[c])c++;if(this.k[c]>=k)break;this.k[i]=this.k[c];this.v[i]=this.v[c];i=c;}this.k[i]=k;this.v[i]=w;return v;}
  top(){return this.k[0];}}

/** Priority-Flood + ε. `order` is ascending in filled elevation: every receiver precedes its donors. */
function priorityFlood(z,N){const n=N*N,filled=new Float64Array(n),done=new Uint8Array(n),order=new Int32Array(n),heap=new Heap(n);let oi=0;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++)if(i===0||j===0||i===N-1||j===N-1){const k=j*N+i;filled[k]=z[k];done[k]=1;heap.push(z[k],k);}
  while(heap.n){const k=heap.pop();order[oi++]=k;const i=k%N,j=(k/N)|0,fz=filled[k];
    for(const [di,dj] of D8){const a=i+di,b=j+dj;if(a<0||b<0||a>=N||b>=N)continue;const m=b*N+a;if(done[m])continue;done[m]=1;
      const v=z[m]<=fz?fz+1e-5*(1+Math.abs(fz)*1e-3):z[m];filled[m]=v;heap.push(v,m);}}
  return{filled,order};}

/**
 * Selective barrier breaching, ported from Fraxinus OZONE (lib/dtwEngine.ts `selectiveBreach`,
 * constrained least-cost breaching in the spirit of Lindsay 2016).
 *
 * Narrow artificial barriers — road embankments, bridge decks, berms — are CARVED instead of
 * filling the depression they impound. Depressions are the cells an ε-fill would raise by more
 * than 5 cm; the lowest cell of each is its pit. From each pit (lowest first, so a shared
 * barrier is carved once) a Dijkstra search limited to `maxCells` steps looks for ground
 * strictly lower than the pit; the cheapest path by carve volume is cut to a descending ramp,
 * unless any single cut would exceed `maxDepth` — those depressions are left to be filled.
 * `work` is mutated. Returns the carves, for drawing and for the record.
 */
const BREACH_EPS=.001,MIN_DEPRESSION_DEPTH=.05;
function selectiveBreach(work,N,maxCells,maxDepth){
  const n=N*N,R=Math.max(1,Math.round(maxCells)),fill=priorityFlood(work,N).filled,paths=[];
  const depressed=new Uint8Array(n);let any=false;for(let i=0;i<n;i++)if(fill[i]>work[i]+MIN_DEPRESSION_DEPTH){depressed[i]=1;any=true;}
  if(!any)return{pitCount:0,paths};
  // One pit per connected depression.
  const comp=new Int32Array(n).fill(-1),pits=[],queue=new Int32Array(n);let cc=0;
  for(let s=0;s<n;s++){if(!depressed[s]||comp[s]!==-1)continue;let head=0,tail=0,minIdx=s;queue[tail++]=s;comp[s]=cc;
    while(head<tail){const c=queue[head++];if(work[c]<work[minIdx])minIdx=c;const ci=c%N,cj=(c/N)|0;
      for(const [di,dj] of D8){const a=ci+di,b=cj+dj;if(a<0||b<0||a>=N||b>=N)continue;const m=b*N+a;if(depressed[m]&&comp[m]===-1){comp[m]=cc;queue[tail++]=m;}}}
    pits.push(minIdx);cc++;}
  pits.sort((a,b)=>work[a]-work[b]);
  // Constrained Dijkstra per pit on a (2R+1)² window; scratch arrays reused by generation stamp.
  const side=2*R+1,W=side*side,cost=new Float64Array(W),pathLen=new Int32Array(W),parent=new Int32Array(W),stamp=new Int32Array(W),settled=new Int32Array(W),heap=new Heap(1024);let gen=0;
  for(const p of pits){const zp=work[p],pc=p%N,pr=(p/N)|0;
    let drained=false;for(const [di,dj] of D8){const a=pc+di,b=pr+dj;if(a<0||b<0||a>=N||b>=N)continue;if(work[b*N+a]<zp-BREACH_EPS){drained=true;break;}}
    if(drained)continue; // an earlier carve already drained it
    gen++;const pL=R*side+R;cost[pL]=0;pathLen[pL]=0;parent[pL]=-1;stamp[pL]=gen;heap.n=0;heap.push(0,pL);let outlet=-1;
    while(heap.n){const li=heap.pop();if(settled[li]===gen)continue;settled[li]=gen;
      const col=pc+(li%side)-R,row=pr+((li/side)|0)-R,gi=row*N+col;
      if(li!==pL&&work[gi]<zp-BREACH_EPS){outlet=li;break;} // goal test on pop: minimal carve volume
      if(pathLen[li]>=R)continue;
      for(const [di,dj] of D8){const a=col+di,b=row+dj;if(a<0||b<0||a>=N||b>=N)continue;const la=a-pc+R,lb=b-pr+R;if(la<0||lb<0||la>=side||lb>=side)continue;
        const nli=lb*side+la;if(settled[nli]===gen)continue;const nc=cost[li]+Math.max(0,work[b*N+a]-zp);
        if(stamp[nli]!==gen||nc<cost[nli]){stamp[nli]=gen;cost[nli]=nc;pathLen[nli]=pathLen[li]+1;parent[nli]=li;heap.push(nc,nli);}}}
    if(outlet===-1)continue; // no outlet within reach: left to filling
    const chain=[];for(let li=outlet;li!==-1;li=parent[li])chain.push(li);chain.reverse();const L=chain.length-1;if(L<1)continue;
    const G=li=>(pr+((li/side)|0)-R)*N+pc+(li%side)-R,zout=work[G(outlet)];
    let tooDeep=false;for(let k=1;k<L&&!tooDeep;k++)if(work[G(chain[k])]-(zp+k/L*(zout-zp))>maxDepth)tooDeep=true;
    if(tooDeep)continue;
    const cells=[];let maxCut=0,cutSum=0;
    for(let k=0;k<=L;k++){const gi=G(chain[k]);cells.push(gi);if(k===0||k===L)continue;const ramp=zp+k/L*(zout-zp);
      if(work[gi]>ramp){const d=work[gi]-ramp;if(d>maxCut)maxCut=d;cutSum+=d;work[gi]=ramp;}}
    paths.push({cells,maxCutM:maxCut,cutSumM:cutSum});}
  return{pitCount:pits.length,paths};}

/** 3×3 erosion (keep=false) or dilation (keep=true) of a 0/1 mask. */
function morph(src,N,keep){const o=new Uint8Array(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){let c=0;
  for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const x=i+a,y=j+b;if(x>=0&&y>=0&&x<N&&y<N){if(src[y*N+x])c++;}else if(!keep)c++;}
  o[j*N+i]=keep?(c>0?1:0):(c===9?1:0);}return o;}

function compute(z,N,cellX,cellZ,opts={}){
  const n=N*N,channelArea=opts.channelAreaM2??10000,P=opts.profile||WEI_PROFILE;
  const cellArea=cellX*cellZ,cellW=Math.sqrt(cellArea),diag=Math.hypot(cellX,cellZ);
  const mappedLine=opts.mappedLine||null,mappedWater=opts.mappedWater||null,nodataMask=opts.waterMask||null;
  // --- Routing surface: raw elevations with mapped watercourses burned in, so modelled flow follows them.
  let zr=z;if(mappedLine){zr=new Float32Array(z);for(let k=0;k<n;k++)if(mappedLine[k])zr[k]-=BURN_DEPTH_M;}
  // --- Breach embankments (OZONE's `standard` conditioning: up to 30 m long, 5 m deep), then fill what is left.
  let breaches=[],pitCount=0;
  if(opts.breach!==false){if(zr===z)zr=new Float32Array(z);const r=selectiveBreach(zr,N,(opts.maxBreachLengthM??30)/((cellX+cellZ)/2),opts.maxBreachDepthM??5);breaches=r.paths;pitCount=r.pitCount;}
  const {filled,order}=priorityFlood(zr,N);
  // --- D8 on the filled routing surface.
  const dir=new Int32Array(n).fill(-1);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i;let best=0,bk=-1;
    for(const [di,dj] of D8){const a=i+di,b=j+dj;if(a<0||b<0||a>=N||b>=N)continue;
      const m=b*N+a,s=(filled[k]-filled[m])/Math.hypot(di*cellX,dj*cellZ);if(s>best){best=s;bk=m;}}
    dir[k]=bk;}
  // --- Flow accumulation (donors before receivers).
  const area=new Float64Array(n).fill(cellArea);
  for(let t=n-1;t>=0;t--){const k=order[t],r=dir[k];if(r>=0)area[r]+=area[k];}
  // What comes in from beyond the window (opts.inflow: [{k, a}], a cell and the area in m² it is known to drain, as a larger
  // model of the land has it): where the window's own drainage falls short there, the shortfall is added at the cell and
  // carried down from it. Upstream targets first, so one below another counts what the one above brought only once.
  if(opts.inflow&&opts.inflow.length){const rk=new Int32Array(n);for(let t=0;t<n;t++)rk[order[t]]=t;
    for(const f of opts.inflow.filter(f=>f.k>=0&&f.k<n&&f.a>0).sort((a,b)=>rk[b.k]-rk[a.k])){const d=f.a-area[f.k];if(d<=0)continue;let k=f.k,g=0;while(k>=0&&g++<n){area[k]+=d;k=dir[k];}}}
  // --- Modelled channels and Strahler order.
  const channel=new Uint8Array(n);for(let k=0;k<n;k++)if(area[k]>=channelArea)channel[k]=1;
  const strahler=new Uint8Array(n),maxIn=new Uint8Array(n),cntMax=new Uint8Array(n);
  for(let t=n-1;t>=0;t--){const k=order[t];if(!channel[k])continue;
    const s=maxIn[k]===0?1:(cntMax[k]>1?maxIn[k]+1:maxIn[k]);strahler[k]=s;const r=dir[k];
    if(r>=0&&channel[r]){if(s>maxIn[r]){maxIn[r]=s;cntMax[r]=1;}else if(s===maxIn[r])cntMax[r]++;}}
  // --- Slope (tan β) from the RAW surface.
  const slope=new Float32Array(n);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i,i0=Math.max(0,i-1),i1=Math.min(N-1,i+1),j0=Math.max(0,j-1),j1=Math.min(N-1,j+1);
    slope[k]=Math.hypot((z[j*N+i1]-z[j*N+i0])/((i1-i0)*cellX),(z[j1*N+i]-z[j0*N+i])/((j1-j0)*cellZ));}
  // --- Depression depth on the RAW surface (pre-burn: burning would open the basin).
  const rawFill=zr!==z?priorityFlood(z,N).filled:filled,depr=new Float32Array(n);
  for(let k=0;k<n;k++)depr[k]=Math.max(0,rawFill[k]-z[k]);
  // --- HAND along the flow path to a set of drainage cells (receivers first).
  const handTo=src=>{const base=new Float64Array(n).fill(NaN),h=new Float32Array(n);
    for(let t=0;t<n;t++){const k=order[t];if(src[k])base[k]=z[k];else if(dir[k]>=0)base[k]=base[dir[k]];}
    for(let k=0;k<n;k++)h[k]=Number.isFinite(base[k])?Math.max(0,z[k]-base[k]):NaN;return h;};
  // --- Open water: mapped waterbodies and NoData, plus detected coherent flat surfaces
  //     (≤ 0.5 % grade, at drainage level or ponded, ≥ 800 m² after a morphological opening).
  const drain0=new Uint8Array(n);for(let k=0;k<n;k++)drain0[k]=channel[k]||(mappedLine&&mappedLine[k])||(mappedWater&&mappedWater[k])||(nodataMask&&nodataMask[k])?1:0;
  const hand0=handTo(drain0);let flat=new Uint8Array(n);
  for(let k=0;k<n;k++){const h=hand0[k];flat[k]=slope[k]<.005&&((Number.isFinite(h)&&h<.15)||depr[k]>.05)?1:0;}
  flat=morph(morph(flat,N,false),N,true);
  const detected=new Uint8Array(n),seen=new Uint8Array(n),stack=new Int32Array(n),minCells=Math.max(9,Math.ceil(800/cellArea));
  for(let s=0;s<n;s++){if(!flat[s]||seen[s])continue;let sp=0;const comp=[];stack[sp++]=s;seen[s]=1;
    while(sp){const k=stack[--sp];comp.push(k);const i=k%N,j=(k/N)|0;
      for(let q=0;q<8;q+=2){const a=i+D8[q][0],b=j+D8[q][1];if(a<0||b<0||a>=N||b>=N)continue;const m=b*N+a;if(flat[m]&&!seen[m]){seen[m]=1;stack[sp++]=m;}}}
    if(comp.length>=minCells)for(const k of comp)detected[k]=1;}
  let water=new Uint8Array(n);for(let k=0;k<n;k++)water[k]=detected[k]||(mappedWater&&mappedWater[k])||(nodataMask&&nodataMask[k])?1:0;
  water=morph(morph(water,N,true),N,false); // close pinholes
  const waterKind=new Uint8Array(n); // 1 = mapped / NoData, 2 = detected only
  for(let k=0;k<n;k++)if(water[k])waterKind[k]=(mappedWater&&mappedWater[k])||(nodataMask&&nodataMask[k])?1:2;
  // --- Drainage cells: every place the model treats as water at the surface.
  const drain=new Uint8Array(n);let drainCells=0;for(let k=0;k<n;k++)if(drain0[k]||water[k]){drain[k]=1;drainCells++;}
  const hand=handTo(drain);
  // --- Depth to water: slope-weighted least-cost distance from the drainage cells.
  const dtw=new Float32Array(n).fill(Infinity);
  { const settled=new Uint8Array(n),heap=new Heap(n);
    for(let k=0;k<n;k++)if(drain[k]){dtw[k]=0;heap.push(0,k);}
    while(heap.n){const d0=heap.top(),c=heap.pop();if(settled[c]||d0>dtw[c])continue;settled[c]=1;const ci=c%N,cj=(c/N)|0,sc=slope[c],base=dtw[c];
      for(const [di,dj] of D8){const a=ci+di,b=cj+dj;if(a<0||b<0||a>=N||b>=N)continue;const m=b*N+a;if(settled[m])continue;
        const nd=base+.5*(sc+slope[m])*(di&&dj?diag:di?cellX:cellZ);if(nd<dtw[m]){dtw[m]=nd;heap.push(nd,m);}}}
    for(let k=0;k<n;k++)if(!Number.isFinite(dtw[k]))dtw[k]=NaN; }
  // --- TWI.
  const twi=new Float32Array(n);for(let k=0;k<n;k++)twi[k]=Math.log((area[k]/cellW)/Math.max(slope[k],TWI_MIN_TAN));
  // --- TPI at a fixed ground radius (summed-area table; the centre is excluded).
  const tpi=new Float32Array(n);
  { const sw=N+1,sat=new Float64Array(sw*sw),rc=Math.max(1,Math.round(P.tpiRadiusM/cellX)),rr=Math.max(1,Math.round(P.tpiRadiusM/cellZ));
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const s=(j+1)*sw+i+1;sat[s]=z[j*N+i]+sat[s-1]+sat[s-sw]-sat[s-sw-1];}
    for(let j=0;j<N;j++){const j0=Math.max(0,j-rr),j1=Math.min(N-1,j+rr);for(let i=0;i<N;i++){const i0=Math.max(0,i-rc),i1=Math.min(N-1,i+rc),k=j*N+i;
      const sum=sat[(j1+1)*sw+i1+1]-sat[j0*sw+i1+1]-sat[(j1+1)*sw+i0]+sat[j0*sw+i0],cnt=(j1-j0+1)*(i1-i0+1)-1;tpi[k]=z[k]-(sum-z[k])/cnt;}} }
  // --- The Wetland Evidence Index.
  const wei=new Float32Array(n).fill(NaN),support=new Float32Array(n).fill(NaN);
  { const T=P.terms,total=T.dtw.weight+T.hand.weight+T.twi.weight+T.depression.weight+T.tpi.weight;
    // With no drainage cell anywhere in the window, DTW and HAND are ABSENT (lower support), never 0.
    const terms=[[drainCells?dtw:null,T.dtw],[drainCells?hand:null,T.hand],[twi,T.twi],[depr,T.depression],[tpi,T.tpi]];
    for(let k=0;k<n;k++){if(water[k])continue; // a lake is not wet ground
      let sw=0,swm=0;for(const [g,t] of terms){if(!g)continue;const mu=transferMu(g[k],t.full,t.none);if(!Number.isFinite(mu))continue;sw+=t.weight;swm+=t.weight*mu;}
      support[k]=sw/total;if(sw<=0)continue;wei[k]=(swm/sw)*gateFactor(slope[k],P.slopeGate);} }
  // --- Distance (m) to the nearest drainage cell: two-pass chamfer.
  const chanDist=new Float32Array(n).fill(1e9);
  for(let k=0;k<n;k++)if(drain[k])chanDist[k]=0;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i;let v=chanDist[k];
    if(i>0)v=Math.min(v,chanDist[k-1]+cellX);if(j>0){v=Math.min(v,chanDist[k-N]+cellZ);if(i>0)v=Math.min(v,chanDist[k-N-1]+diag);if(i<N-1)v=Math.min(v,chanDist[k-N+1]+diag);}chanDist[k]=v;}
  for(let j=N-1;j>=0;j--)for(let i=N-1;i>=0;i--){const k=j*N+i;let v=chanDist[k];
    if(i<N-1)v=Math.min(v,chanDist[k+1]+cellX);if(j<N-1){v=Math.min(v,chanDist[k+N]+cellZ);if(i<N-1)v=Math.min(v,chanDist[k+N+1]+diag);if(i>0)v=Math.min(v,chanDist[k+N-1]+diag);}chanDist[k]=v;}
  // --- Modelled channel polylines (grid indices). A line stops where it meets mapped
  //     water, so a reach that is already mapped is not drawn twice.
  const shown=new Uint8Array(n);for(let k=0;k<n;k++)shown[k]=channel[k]&&!water[k]&&!(mappedLine&&mappedLine[k])?1:0;
  const hasDonor=new Uint8Array(n);for(let k=0;k<n;k++)if(shown[k]&&dir[k]>=0&&shown[dir[k]])hasDonor[dir[k]]=1;
  const heads=[];for(let k=0;k<n;k++)if(shown[k]&&!hasDonor[k])heads.push(k);
  heads.sort((a,b)=>filled[b]-filled[a]);
  const lines=[],visited=new Uint8Array(n);
  for(const h of heads){const pts=[];let k=h;
    for(;;){pts.push(k);if(visited[k])break;visited[k]=1;const r=dir[k];if(r<0||!channel[r])break;if(!shown[r]){pts.push(r);break;}k=r;}
    if(pts.length>=2)lines.push({cells:pts});}
  return{N,breaches,pitCount,filled,dir,area,channel,strahler,slope,hand,dtw,twi,tpi,depr,wei,support,water,waterKind,chanDist,lines,profile:P};
}

/**
 * Potential-wetland candidates at a threshold: cells with wei ≥ threshold and
 * support ≥ the floor, in 4-connected patches of at least the minimum mapping unit.
 * Returns the mask, its cell count, and `field` — the index with sub-MMU patches
 * and unscored cells pushed below the threshold — whose level set IS the boundary.
 */
function candidates(wei,support,N,cellArea,threshold,P=WEI_PROFILE){
  const n=N*N,cand=new Uint8Array(n),hit=new Uint8Array(n),seen=new Uint8Array(n),stack=new Int32Array(n),minCells=Math.max(1,Math.ceil(P.mmuM2/cellArea));
  for(let k=0;k<n;k++)hit[k]=wei[k]>=threshold&&support[k]>=P.supportFloor?1:0;
  let cells=0,patches=0;
  for(let s=0;s<n;s++){if(!hit[s]||seen[s])continue;let sp=0;const comp=[];stack[sp++]=s;seen[s]=1;
    while(sp){const k=stack[--sp];comp.push(k);const i=k%N,j=(k/N)|0;
      if(i>0&&hit[k-1]&&!seen[k-1]){seen[k-1]=1;stack[sp++]=k-1;}if(i<N-1&&hit[k+1]&&!seen[k+1]){seen[k+1]=1;stack[sp++]=k+1;}
      if(j>0&&hit[k-N]&&!seen[k-N]){seen[k-N]=1;stack[sp++]=k-N;}if(j<N-1&&hit[k+N]&&!seen[k+N]){seen[k+N]=1;stack[sp++]=k+N;}}
    if(comp.length>=minCells){patches++;cells+=comp.length;for(const k of comp)cand[k]=1;}}
  const field=new Float32Array(n),below=threshold-.02;
  for(let k=0;k<n;k++)field[k]=cand[k]?wei[k]:Number.isFinite(wei[k])?Math.min(wei[k],below):0;
  return{mask:cand,cells,patches,field};
}

/**
 * Level set of `f` at `level` by marching squares, joined into polylines of
 * [col,row] in fractional grid coordinates. Crossings are interpolated, so the
 * line sits where the field crosses the level, not on a cell edge.
 */
function contourLines(f,N,level){
  const pts=new Map(),adj=new Map(); // edge id → point; edge id → neighbouring edge ids
  const H=(i,j)=>j*N+i,V=(i,j)=>N*N+j*N+i;
  const link=(a,b)=>{(adj.get(a)||adj.set(a,[]).get(a)).push(b);(adj.get(b)||adj.set(b,[]).get(b)).push(a);};
  for(let j=0;j<N-1;j++)for(let i=0;i<N-1;i++){
    const a=f[j*N+i],b=f[j*N+i+1],c=f[(j+1)*N+i+1],d=f[(j+1)*N+i];
    const idx=(a>=level?8:0)|(b>=level?4:0)|(c>=level?2:0)|(d>=level?1:0);if(idx===0||idx===15)continue;
    const T=H(i,j),R=V(i+1,j),B=H(i,j+1),L=V(i,j);
    if(!pts.has(T)&&(a>=level)!==(b>=level))pts.set(T,[i+(level-a)/(b-a),j]);
    if(!pts.has(R)&&(b>=level)!==(c>=level))pts.set(R,[i+1,j+(level-b)/(c-b)]);
    if(!pts.has(B)&&(d>=level)!==(c>=level))pts.set(B,[i+(level-d)/(c-d),j+1]);
    if(!pts.has(L)&&(a>=level)!==(d>=level))pts.set(L,[i,j+(level-a)/(d-a)]);
    switch(idx){case 1:case 14:link(L,B);break;case 2:case 13:link(B,R);break;case 3:case 12:link(L,R);break;case 4:case 11:link(T,R);break;
      case 6:case 9:link(T,B);break;case 7:case 8:link(T,L);break;
      case 5:case 10:{const hi=(a+b+c+d)/4>=level;if((idx===5)===hi){link(T,L);link(B,R);}else{link(T,R);link(L,B);}break;}}}
  const used=new Set(),lines=[];
  const walk=start=>{const line=[];let prev=-1,cur=start;
    for(;;){used.add(cur);line.push(pts.get(cur));const nb=adj.get(cur),next=nb.find(e=>e!==prev&&!used.has(e));
      if(next===undefined){if(nb.length===2&&nb.includes(start)&&cur!==start&&line.length>2)line.push(pts.get(start));break;}prev=cur;cur=next;}
    return line;};
  for(const [e,nb] of adj)if(nb.length===1&&!used.has(e))lines.push(walk(e));   // open lines first, from their ends
  for(const e of adj.keys())if(!used.has(e))lines.push(walk(e));                  // then closed rings
  return lines.filter(l=>l.length>=2);
}

/** Burn polylines (arrays of [col,row], fractional) onto an N×N mask. */
function rasterizeLines(lines,N,mask){mask=mask||new Uint8Array(N*N);
  for(const l of lines)for(let q=0;q<l.length-1;q++){const [x0,y0]=l[q],[x1,y1]=l[q+1],steps=Math.max(1,Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))*2));
    for(let s=0;s<=steps;s++){const x=Math.round(x0+(x1-x0)*s/steps),y=Math.round(y0+(y1-y0)*s/steps);if(x>=0&&y>=0&&x<N&&y<N)mask[y*N+x]=1;}}
  return mask;}
/** Fill polygons (each an array of rings of [col,row]; even-odd, so holes work) onto an N×N mask. */
function rasterizePolygons(polys,N,mask){mask=mask||new Uint8Array(N*N);
  for(const rings of polys){let y0=Infinity,y1=-Infinity;for(const r of rings)for(const p of r){if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1];}
    for(let y=Math.max(0,Math.ceil(y0));y<=Math.min(N-1,Math.floor(y1));y++){const xs=[];
      for(const r of rings)for(let q=0,m=r.length;q<m;q++){const a=r[q],b=r[(q+1)%m];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))xs.push(a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0]));}
      xs.sort((p,q)=>p-q);for(let q=0;q+1<xs.length;q+=2)for(let x=Math.max(0,Math.ceil(xs[q]));x<=Math.min(N-1,Math.floor(xs[q+1]));x++)mask[y*N+x]=1;}}
  return mask;}

const api={compute,priorityFlood,selectiveBreach,candidates,contourLines,rasterizeLines,rasterizePolygons,transferMu,gateFactor,WEI_PROFILE};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HRDEMHydro=api;
})(typeof self!=='undefined'?self:this);
