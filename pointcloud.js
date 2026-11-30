/* HRDEM World Explorer — LiDAR point cloud (COPC) loader.
 *
 * Reads the classified LiDAR returns for the square from NRCan's CanElevation point clouds — Cloud Optimized Point
 * Cloud (COPC) files on S3, read by HTTP range request — so the scene can show what the laser actually measured in
 * place of invented trees, and so the ground can be textured by what the returns say is there.
 *
 * Coverage: catalog/index.json lists the acquisition projects indexed so far — Halifax County in Nova Scotia, and
 * every NRCan-hosted project in Prince Edward Island, New Brunswick and Newfoundland — each with its own tile file,
 * fetched only when the square falls inside that project's extent (tools/build-copc-index.py builds them from the
 * files' own headers). Where nothing is indexed there is nothing to load, and the loader says so.
 *
 * Projects overlap: New Brunswick was flown several times. One project is read per load — the one covering most of
 * the square, the newest among equals — never a mix, which would double the density and blend different years.
 *
 * A COPC file is an octree: each level doubles the point density. The loader takes whole levels, coarsest first,
 * until the next level would pass the point budget — so a budget is an even thinning of the cloud, never a crop.
 *
 * copc.js and laz-perf (the LAZ decoder, WebAssembly) are loaded on demand from jsDelivr.
 */
(()=>{
'use strict';
const COPC_LIB='https://cdn.jsdelivr.net/npm/copc@0.0.9/+esm',LAZ_LIB='https://cdn.jsdelivr.net/npm/laz-perf@0.0.7/lib/web/index.js/+esm',LAZ_WASM='https://cdn.jsdelivr.net/npm/laz-perf@0.0.7/lib/web/laz-perf.wasm';
let libs=null,index=null;
async function loadLibs(){if(!libs){const [{Copc},LP]=await Promise.all([import(COPC_LIB),import(LAZ_LIB)]);const create=LP.createLazPerf||LP.default?.createLazPerf||LP.default;
  libs={Copc,lazPerf:await create({locateFile:()=>LAZ_WASM})};}return libs;}
async function loadIndex(){if(!index){const r=await fetch('catalog/index.json');if(!r.ok)throw new Error('point-cloud tile index unavailable');index=await r.json();}return index;}
const tileFiles=new Map();
function loadTiles(file){if(!tileFiles.has(file))tileFiles.set(file,fetch('catalog/'+file).then(r=>{if(!r.ok)throw new Error('tile list '+file+' unavailable');return r.json();}).catch(e=>{tileFiles.delete(file);throw e;}));return tileFiles.get(file);}

// Transverse Mercator forward (Krüger series, GRS80), for NAD83(CSRS) UTM / MTM grids. Sub-millimetre inside a zone.
function tmForward(lat,lon,lon0,k0,fe,fn){const a=6378137,f=1/298.257222101,n=f/(2-f),A=a/(1+n)*(1+n*n/4+n**4/64);
  const al=[n/2-2*n*n/3+5*n**3/16,13*n*n/48-3*n**3/5,61*n**3/240],ph=lat*Math.PI/180,la=(lon-lon0)*Math.PI/180,e=2*Math.sqrt(n)/(1+n);
  const t=Math.sinh(Math.atanh(Math.sin(ph))-e*Math.atanh(e*Math.sin(ph))),xi=Math.atan2(t,Math.cos(la)),eta=Math.atanh(Math.sin(la)/Math.sqrt(1+t*t));
  let E=eta,N=xi;for(let j=1;j<=3;j++){E+=al[j-1]*Math.cos(2*j*xi)*Math.sinh(2*j*eta);N+=al[j-1]*Math.sin(2*j*xi)*Math.cosh(2*j*eta);}
  return[fe+k0*A*E,fn+k0*A*N];}
const CRS={'EPSG:2961':(lat,lon)=>tmForward(lat,lon,-63,.9996,500000,0),'EPSG:2960':(lat,lon)=>tmForward(lat,lon,-69,.9996,500000,0),'EPSG:2962':(lat,lon)=>tmForward(lat,lon,-57,.9996,500000,0),'EPSG:3761':(lat,lon)=>tmForward(lat,lon,-51,.9996,500000,0)};
function metresPerDeg(lat){const p=lat*Math.PI/180;return{lat:111132.92-559.82*Math.cos(2*p)+1.175*Math.cos(4*p),lon:111412.84*Math.cos(p)-93.5*Math.cos(3*p)};}

/**
 * @returns {x,y,z: Float32Array local metres (x east, y elevation, z south), cls, intensity, ret (return number), last (1 = last of its pulse), count, …}
 */
async function load(lat,lon,sizeM,opts,status,signal){
  const budget=opts.budget||3e6,idx=await loadIndex(),m=metresPerDeg(lat),half=sizeM/2,out={x:[],y:[],z:[],cls:[],intensity:[],ret:[],last:[]};
  const cands=[];
  for(const prj of idx.projects){const fwd=CRS[prj.crs];if(!fwd)continue;
    // Grid coordinates of the centre and of points 100 m east and 100 m south give the local ↔ grid affine (scale factor and convergence included).
    const c=fwd(lat,lon),e=fwd(lat,lon+100/m.lon),s=fwd(lat-100/m.lat,lon),ax=(e[0]-c[0])/100,ay=(e[1]-c[1])/100,bx=(s[0]-c[0])/100,by=(s[1]-c[1])/100,det=ax*by-bx*ay;
    const toLocal=(E,N)=>{const dE=E-c[0],dN=N-c[1];return[(dE*by-bx*dN)/det,(ax*dN-ay*dE)/det];},toGrid=(x,z)=>[c[0]+ax*x+bx*z,c[1]+ay*x+by*z];
    const cs=[[-half,-half],[half,-half],[half,half],[-half,half]].map(p=>toGrid(p[0],p[1])),box=[Math.min(...cs.map(p=>p[0])),Math.min(...cs.map(p=>p[1])),Math.max(...cs.map(p=>p[0])),Math.max(...cs.map(p=>p[1]))];
    if(!(prj.bbox[0]<box[2]&&prj.bbox[2]>box[0]&&prj.bbox[1]<box[3]&&prj.bbox[3]>box[1]))continue;
    status(`Checking ${prj.label}…`);const tf=await loadTiles(prj.file),tiles=[];let cover=0;
    for(const t of tf.tiles){const ox=Math.min(t[3],box[2])-Math.max(t[1],box[0]),oy=Math.min(t[4],box[3])-Math.max(t[2],box[1]);if(ox<=0||oy<=0)continue;cover+=ox*oy;
      tiles.push({url:idx.baseUrl+tf.prefix+t[0]+tf.suffix,name:t[0],project:prj.label,jurisdiction:prj.jurisdiction,year:prj.year,toLocal,box,points:t[5]});}
    if(tiles.length)cands.push({prj,tiles,cover:Math.min(1,cover/((box[2]-box[0])*(box[3]-box[1])))});}
  if(!cands.length)throw new Error('No LiDAR point cloud is indexed here — coverage is Halifax County (NS), Prince Edward Island, New Brunswick and parts of Newfoundland');
  // One project: the fullest cover of the square, and the newest among those within 10% of it.
  const best=Math.max(...cands.map(c=>c.cover)),pick=opts.project?cands.find(c=>c.prj.id===opts.project)||cands[0]:cands.filter(c=>c.cover>=best-.1).sort((a,b)=>(b.prj.year||0)-(a.prj.year||0))[0],found=pick.tiles;
  status(`Opening ${found.length} point-cloud tile${found.length>1?'s':''}…`);
  const {Copc,lazPerf}=await loadLibs();
  // 1. Headers and octree hierarchies; list every node that touches the square, with the share of it inside.
  const nodes=[];
  for(const t of found){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
    const copc=await Copc.create(t.url),cube=copc.info.cube,span=cube[3]-cube[0];let pages=[copc.info.rootHierarchyPage];
    while(pages.length){const pg=pages.shift(),h=await Copc.loadHierarchyPage(t.url,pg);
      for(const [key,n] of Object.entries(h.nodes)){if(!n||!n.pointCount)continue;const [d,i,j]=key.split('-').map(Number),s=span/2**d,x0=cube[0]+i*s,y0=cube[1]+j*s;
        const ox=Math.max(0,Math.min(x0+s,t.box[2])-Math.max(x0,t.box[0])),oy=Math.max(0,Math.min(y0+s,t.box[3])-Math.max(y0,t.box[1]));if(ox<=0||oy<=0)continue;
        nodes.push({t,copc,n,d,est:n.pointCount*ox*oy/(s*s)});}
      for(const [key,pg2] of Object.entries(h.pages||{})){if(!pg2)continue;const [d,i,j]=key.split('-').map(Number),s=span/2**d,x0=cube[0]+i*s,y0=cube[1]+j*s;if(x0<t.box[2]&&x0+s>t.box[0]&&y0<t.box[3]&&y0+s>t.box[1])pages.push(pg2);}}}
  // 2. Whole octree levels, coarsest first, while the estimate stays inside the budget.
  const byDepth=new Map();for(const n of nodes)byDepth.set(n.d,(byDepth.get(n.d)||0)+n.est);
  const depths=[...byDepth.keys()].sort((a,b)=>a-b);let take=-1,sum=0,total=0;for(const d of depths)total+=byDepth.get(d);
  for(const d of depths){if(sum+byDepth.get(d)>budget&&take>=0)break;sum+=byDepth.get(d);take=d;}
  const chosen=nodes.filter(n=>n.d<=take);let done=0;
  // 3. Decode, a few nodes in flight at a time.
  const work=async nd=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
    const v=await Copc.loadPointDataView(nd.t.url,nd.copc,nd.n,{lazPerf}),gx=v.getter('X'),gy=v.getter('Y'),gz=v.getter('Z'),gc=v.getter('Classification'),gi=v.getter('Intensity'),gr=v.getter('ReturnNumber'),gn=v.getter('NumberOfReturns');
    for(let k=0;k<v.pointCount;k++){const c=gc(k);if(c===7||c===18)continue;const [x,z]=nd.t.toLocal(gx(k),gy(k));if(Math.abs(x)>half||Math.abs(z)>half)continue;
      out.x.push(x);out.y.push(gz(k));out.z.push(z);out.cls.push(c);out.intensity.push(gi(k));const r=gr(k);out.ret.push(r);out.last.push(r>=gn(k)?1:0);}
    done++;status(`Decoding LiDAR returns… ${done}/${chosen.length} blocks, ${(out.x.length/1e6).toFixed(2)} M points`);};
  let next=0;await Promise.all(Array.from({length:Math.min(4,chosen.length)},async()=>{while(next<chosen.length)await work(chosen[next++]);}));
  if(!out.x.length)throw new Error('The point-cloud tiles hold no returns inside this square');
  // Intensity is scanner-relative: rescale to 0–255 between its 2nd and 98th percentiles.
  const smp=[];for(let k=0;k<out.intensity.length;k+=Math.max(1,Math.floor(out.intensity.length/20000)))smp.push(out.intensity[k]);smp.sort((a,b)=>a-b);
  const lo=smp[Math.floor(smp.length*.02)],hi=Math.max(lo+1,smp[Math.floor(smp.length*.98)]),inten=new Uint8Array(out.intensity.length);
  for(let k=0;k<inten.length;k++)inten[k]=Math.max(0,Math.min(255,(out.intensity[k]-lo)/(hi-lo)*255));
  const classes={};for(const c of out.cls)classes[c]=(classes[c]||0)+1;
  return{count:out.x.length,x:Float32Array.from(out.x),y:Float32Array.from(out.y),z:Float32Array.from(out.z),cls:Uint8Array.from(out.cls),intensity:inten,ret:Uint8Array.from(out.ret),last:Uint8Array.from(out.last),
    classes,tiles:found.map(t=>t.name),project:found[0].project,jurisdiction:found[0].jurisdiction,year:found[0].year,projectId:pick.prj.id,coverPct:Math.round(pick.cover*100),alternatives:cands.filter(c=>c!==pick).map(c=>({id:c.prj.id,label:c.prj.label,year:c.prj.year,coverPct:Math.round(c.cover*100)})),depth:take,maxDepth:depths[depths.length-1],available:Math.round(total),density:out.x.length/(sizeM*sizeM)};
}
const CLASS_NAMES={1:'Unclassified',2:'Ground',3:'Low vegetation',4:'Medium vegetation',5:'High vegetation',6:'Building',9:'Water',17:'Bridge deck'};
window.HRDEMPointCloud={load,CLASS_NAMES};
})();
