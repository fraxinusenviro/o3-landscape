/* Map loader — pick a square anywhere on a world map and load its bare-earth DTM straight into the explorer.
 *
 * 1.98: worldwide. The square is read from the finest national LiDAR service that covers it (lidarsources.js: Canada,
 * the United States, France, the Netherlands, England, Spain, Norway, Japan), and from the global Terrarium tiles (~30 m,
 * not LiDAR) where none does. The map shows that coverage. In Canada the source is NRCan HRDEM, read as before:
 *
 * Two sources, the same order GPS2026felt uses (lib/elevationSource.ts):
 *   1. HRDEM mosaic WCS 1.1.1 (server-rendered; fastest for a small box)
 *   2. HRDEM STAC COGs (hrdem-mosaic-1m, then -2m), read by HTTP range request
 *      and resampled here — static files on S3, so it survives a WCS outage.
 * "Auto" tries the WCS and falls back to the STAC.
 *
 * Both are requested on a lon/lat grid whose cell size is fixed in METRES at
 * the square's centre latitude, so the explorer's metre scale is preserved.
 * Leaflet, proj4 and geotiff.js are loaded on demand from jsDelivr.
 */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const WCS='https://datacube.services.geo.ca/wrapper/ogc/elevation-hrdem-mosaic';
const STAC='https://datacube.services.geo.ca/stac/api';
const STAC_COLLECTIONS=['hrdem-mosaic-1m','hrdem-mosaic-2m'];
const EPSG3979='+proj=lcc +lat_0=49 +lon_0=-95 +lat_1=49 +lat_2=77 +x_0=0 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
const LIBS={
  leafletJs:'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  leafletCss:'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
  proj4:'https://cdn.jsdelivr.net/npm/proj4@2.11.0/dist/proj4.js',
  geotiff:'https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js'
};
const WCS_TIMEOUT_MS=30000,STAC_TIMEOUT_MS=60000;
const STORE='hrdem.mapPick';

// ---------- small helpers ----------
const loaded={};
function loadScript(src){return loaded[src]||(loaded[src]=new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.async=true;s.onload=res;s.onerror=()=>{delete loaded[src];rej(new Error('Could not load '+src.split('/npm/')[1]+' — check your connection'));};document.head.appendChild(s);}));}
function loadCss(href){if(document.querySelector(`link[href="${href}"]`))return;const l=document.createElement('link');l.rel='stylesheet';l.href=href;document.head.appendChild(l);}
// WGS84 metres per degree at a latitude (standard series; sub-centimetre over 1 km).
function metresPerDeg(lat){const p=lat*Math.PI/180;return{lat:111132.92-559.82*Math.cos(2*p)+1.175*Math.cos(4*p),lon:111412.84*Math.cos(p)-93.5*Math.cos(3*p)};}
function squareBounds(lat,lon,size){const m=metresPerDeg(lat),h=size/2;return{west:lon-h/m.lon,east:lon+h/m.lon,south:lat-h/m.lat,north:lat+h/m.lat};}
function fmtLat(v){return Math.abs(v).toFixed(5)+'° '+(v>=0?'N':'S');}
function fmtLon(v){return Math.abs(v).toFixed(5)+'° '+(v>=0?'E':'W');}
const LS=()=>window.OzoneLidar;
const inNS=(lat,lon)=>lat>=43.3&&lat<=47.1&&lon>=-66.5&&lon<=-59.6; // the NS Topographic Database's hydrography
function withTimeout(ms,outer,label){const c=new AbortController();const t=setTimeout(()=>c.abort(new Error(label+' timed out after '+Math.round(ms/1000)+' s')),ms);
  const on=()=>c.abort(outer.reason);if(outer){if(outer.aborted)c.abort(outer.reason);else outer.addEventListener('abort',on,{once:true});}
  return{signal:c.signal,done:()=>{clearTimeout(t);outer?.removeEventListener('abort',on);}};}
function abortError(signal){const r=signal?.reason;return r instanceof Error?r:new DOMException('Cancelled','AbortError');}

// ---------- source 1: WCS ----------
function extractMultipart(buf,ct){const m=ct.match(/boundary=["']?([^"';\s]+)["']?/i);if(!m)return buf;const b='--'+m[1];const s=new TextDecoder('latin1').decode(buf);let from=0;
  while(from<s.length){const p=s.indexOf(b,from);if(p<0)break;const le=s.indexOf('\r\n',p);if(le<0)break;const he=s.indexOf('\r\n\r\n',le+2);if(he<0)break;
    const hdr=s.slice(le+2,he).toLowerCase(),ds=he+4;if(hdr.includes('image/')||hdr.includes('octet-stream')){const nb=s.indexOf('\r\n'+b,ds);return buf.slice(ds,nb<0?s.length:nb);}from=ds;}
  return buf;}
async function fetchWcs(bb,w,h,signal,status,surface='dtm'){
  // GRIDOFFSETS: longitude step FIRST and NEGATIVE, then latitude step — the only
  // convention the GeoTrellis wrapper accepts without transposing the grid.
  const lonStep=((bb.east-bb.west)/w).toFixed(9),latStep=((bb.north-bb.south)/h).toFixed(9);
  const url=`${WCS}?SERVICE=WCS&VERSION=1.1.1&REQUEST=GetCoverage&IDENTIFIER=${surface}`+
    `&BOUNDINGBOX=${bb.south},${bb.west},${bb.north},${bb.east},urn:ogc:def:crs:EPSG::4326`+
    `&GRIDBASECRS=urn:ogc:def:crs:EPSG::4326&GRIDCS=urn:ogc:def:crs:OGC::CS0002&GRIDTYPE=urn:ogc:def:method:WCS:1.1:2dSimpleGrid`+
    `&GRIDOFFSETS=-${lonStep},${latStep}&FORMAT=image/geotiff`;
  for(let attempt=1;attempt<=2;attempt++){
    status(attempt===1?`Requesting HRDEM ${surface.toUpperCase()} from the NRCan WCS…`:'WCS returned no data — retrying…');
    const t=withTimeout(WCS_TIMEOUT_MS,signal,'WCS request');
    try{
      const r=await fetch(url,{signal:t.signal});const ct=r.headers.get('content-type')||'';
      if(!r.ok)throw new Error('WCS HTTP '+r.status);
      let buf=await r.arrayBuffer();
      // The wrapper sometimes answers 200 with a bare JSON `null`; it serves the same request moments later.
      if(ct.includes('json')||buf.byteLength<256){if(attempt<2)continue;throw new Error('WCS returned no coverage');}
      if(ct.includes('multipart'))buf=extractMultipart(buf,ct);
      status('Decoding GeoTIFF…');
      const tiff=await GeoTIFF.fromArrayBuffer(buf),img=await tiff.getImage();
      const [band]=await img.readRasters({samples:[0]});
      const nd=img.getGDALNoData();
      return{values:Float32Array.from(band),width:img.getWidth(),height:img.getHeight(),nodata:nd==null?null:Number(nd),source:'WCS'};
    }catch(e){if(signal?.aborted)throw abortError(signal);if(t.signal.aborted)throw abortError(t.signal);throw e;}finally{t.done();}
  }
}

// ---------- source 2: STAC COGs ----------
async function fetchStac(bb,w,h,signal,status,surface='dtm'){
  const t=withTimeout(STAC_TIMEOUT_MS,signal,'STAC read');
  try{
    status('Searching the NRCan STAC catalogue…');
    const q=`${STAC}/search?collections=${STAC_COLLECTIONS.join(',')}&bbox=${[bb.west,bb.south,bb.east,bb.north].map(v=>v.toFixed(6)).join(',')}&limit=20`;
    const r=await fetch(q,{signal:t.signal});if(!r.ok)throw new Error('STAC search HTTP '+r.status);
    const items=((await r.json()).features||[]).filter(f=>f.assets?.[surface]?.href&&STAC_COLLECTIONS.includes(f.collection))
      .sort((a,b)=>STAC_COLLECTIONS.indexOf(a.collection)-STAC_COLLECTIONS.indexOf(b.collection));
    if(!items.length)throw new Error('No HRDEM mosaic covers this square');
    const toSrc=proj4('EPSG:4326',EPSG3979);
    // Output cell centres in EPSG:3979, computed once and shared by every COG.
    const dLon=(bb.east-bb.west)/w,dLat=(bb.north-bb.south)/h,px=new Float64Array(w*h*2);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){const [x,y]=toSrc.forward([bb.west+(i+.5)*dLon,bb.north-(j+.5)*dLat]);px[(j*w+i)*2]=x;px[(j*w+i)*2+1]=y;}
    const out=new Float32Array(w*h).fill(NaN);let filled=0;
    for(const item of items){
      if(filled===out.length)break;
      status(`Reading ${item.collection} ${surface.toUpperCase()} (${item.id}) by range request…`);
      const tiff=await GeoTIFF.fromUrl(item.assets[surface].href,{allowFullFile:false});
      const img=await tiff.getImage(),[ox,oy]=img.getOrigin(),[rx,ry]=img.getResolution(),iw=img.getWidth(),ih=img.getHeight();
      const keys=img.getGeoKeys()||{};if(keys.ProjectedCSTypeGeoKey&&keys.ProjectedCSTypeGeoKey!==3979){console.warn('[HRDEM STAC] unexpected CRS',keys.ProjectedCSTypeGeoKey,'— skipped');continue;}
      let minC=Infinity,maxC=-Infinity,minR=Infinity,maxR=-Infinity;
      for(let k=0;k<w*h;k++){const c=(px[k*2]-ox)/rx-.5,rr=(px[k*2+1]-oy)/ry-.5;if(c<minC)minC=c;if(c>maxC)maxC=c;if(rr<minR)minR=rr;if(rr>maxR)maxR=rr;}
      const left=Math.max(0,Math.floor(minC)-1),top=Math.max(0,Math.floor(minR)-1),right=Math.min(iw,Math.ceil(maxC)+2),bottom=Math.min(ih,Math.ceil(maxR)+2);
      if(right<=left||bottom<=top)continue;
      const [band]=await img.readRasters({window:[left,top,right,bottom],samples:[0],signal:t.signal});
      const ww=right-left,wh=bottom-top,nd=img.getGDALNoData(),ndv=nd==null?null:Number(nd);
      const at=(c,r)=>{if(c<0||r<0||c>=ww||r>=wh)return NaN;const v=band[r*ww+c];return(ndv!=null&&v===ndv)||v<-1000||!Number.isFinite(v)?NaN:v;};
      for(let k=0;k<w*h;k++){if(!Number.isNaN(out[k]))continue;
        const c=(px[k*2]-ox)/rx-.5-left,rr=(px[k*2+1]-oy)/ry-.5-top,c0=Math.floor(c),r0=Math.floor(rr),u=c-c0,v=rr-r0;
        const a=at(c0,r0),b=at(c0+1,r0),cc=at(c0,r0+1),d=at(c0+1,r0+1);let val;
        if(Number.isFinite(a)&&Number.isFinite(b)&&Number.isFinite(cc)&&Number.isFinite(d))val=(a*(1-u)+b*u)*(1-v)+(cc*(1-u)+d*u)*v;
        else val=at(Math.round(c),Math.round(rr)); // edge of data: nearest neighbour
        if(Number.isFinite(val)){out[k]=val;filled++;}}
    }
    if(!filled)throw new Error('The STAC COGs hold no elevation for this square');
    return{values:out,width:w,height:h,nodata:null,source:'STAC'};
  }catch(e){if(signal?.aborted)throw abortError(signal);if(t.signal.aborted)throw abortError(t.signal);throw e;}finally{t.done();}
}

// ---------- any source (lidarsources.js) ----------
// The sources asked for a square at (lat, lon), in order. 'wcs' and 'stac' keep the HRDEM-only choices; 'global' is the
// Terrarium tiles alone; 'auto' is every source that covers the place, finest LiDAR first, the global tiles last.
function sourcesFor(lat,lon,choice){const L=LS(),hrdem={id:'hrdem',kind:'hrdem',name:'NRCan HRDEM',country:'Canada',res:1,lidar:true,datum:'CGVD2013',dsm:true};
  if(!L)return[hrdem];if(choice==='wcs'||choice==='stac')return[L.byId('hrdem')];if(choice==='global')return[L.byId('terrarium')];return L.sourcesAt(lat,lon);}
function validShare(r){const v=r.values;let n=0;for(let k=0;k<v.length;k++){const x=v[k];if(!((r.nodata!=null&&x===r.nodata)||x<-1000||x>10000||!Number.isFinite(x)))n++;}return n/Math.max(1,v.length);}
/** A grid over a lon/lat box from the first source that covers it and answers with enough data: the raster and `src`. */
async function fetchAny(lat,lon,bb,w,h,signal,status,o={}){
  const choice=o.choice||'auto',errs=[];
  for(const src of sourcesFor(lat,lon,choice)){
    if(o.surface==='dsm'&&!src.dsm)continue;
    try{let r=null;
      if(src.kind==='hrdem'){
        if(choice!=='stac'){try{r=await fetchWcs(bb,w,h,signal,status,o.surface);}catch(e){if(signal?.aborted)throw e;errs.push('HRDEM WCS: '+e.message);console.warn('[HRDEM] WCS failed',e);}}
        if(!r&&choice!=='wcs'){if(!window.proj4)await loadScript(LIBS.proj4);r=await fetchStac(bb,w,h,signal,status,o.surface);}
        if(!r)throw new Error('HRDEM did not answer');}
      else{if(src.kind==='wcs20native'&&!window.proj4)await loadScript(LIBS.proj4);
        r=await LS().fetchGrid(src,bb,w,h,{signal,status,surface:o.surface||'dtm',res:o.res,libs:{GeoTIFF:window.GeoTIFF,proj4:window.proj4}});}
      if(validShare(r)<(o.minValid??.08)){errs.push(src.name+': no data here');continue;}
      return{...r,src};
    }catch(e){if(signal?.aborted)throw e;errs.push(String(e.message||e));console.warn('[terrain source]',src.id,e);}
  }
  throw new Error(errs.join(' · ')||'No elevation source covers this place');
}

// ---------- grid post-processing ----------
// HRDEM leaves open water (lakes, the sea) as NoData. Those cells are filled with
// the lowest valid elevation in the square, so a shoreline reads as a flat water
// level rather than rising to the mean.
function cleanGrid(r,lenient){const v=r.values,n=v.length,mask=new Uint8Array(n);let valid=0,min=Infinity;
  for(let k=0;k<n;k++){let x=v[k];if((r.nodata!=null&&x===r.nodata)||x<-1000||x>10000||!Number.isFinite(x)){v[k]=NaN;mask[k]=1;continue;}valid++;if(x<min)min=x;}
  if(!valid||(!lenient&&valid<n*.08))throw new Error(valid?'Too little coverage in this square ('+Math.round(valid/n*100)+'% valid) — move it inland or onto LiDAR coverage':'No elevation here — LiDAR covers only areas that have been flown');
  for(let k=0;k<n;k++)if(Number.isNaN(v[k]))v[k]=min;
  return{...r,filledPct:(n-valid)/n*100,waterLevel:min,mask};}
// Canopy height model: DSM − DTM wherever both are valid, 0 elsewhere (water, gaps).
function buildChm(dtm,dsm){let ds=dsm.values;
  if(dsm.width!==dtm.width||dsm.height!==dtm.height){ // the WCS occasionally returns a row more or less
    const o=new Float32Array(dtm.width*dtm.height);for(let j=0;j<dtm.height;j++)for(let i=0;i<dtm.width;i++)
      o[j*dtm.width+i]=ds[Math.min(dsm.height-1,Math.round(j*(dsm.height-1)/Math.max(1,dtm.height-1)))*dsm.width+Math.min(dsm.width-1,Math.round(i*(dsm.width-1)/Math.max(1,dtm.width-1)))];ds=o;}
  const out=new Float32Array(dtm.width*dtm.height);let valid=0,max=0;
  for(let k=0;k<out.length;k++){const a=dtm.values[k],b=ds[k];
    if(dtm.mask[k]||!Number.isFinite(b)||(dsm.nodata!=null&&b===dsm.nodata)||b<-1000||b>10000){out[k]=0;continue;}
    const c=Math.min(65,Math.max(0,b-a));out[k]=c;valid++;if(c>max)max=c;}
  return{values:out,width:dtm.width,height:dtm.height,validPct:valid/out.length*100,max};}


// ---------- mapped water: Nova Scotia Topographic Database hydrography (NSHN) ----------
// The same service and feature-code rules Fraxinus OZONE uses. Lines are watercourses
// (rivers, streams, canals, ditches…); polygons are open water (lakes, ponds, wide
// rivers), with the swamp / marsh / bog classes left out — those are wetlands, which
// this explorer models rather than copies.
const NSHN='https://nsgiwa.novascotia.ca/arcgis/rest/services/WTR/WTR_NSHN_UT83/MapServer';
const NSHN_LAYERS={
  lines:{id:7,where:"FEAT_CODE LIKE 'WARV%' OR FEAT_CODE LIKE 'WARS%' OR FEAT_CODE LIKE 'WACA%' OR FEAT_CODE LIKE 'WACORV%' OR FEAT_CODE LIKE 'WADI%' OR FEAT_CODE LIKE 'WAFU%' OR FEAT_CODE LIKE 'WAFI%' OR FEAT_CODE LIKE 'WASU%'"},
  polys:{id:16,where:"FEAT_CODE NOT LIKE '%SW%' AND FEAT_CODE NOT LIKE '%MARSH%' AND FEAT_CODE NOT LIKE '%BOG%'"}};
async function queryNshn(layer,bb,signal){const out=[],page=1000;
  for(let off=0;off<10000;off+=page){
    const q=new URLSearchParams({where:layer.where,outFields:'OBJECTID,FEAT_CODE',f:'geojson',geometry:[bb.west,bb.south,bb.east,bb.north].map(v=>v.toFixed(6)).join(','),
      geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',resultRecordCount:String(page),resultOffset:String(off),orderByFields:'OBJECTID'});
    const t=withTimeout(25000,signal,'NS hydrography query');
    try{const r=await fetch(`${NSHN}/${layer.id}/query?${q}`,{signal:t.signal});if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
      if(j.error)throw new Error(j.error.message||'service error'); // a 200 carrying {"error":…} is a failure, not "nothing here"
      const f=j.features||[];out.push(...f);if(f.length<page&&!j.exceededTransferLimit&&!j.properties?.exceededTransferLimit)break;
    }catch(e){if(signal?.aborted)throw abortError(signal);if(t.signal.aborted)throw abortError(t.signal);throw e;}finally{t.done();}}
  return out;}
/** Mapped watercourses and waterbodies over a box, as local metres (x east, z south) about (lat, lon). */
async function fetchMappedWater(lat,lon,bb,signal,status){
  status('Reading mapped watercourses and waterbodies (NS Topographic Database)…');
  const m=metresPerDeg(lat),xz=c=>[(c[0]-lon)*m.lon,-(c[1]-lat)*m.lat];
  const [lf,pf]=await Promise.all([queryNshn(NSHN_LAYERS.lines,bb,signal),queryNshn(NSHN_LAYERS.polys,bb,signal)]);
  const lines=[],polys=[];
  for(const f of lf){const g=f.geometry;if(!g)continue;for(const l of g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[])if(l.length>1)lines.push(l.map(xz));}
  for(const f of pf){const g=f.geometry;if(!g)continue;for(const poly of g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[])polys.push(poly.map(r=>r.map(xz)));}
  return{lines,polys,source:'NS Topographic Database (NSHN)'};}

// The cell (m) a square is drawn at: see loadSquare.
function cellFor(size,cell){const auto=size<=700?1:size<=1400?2:size/700,c=Number(cell);if(!(c>0))return auto;return Math.max(size>700?Math.max(c,1):c,size/1000);}
const SIZES=[100,250,500,1000,2000],clampSize=v=>Math.round(Math.min(2000,Math.max(50,Number(v)||500)));
async function loadSquare(opts,status,signal){
  const {lat,lon,size,source}=opts,TE=window.TerrainExplorer,N=TE.N;
  status('Loading decoders…');
  await Promise.all([window.GeoTIFF?null:loadScript(LIBS.geotiff),source!=='wcs'&&!window.proj4?loadScript(LIBS.proj4):null]);
  // Metres per cell of the surface the terrain is drawn from. Auto: 1 m (HRDEM's own) up to 700 m a side, then coarser so a side
  // stays within ~700 cells. A chosen cell is kept if the square stays within 1,000 cells a side. Below 1 m the raster is still
  // read at 1 m and the finer surface interpolated from it (bicubic): smoother, not more detailed, until LiDAR returns refine it.
  const res=cellFor(size,opts.cell),fetchRes=Math.max(1,res);
  const w=Math.round(size/res),metres=(w-1)*res,cell=metres/(N-1); // span between first and last cell centres; terrain mesh cell
  // Analysis halo: the hydrology runs on the square plus a margin, so contributing area,
  // channels and depth to water at the square's edge come from the ground that drains into it.
  const hc=Math.round(Math.min(600,Math.max(150,size*.6))/cell),NH=N+2*hc,haloM=hc*cell;
  const wf=Math.round(size/fetchRes),hp=Math.ceil(haloM/fetchRes)+2,wpx=wf+2*hp,wideM=wpx*fetchRes,bbWide=squareBounds(lat,lon,wideM),bb=squareBounds(lat,lon,size);
  const raster=await fetchAny(lat,lon,bbWide,wpx,wpx,signal,status,{choice:source,res:fetchRes}),src=raster.src,isH=src.id==='hrdem';
  const wide=cleanGrid(raster,true),pxX=wideM/wide.width,pxZ=wideM/wide.height;
  // Sample the wide raster at a position in metres from the centre (x east, z south).
  const fpx=(x,z)=>[Math.min(wide.width-1.001,Math.max(0,(x+wideM/2)/pxX-.5)),Math.min(wide.height-1.001,Math.max(0,(z+wideM/2)/pxZ-.5))];
  const sample=(x,z)=>{const [fx,fy]=fpx(x,z),i=Math.floor(fx),j=Math.floor(fy),u=fx-i,v=fy-j,k=j*wide.width+i,V=wide.values;
    return(V[k]*(1-u)+V[k+1]*u)*(1-v)+(V[k+wide.width]*(1-u)+V[k+wide.width+1]*u)*v;};
  const masked=(x,z)=>{const [fx,fy]=fpx(x,z);return wide.mask[Math.round(fy)*wide.width+Math.round(fx)];};
  // Catmull-Rom (bicubic) for a surface finer than the raster, so it does not show the raster's cells as facets.
  const cubic=(x,z)=>{const [fx,fy]=fpx(x,z),i=Math.floor(fx),j=Math.floor(fy),u=fx-i,v=fy-j,W=wide.width,H=wide.height,V=wide.values;
    const at=(a,b)=>V[Math.min(H-1,Math.max(0,b))*W+Math.min(W-1,Math.max(0,a))],cr=(p0,p1,p2,p3,t)=>p1+.5*t*(p2-p0+t*(2*p0-5*p1+4*p2-p3+t*(3*(p1-p2)+p3-p0)));
    const row=b=>cr(at(i-1,b),at(i,b),at(i+1,b),at(i+2,b),u);return cr(row(j-1),row(j),row(j+1),row(j+2),v);},detailAt=res<1?cubic:sample;
  const gridOf=(n,fn,T)=>{const o=new T(n*n);for(let j=0;j<n;j++)for(let i=0;i<n;i++)o[j*n+i]=fn((i-(n-1)/2)*cell,(j-(n-1)/2)*cell);return o;};
  const heights=gridOf(N,sample,Float32Array),aoiMask=gridOf(N,masked,Uint8Array);
  let nd=0;for(const v of aoiMask)nd+=v;const filledPct=nd/aoiMask.length*100;
  if(filledPct>92)throw new Error(nd===aoiMask.length?'No elevation here — LiDAR covers only areas that have been flown':'Too little coverage in this square ('+Math.round(100-filledPct)+'% valid) — move it inland or onto LiDAR coverage');
  const hgrid={z:gridOf(NH,sample,Float32Array),n:NH,hc,haloM,nodata:wide.filledPct>0?gridOf(NH,masked,Uint8Array):null,mappedLine:null,mappedWater:null};
  // The square at the resolution it was delivered: this is the surface the terrain is drawn from.
  const dv=new Float32Array(w*w),dm=new Uint8Array(w*w);
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){const x=(i+.5)*res-size/2,z=(j+.5)*res-size/2;dv[j*w+i]=detailAt(x,z);dm[j*w+i]=masked(x,z);}
  // DSM for the square itself, on the DTM's own pixels → canopy height for the trees.
  let chm=null,notes='';
  if(opts.dsm&&src.dsm){try{const dsm=isH?await(wide.source==='WCS'?fetchWcs:fetchStac)(bb,w,w,signal,status,'dsm'):await LS().fetchGrid(src,bb,w,w,{signal,status,surface:'dsm',libs:{GeoTIFF:window.GeoTIFF,proj4:window.proj4}});
      chm=buildChm({values:dv,width:w,height:w,mask:dm},dsm);}
    catch(e){if(signal.aborted)throw e;console.warn('[terrain] DSM failed',e);notes+=' · DSM unavailable, canopy is procedural';}}
  else if(opts.dsm)notes+=` · ${src.name} has no surface model: canopy is procedural`;
  // Mapped hydrography over the whole analysis window.
  let mapped=null;
  if(opts.mapped!==false&&isH&&inNS(lat,lon)){try{mapped=await fetchMappedWater(lat,lon,bbWide,signal,status);
      if(!mapped.lines.length&&!mapped.polys.length){mapped=null;notes+=' · no mapped water here (NS Topographic Database covers Nova Scotia)';}
      else{const g=c=>[c[0]/cell+(NH-1)/2,c[1]/cell+(NH-1)/2];
        hgrid.mappedLine=HRDEMHydro.rasterizeLines(mapped.lines.map(l=>l.map(g)),NH);
        hgrid.mappedWater=HRDEMHydro.rasterizePolygons(mapped.polys.map(p=>p.map(r=>r.map(g))),NH);}}
    catch(e){if(signal.aborted)throw e;console.warn('[HRDEM] mapped water failed',e);mapped=null;notes+=' · mapped water unavailable ('+e.message+')';}}
  status('Modelling hydrology…');await new Promise(r=>setTimeout(r,30));
  TE.applyDEM(heights,metres,metres,{
    name:`${isH?'HRDEM':src.name} DTM · ${fmtLat(lat)}, ${fmtLon(lon)}`,
    details:`${size} × ${size} m · ${res} m cells${res<Math.min(1,src.res)?' (interpolated from '+Math.min(1,src.res)+' m)':''} via ${isH?'HRDEM '+wide.source:src.name+' ('+src.country+')'} · elevations {min}–{max} m ${src.datum}`+(src.lidar?'':' · NOT LiDAR: global terrain, about 30 m, smoothed')+(filledPct>=.5?` · ${filledPct.toFixed(0)}% water/no data filled at ${wide.waterLevel.toFixed(1)} m`:'')+(chm?` · canopy to ${chm.max.toFixed(0)} m`:'')
      +(mapped?` · ${mapped.lines.length} mapped watercourse segment${mapped.lines.length===1?'':'s'}, ${mapped.polys.length} waterbod${mapped.polys.length===1?'y':'ies'} (NSTDB)`:'')+` · hydrology halo ${Math.round(haloM)} m`+notes,
    detail:{values:dv,w,h:w},chm,hgrid,mapped,
    badge:(isH?'HRDEM · '+wide.source:src.name.toUpperCase())+(chm?' + DSM':''),location:`${fmtLat(lat)}  ${fmtLon(lon)}`,sub:`${src.name.toUpperCase()} · ${src.country.toUpperCase()}`,origin:[lat,lon]});
  return{source:wide.source,src,filledPct,chm,mapped,haloM};
}

// ---------- projects / areas of interest (the start screen's sidebar) ----------
/* An AOI is a named square and how it is vegetated, remembered in this browser: {id, name, lat, lon, size, source, dsm,
 * mapped, veg, created, opened}. Opening one loads its terrain and applies its vegetation; the list is newest-opened first. */
const AOI_STORE='ozone.aois',AOI_MAX=40;
const VEG_LABEL={communities:'Ecological',ecoforest:'Ecological',forest:'Procedural forest',canopy:'Procedural · DSM canopy',open:'Procedural · open woodland',ground:'Procedural · terrain only',none:'Blank',blank:'Blank'};
// The project mode a stored area opens in (areas saved before modes existed carry only their vegetation).
const modeOf=a=>a.mode||(a.veg==='communities'||a.veg==='ecoforest'?'ecological':a.veg==='none'||a.veg==='blank'?'blank':'procedural');
const vegOf=(mode,veg)=>mode==='ecological'?'ecoforest':mode==='blank'?'blank':(['forest','canopy','open','ground'].includes(veg)?veg:'forest');
function readAois(){try{const a=JSON.parse(localStorage.getItem(AOI_STORE)||'[]');return Array.isArray(a)?a:[];}catch{return[];}}
function writeAois(a){try{localStorage.setItem(AOI_STORE,JSON.stringify(a.slice(0,AOI_MAX)));}catch{}}
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function ago(t){const d=(Date.now()-t)/1000;return d<90?'just now':d<5400?Math.round(d/60)+' min ago':d<129600?Math.round(d/3600)+' h ago':Math.round(d/86400)+' days ago';}
function defaultName(lat,lon){return`Area at ${Math.abs(lat).toFixed(3)}° N, ${Math.abs(lon).toFixed(3)}° W`;}
// The recent projects, newest first: of one kind (aoiFilter: all, real, procedural, planet), or of all, under a heading for each.
let aoiFilter='all';
const aoiKind=a=>a.kind==='planet'?'planet':a.kind==='procedural'?'procedural':'real',AOI_GROUP={real:'Real terrain',procedural:'Generated worlds',planet:'Planet squares'};
function renderAois(){
  const all=readAois().sort((a,b)=>(b.opened||0)-(a.opened||0)),list=aoiFilter==='all'?all:all.filter(a=>aoiKind(a)===aoiFilter),el=$('mpRecent');
  if(!all.length){el.innerHTML='<div class="mp-empty">No projects yet. Start a <b>new project</b>: name it, place the square on LiDAR coverage, choose how it is vegetated, and load it — or generate a world or a planet. It will be listed here next time.</div>';return;}
  if(!list.length){el.innerHTML=`<div class="mp-empty">No ${esc(AOI_GROUP[aoiFilter].toLowerCase())} yet.</div>`;return;}
  const rowOf=a=>`<div class="mp-aoi${a.id===activeId?' active':''}" role="listitem" data-aoi="${esc(a.id)}" title="${esc(a.name)}${isProc(a)?' · a generated world':` · ${a.lat.toFixed(5)}, ${a.lon.toFixed(5)}`}"><b>${esc(a.name)}</b><small>${a.size>=1000?a.size/1000+' km':a.size+' m'} · ${a.kind==='planet'?'Square of a planet':isProc(a)?'Procedural world':esc(VEG_LABEL[a.mode==='blank'?'blank':a.veg]||'')}${a.wacky?' · Wacky':''} · ${ago(a.opened||a.created)}</small>
    <span class="mp-aoi-tools"><button class="mp-open" data-open title="Load this area">OPEN</button><button data-more title="More" aria-haspopup="menu">…</button></span><div class="mp-menu" role="menu" hidden><button type="button" role="menuitem" data-open>Open</button><button type="button" role="menuitem" data-rename>Rename…</button><button type="button" role="menuitem" data-del>Remove from the list</button></div></div>`;
  el.innerHTML=aoiFilter!=='all'?list.map(rowOf).join(''):['real','procedural','planet'].map(k=>{const g=list.filter(a=>aoiKind(a)===k);return g.length?`<div class="mp-group" role="presentation">${AOI_GROUP[k]} <small>${g.length}</small></div>`+g.map(rowOf).join(''):'';}).join('');
  el.querySelectorAll('[data-aoi]').forEach(row=>{const id=row.dataset.aoi;
    row.addEventListener('click',e=>{const a=readAois().find(x=>x.id===id);if(!a)return;
      if(e.target.closest('[data-more]')){const mn=row.querySelector('.mp-menu'),was=mn.hidden;el.querySelectorAll('.mp-menu').forEach(x=>x.hidden=true);mn.hidden=!was;e.stopPropagation();return;}
      if(e.target.closest('[data-del]')){if(confirm(`Remove “${a.name}” from the list? (Nothing else is deleted.)`)){writeAois(readAois().filter(x=>x.id!==id));if(activeId===id)activeId=null;renderAois();}return;}
      if(e.target.closest('[data-rename]')){const n=prompt('Project / area name',a.name);if(n&&n.trim()){a.name=n.trim();writeAois(readAois().map(x=>x.id===id?a:x));if(activeId===id)$('mpName').value=a.name;renderAois();}return;}
      if(isProc(a)){if(busy)return;activeId=a.id;renderAois();genUI(a)?.select(a,!!e.target.closest('[data-open]'));return;}
      selectAoi(a);if(e.target.closest('[data-open]'))doLoad();});
    row.addEventListener('dblclick',()=>{const a=readAois().find(x=>x.id===id);if(a&&isProc(a))genUI(a)?.select(a,true);else doLoad();});});
}
let activeId=null;
// A generated world (procworld.js) is kept in the same list: { kind: 'procedural', proc: its settings }. Its pane opens it.
// So is a square landed on a small planet (planetview.js): { kind: 'planet', planet: its settings, lat, lon, size }.
const isProc=a=>!!a&&(a.kind==='procedural'||a.kind==='planet');
const genUI=a=>a.kind==='planet'?window.OzonePlanetUI:window.OzoneProcUI; // the pane that opens it (planetview.js keeps a landed square as kind 'planet')
function selectAoi(a){window.OzoneProcUI?.show('real');activeId=a.id;Object.assign(pick,{lat:a.lat,lon:a.lon,size:a.size,cell:a.cell||'auto',source:a.source||'auto',dsm:a.dsm!==false,mapped:a.mapped!==false,veg:a.veg||'forest',mode:modeOf(a),wacky:!!a.wacky,name:a.name,layers:Object.assign({osm:true,forest:true,wetlands:true,roads:true,nsbuildings:false},a.layers||{})});
  syncInputs();if(map)map.setView([a.lat,a.lon],Math.max(map.getZoom(),14));drawSquare();writeStore();renderAois();setStatus(`“${a.name}” — load it, or move the square to start again from here.`);}
function newProject(){activeId=null;pick.name='';pick.wacky=false;pick.mode=pick.mode||'procedural';syncInputs();renderAois();$('mpName').focus();
  setStatus('New project: name it, choose its MODE (Procedural, Ecological or Blank), place the square on LiDAR coverage (the hillshade shows where), then load.');}
function syncInputs(){syncSize();$('mpSource').value=pick.source;$('mpDsm').checked=pick.dsm;$('mpMapped').checked=pick.mapped;pick.mode=pick.mode||modeOf(pick);$('mpVeg').value=vegOf('procedural',pick.veg);syncMode();$('mpName').value=pick.name||'';if($('mpWacky'))$('mpWacky').checked=!!pick.wacky;syncLayerInputs();}
const LAYER_INPUTS={osm:'mpOsm',forest:'mpForestInv',wetlands:'mpWetlands',roads:'mpRoads',nsbuildings:'mpNsBuildings'};
function syncLayerInputs(){pick.layers=Object.assign({osm:true,forest:true,wetlands:true,roads:true,nsbuildings:false},pick.layers||{});for(const [k,id] of Object.entries(LAYER_INPUTS))if($(id))$(id).checked=!!pick.layers[k];}
function rememberAoi(){const list=readAois(),now=Date.now(),name=(pick.name||'').trim()||defaultName(pick.lat,pick.lon);
  let a=activeId&&list.find(x=>x.id===activeId);
  // Moving a recent area's square makes it a new area (its old position stays in the list).
  if(a&&(Math.abs(a.lat-pick.lat)>1e-6||Math.abs(a.lon-pick.lon)>1e-6||a.size!==pick.size))a=null;
  if(!a){a={id:'aoi'+now.toString(36)+Math.random().toString(36).slice(2,6),created:now};list.unshift(a);}
  Object.assign(a,{name,lat:pick.lat,lon:pick.lon,size:pick.size,cell:pick.cell||'auto',source:pick.source,dsm:pick.dsm,mapped:pick.mapped,mode:pick.mode||'procedural',veg:vegOf(pick.mode||'procedural',pick.veg),wacky:!!pick.wacky,layers:{...pick.layers},opened:now});
  activeId=a.id;pick.name=name;writeAois(list);renderAois();return a;}

// ---------- the picker UI ----------
let map=null,square=null,centreMarker=null,pick=null,busy=null,startMode=false;
function readStore(){try{return JSON.parse(localStorage.getItem(STORE)||'null');}catch{return null;}}
function writeStore(){try{localStorage.setItem(STORE,JSON.stringify({lat:pick.lat,lon:pick.lon,size:pick.size,cell:pick.cell||'auto',refine:pick.refine!==false,source:pick.source,dsm:pick.dsm,mapped:pick.mapped,veg:pick.veg,mode:pick.mode,layers:pick.layers,zoom:map?.getZoom()}));}catch{}}
function syncSize(){const custom=!SIZES.includes(pick.size);$('mpSize').value=custom?'custom':String(pick.size);$('mpSizeCustomRow').hidden=!custom;if(custom)$('mpSizeCustom').value=String(pick.size);
  $('mpCell').value=pick.cell||'auto';if($('mpRefine')){$('mpRefine').checked=pick.refine!==false;$('mpRefineRow').hidden=!(cellFor(pick.size,pick.cell)<1);}const res=cellFor(pick.size,pick.cell),cells=Math.round(pick.size/res),want=Number(pick.cell);
  for(const o of $('mpCell').options){const c=Number(o.value);o.disabled=c>0&&(pick.size/c>1000||(c<1&&pick.size>700));}
  $('mpCellNote').textContent=`${res} m cells · ${cells.toLocaleString()} × ${cells.toLocaleString()} mesh`+(res<1?' · interpolated from the 1 m source; in Canada, refine with LiDAR returns after loading':'')+(want>0&&Math.abs(want-res)>1e-9?` · ${want} m is too fine for this size`:'');}
function setStatus(msg,kind){const el=$('mpStatus');el.textContent=msg||'';el.dataset.kind=kind||'';}
// The source a square here would be read from, in words.
function sourceText(src){return !src?'':src.lidar?`${src.name} · ${src.country} · ${src.res} m LiDAR`:'global terrain · about 30 m · not LiDAR';}
function drawSquare(){
  if(!pick.placed){$('mpCoords').textContent='—';$('mpLoad').disabled=true;if(!busy)setStatus('Tap the map where the square should go: the coloured areas have LiDAR; anywhere else uses global terrain (about 30 m).');return;}
  const bb=squareBounds(pick.lat,pick.lon,pick.size),ll=[[bb.south,bb.west],[bb.south,bb.east],[bb.north,bb.east],[bb.north,bb.west]];
  if(!square){square=L.polygon(ll,{color:'#c9ee9d',weight:2,fillColor:'#c9ee9d',fillOpacity:.18,className:'mp-square'}).addTo(map);wireDrag();}
  else square.setLatLngs(ll);
  if(!centreMarker)centreMarker=L.circleMarker([pick.lat,pick.lon],{radius:3,color:'#14271e',weight:1,fillColor:'#c9ee9d',fillOpacity:1,interactive:false}).addTo(map);
  else centreMarker.setLatLng([pick.lat,pick.lon]);
  const src=LS()?.bestAt(pick.lat,pick.lon);
  $('mpCoords').textContent=`${fmtLat(pick.lat)}  ${fmtLon(pick.lon)}`+(src?'  ·  '+sourceText(src):'');
  $('mpLoad').disabled=!!busy;
  if(!busy)setStatus(src&&!src.lidar?'No LiDAR service covers this place: it will load from global terrain (about 30 m, smoothed, not LiDAR).':'Drag the square or tap the map to move it, then load.',src&&!src.lidar?'warn':'');
}
function moveTo(lat,lon){pick.lat=lat;pick.lon=((lon+540)%360)-180;pick.placed=true;drawSquare();writeStore();}
function wireDrag(){
  let dragging=false,off=null;
  square.on('mousedown',e=>{dragging=true;map.dragging.disable();off=[pick.lat-e.latlng.lat,pick.lon-e.latlng.lng];L.DomEvent.stop(e);});
  map.on('mousemove',e=>{if(dragging){pick.lat=e.latlng.lat+off[0];pick.lon=e.latlng.lng+off[1];drawSquare();}});
  const end=()=>{if(dragging){dragging=false;map.dragging.enable();writeStore();}};
  map.on('mouseup',end);document.addEventListener('mouseup',end);
}
/* opts.start: the START SCREEN — what OZONE opens on (projects sidebar, a new project, or the demonstration terrain). */
async function openPicker(opts={}){
  startMode=!!opts.start;const mp=$('mapPicker');mp.hidden=false;mp.classList.toggle('start',startMode);
  // FOCUS (1.98, Studio's simple start ▸ Real terrain): the map alone, large, with what a load needs under it; the
  // projects, templates and the other kinds of ground are hidden, and Close goes back to the simple start.
  mp.classList.toggle('focus',!!opts.focus);
  $('mpEyebrow').textContent=startMode?'OZONE / START':'TERRAIN SOURCE / LIDAR';$('mpTitle').textContent=startMode?'Open a project, or start a new one':'Choose an area: LiDAR where it has been flown, global terrain elsewhere';
  $('mpCancel').textContent=opts.focus?'← Back':startMode?'Demonstration terrain':'Close';
  if(opts.size)pick&&(pick.size=clampSize(opts.size));
  if(!pick){const st=readStore()||{};pick={placed:st.lat!=null,lat:st.lat??45.607,lon:st.lon??-63.548,size:st.size??500,cell:st.cell??'auto',refine:st.refine??true,source:st.source??'auto',dsm:st.dsm??true,mapped:st.mapped??true,veg:st.veg??'forest',mode:st.mode??'procedural',name:'',layers:Object.assign({osm:true,forest:true,wetlands:true,roads:true,nsbuildings:false},st.layers||{})};}
  if(opts.size)pick.size=clampSize(opts.size);
  syncInputs();renderAois();
  if(map){setTimeout(()=>map.invalidateSize(),50);if(opts.world)map.setView([30,-20],2);drawSquare();return;}
  setStatus('Loading map…');
  loadCss(LIBS.leafletCss);
  try{await loadScript(LIBS.leafletJs);}catch(e){setStatus(e.message+' — the demonstration terrain still works offline.','error');return;}
  const st=readStore()||{};
  map=L.map('mpMap',{minZoom:2,worldCopyJump:true,zoomControl:true,attributionControl:true});
  if(pick.placed&&!opts.world)map.setView([pick.lat,pick.lon],st.zoom??14);else map.setView([30,-20],2);
  const imagery=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:18,attribution:'Imagery © Esri, Maxar, Earthstar Geographics'});
  const osm=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
  const topo=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'© Esri'});
  const hillshade=L.tileLayer.wms(WCS,{layers:'dtm-hillshade',format:'image/png',transparent:true,version:'1.3.0',opacity:.55,minZoom:9,attribution:'HRDEM © Natural Resources Canada'});
  imagery.addTo(map);hillshade.addTo(map);
  // The LiDAR index: where each national service covers (lidarsources.js), coloured by how fine it is, and a legend that
  // flies to each. The fill fades as the map zooms in, so the ground stays visible where the square is placed.
  let cover=null;const Ld=LS();
  if(Ld){cover=L.geoJSON(Ld.coverage(),{style:f=>({color:Ld.colourFor(f.properties.res),weight:1.5,fillColor:Ld.colourFor(f.properties.res),fillOpacity:.32}),
      onEachFeature:(f,l)=>l.bindTooltip(`<b>${f.properties.country}</b> · ${f.properties.name}<br>${f.properties.res} m · ${f.properties.about}`,{sticky:true})}).addTo(map);
    const fade=()=>cover.setStyle({fillOpacity:map.getZoom()>=10?.03:map.getZoom()>=7?.14:.32,opacity:map.getZoom()>=10?.5:1});map.on('zoomend',fade);fade();
    const legend=L.control({position:'bottomleft'});
    legend.onAdd=()=>{const d=L.DomUtil.create('details','mp-legend');L.DomEvent.disableClickPropagation(d);d.open=innerWidth>760;
      d.innerHTML='<summary>LiDAR coverage</summary><div>'+Ld.SOURCES.filter(x=>x.lidar).map(x=>`<button type="button" data-src="${x.id}" title="${x.name}: ${x.about}"><i style="background:${Ld.colourFor(x.res)}"></i>${x.country} <em>${x.res} m</em></button>`).join('')+'<span><i style="background:#9eaead55"></i>Elsewhere: global ~30 m</span></div>';
      d.addEventListener('click',e=>{const b=e.target.closest('button[data-src]');if(!b)return;cover.eachLayer(l=>{if(l.feature.properties.id===b.dataset.src)map.fitBounds(l.getBounds(),{maxZoom:7});});});return d;};
    legend.addTo(map);}
  L.control.layers({'Imagery':imagery,'Topographic':topo,'OpenStreetMap':osm},Object.assign({'HRDEM hillshade (Canada)':hillshade},cover?{'LiDAR coverage':cover}:{}),{position:'topright'}).addTo(map);
  L.control.scale({imperial:false}).addTo(map);
  map.on('click',e=>moveTo(e.latlng.lat,e.latlng.lng));
  map.on('zoomend',writeStore);
  drawSquare();
}
function closePicker(){if(busy)return;$('mapPicker').hidden=true;}
async function doLoad(){
  if(busy)return;
  busy=new AbortController();$('mpLoad').disabled=true;$('mpCancel').textContent='Cancel load';$('mapPicker').classList.add('busy');
  try{
    const got=await loadSquare({...pick},m=>setStatus(m,'busy'),busy.signal);
    const a=rememberAoi();window.Project?.adopt(a); // the project record of this terrain takes the area's name (projectstore.js)
    busy=null;$('mapPicker').hidden=true;setStatus('');
    window.TerrainExplorer.setProject?.(a.name);window.TerrainExplorer.setProjectMode?.(a.mode,a.veg);
    // The wacky modifier: the project's odd objects, the same ones in the same places each time (seeded by its id).
    const odd=window.TerrainExplorer.wacky?.setProject(!!a.wacky,a.id)||0;
    window.TerrainExplorer.showToast(`${a.name} · ${got.src?.id==='hrdem'?'HRDEM':got.src?.name||'Terrain'} loaded · ${pick.size} m square · ${VEG_LABEL[a.veg]||''}${odd?' · '+odd+' wacky objects':''}`);
    // GIS layers are read after the terrain is up, so the scene is usable while they arrive.
    // The Nova Scotia layers are read only for a square in Nova Scotia; OpenStreetMap's buildings anywhere.
    const layers={...pick.layers};if(!(got.src?.id==='hrdem'&&inNS(pick.lat,pick.lon)))layers.forest=layers.wetlands=layers.roads=layers.nsbuildings=false;
    if(Object.values(layers).some(Boolean)&&window.TerrainExplorer.loadLayers)window.TerrainExplorer.loadLayers(layers);
    // A sub-metre cell: refine the surface from the LiDAR ground returns where the point-cloud index covers the square
    // (lidarground.js). The vegetation keeps the source it was given; the returns are read only for the ground.
    if(pick.refine&&cellFor(pick.size,pick.cell)<1&&window.LidarGroundUI&&typeof loadPointCloud==='function')(async()=>{
      const sel=$('canopySelect'),was=sel&&sel.value;try{await loadPointCloud();}catch(e){console.warn('[ground] point cloud',e);}
      if(typeof S!=='undefined'&&S.cloud){await LidarGroundUI.refine(cellFor(pick.size,pick.cell));if(sel&&was&&was!=='cloud'){sel.value=was;sel.dispatchEvent(new Event('change'));}}
      else window.TerrainExplorer.showToast('No LiDAR returns are indexed for this square: the terrain stays interpolated from HRDEM 1 m');})();
  }catch(e){
    const cancelled=busy?.signal.aborted&&!(busy.signal.reason instanceof Error);
    console.error(e);setStatus(cancelled?'Load cancelled.':'Could not load: '+e.message,cancelled?'':'error');
  }finally{busy=null;$('mpCancel').textContent=$('mapPicker').classList.contains('focus')?'← Back':'Close';$('mapPicker').classList.remove('busy');drawSquare()}
}
function goTo(text){
  const m=String(text).trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if(!m){setStatus('Enter coordinates as "latitude, longitude", e.g. 45.607, -63.548','warn');return;}
  let a=Number(m[1]),b=Number(m[2]);if(Math.abs(a)>90){[a,b]=[b,a];}
  if(Math.abs(a)>85||Math.abs(b)>180){setStatus('That is not a place on the map.','warn');return;}
  map.setView([a,b],Math.max(map.getZoom(),14));moveTo(a,b);
}

$('mapLoadButton').addEventListener('click',()=>openPicker());
$('mpCancel').addEventListener('click',()=>{if(busy)busy.abort();else if($('mapPicker').classList.contains('focus')){closePicker();window.OzoneShell?.studioStart?.();}else{if(startMode)window.TerrainExplorer?.showToast('Demonstration terrain: synthetic, Cobequid Hills-inspired — illustrative, NOT surveyed. Load HRDEM from the Terrain tab.');closePicker();}});
$('mpNew').addEventListener('click',newProject);
$('mpDemo').addEventListener('click',()=>{if(busy)return;const TE=window.TerrainExplorer;if(TE&&TE.getState().source!=='demo')TE.reset();closePicker();TE?.showToast('Demonstration terrain: synthetic, Cobequid Hills-inspired — illustrative, NOT surveyed');});
$('mpName').addEventListener('input',e=>{pick.name=e.target.value;});
$('mpWacky')?.addEventListener('change',e=>{pick.wacky=e.target.checked;});
// The wacky objects switched on or off in the Models tab are kept with the open area.
window.addEventListener('ozone-wacky',e=>{if(!activeId)return;const list=readAois(),a=list.find(x=>x.id===activeId);if(!a||!!a.wacky===!!e.detail)return;a.wacky=!!e.detail;writeAois(list);renderAois();});
// The project mode cards: the forest choice applies to Procedural only.
function syncMode(){for(const b of document.querySelectorAll('[data-pm]')){const on=b.dataset.pm===pick.mode;b.classList.toggle('active',on);b.setAttribute('aria-checked',on?'true':'false');}$('mpVegRow').style.display=pick.mode==='procedural'?'':'none';}
document.querySelectorAll('[data-pm]').forEach(b=>b.addEventListener('click',()=>{pick.mode=b.dataset.pm;if(pick.mode==='ecological')pick.veg='ecoforest';else if(pick.mode==='blank')pick.veg='blank';else pick.veg=$('mpVeg').value;syncMode();writeStore();}));
// A mode changed in the Vegetation tab is kept with the open area.
window.addEventListener('ozone-mode',e=>{if(!activeId)return;const list=readAois(),a=list.find(x=>x.id===activeId);if(!a||a.mode===e.detail)return;a.mode=e.detail;a.veg=vegOf(e.detail,a.veg);writeAois(list);renderAois();});
$('mpVeg').addEventListener('change',e=>{pick.veg=e.target.value;writeStore();if(e.target.value==='canopy'&&!pick.dsm){pick.dsm=true;$('mpDsm').checked=true;}});
$('mpClose').addEventListener('click',()=>{if(busy)busy.abort();closePicker();});
$('mpLoad').addEventListener('click',doLoad);
$('mpSize').addEventListener('change',e=>{if(e.target.value==='custom'){$('mpSizeCustomRow').hidden=false;pick.size=clampSize($('mpSizeCustom').value);}else pick.size=Number(e.target.value);syncSize();drawSquare();writeStore();});
$('mpSizeCustom').addEventListener('change',e=>{pick.size=clampSize(e.target.value);e.target.value=String(pick.size);syncSize();drawSquare();writeStore();});
$('mpCell').addEventListener('change',e=>{pick.cell=e.target.value;syncSize();writeStore();});
$('mpRefine')?.addEventListener('change',e=>{pick.refine=e.target.checked;writeStore();});
$('mpSource').addEventListener('change',e=>{pick.source=e.target.value;writeStore();});
$('mpDsm').addEventListener('change',e=>{pick.dsm=e.target.checked;writeStore();});
$('mpMapped').addEventListener('change',e=>{pick.mapped=e.target.checked;writeStore();});
for(const [k,id] of Object.entries(LAYER_INPUTS))$(id)?.addEventListener('change',e=>{pick.layers={...pick.layers,[k]:e.target.checked};writeStore();});
$('mpCentre').addEventListener('click',()=>{const c=map.getCenter();moveTo(c.lat,c.lng);});
$('mpFit').addEventListener('click',()=>map.fitBounds(square.getBounds().pad(1.5)));
$('mpGo').addEventListener('submit',e=>{e.preventDefault();goTo($('mpQuery').value);});
$('mpLocate').addEventListener('click',()=>{if(!navigator.geolocation){setStatus('Location is not available in this browser.','warn');return;}
  setStatus('Finding your location…','busy');navigator.geolocation.getCurrentPosition(p=>{const {latitude:a,longitude:b}=p.coords;map.setView([a,b],15);moveTo(a,b);},()=>setStatus('Could not get your location.','warn'),{enableHighAccuracy:true,timeout:10000});});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('mapPicker').hidden){e.stopPropagation();closePicker();}},true);

// For the project store: open a remembered area again, or a place a project record names.
async function openAoi(id){await openPicker();const a=readAois().find(x=>x.id===id);if(!a){setStatus('That area is no longer in the list.','warn');return;}if(isProc(a)){activeId=a.id;renderAois();return genUI(a)?.select(a,true);}selectAoi(a);return doLoad();}
async function openAt(lat,lon,size,name){await openPicker();activeId=null;Object.assign(pick,{lat,lon,size:Number(size)>=50&&Number(size)<=2000?Math.round(Number(size)):pick.size,name:name||''});syncInputs();if(map)map.setView([lat,lon],Math.max(map.getZoom(),14));drawSquare();return doLoad();}
// Coarse ground round the square (surround.js): nx × nz heights for a geographic box, row 0 north, from the same sources as
// the square, in the same order. NoData comes back as NaN (the caller decides what a gap is); { empty: true } where there is
// no LiDAR coverage anywhere in the box.
async function fetchTile(bb,nx,signal,nz){const n=nx,m=nz||nx;
  if(!window.GeoTIFF)await loadScript(LIBS.geotiff);let r;const quiet=()=>{},cl=(bb.north+bb.south)/2,cn=(bb.east+bb.west)/2;
  try{r=await fetchAny(cl,cn,bb,n,m,signal,quiet,{minValid:.01});}catch(e){if(signal?.aborted)throw e;return{empty:true};}
  const v=r.values,w=r.width,h=r.height,out=new Float32Array(n*m);let valid=0;
  // The service often answers with a row and a column more than asked: the same cells, the box grown by half a cell each side, so
  // its pixel centres fall half a cell off the lattice. The heights are read back at the lattice by bilinear interpolation.
  const ok=x=>!((r.nodata!=null&&x===r.nodata)||x<-1000||x>10000||!Number.isFinite(x)),ox=(w-n)/2,oy=(h-m)/2;
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){const fx=Math.min(w-1,Math.max(0,i+ox)),fy=Math.min(h-1,Math.max(0,j+oy)),i0=Math.floor(fx),j0=Math.floor(fy),i1=Math.min(w-1,i0+1),j1=Math.min(h-1,j0+1),u=fx-i0,t=fy-j0;
    let sum=0,wt=0;for(const [ii,jj,k] of [[i0,j0,(1-u)*(1-t)],[i1,j0,u*(1-t)],[i0,j1,(1-u)*t],[i1,j1,u*t]]){const x=v[jj*w+ii];if(k>0&&ok(x)){sum+=x*k;wt+=k;}}
    if(wt<=0){out[j*n+i]=NaN;continue;}out[j*n+i]=sum/wt;valid++;}
  if(!valid)return{empty:true};
  return{h:out,gapPct:(n*m-valid)/(n*m)*100,source:r.source};}
// A game's terrain (launch.js): squares are drawn at random until one is on LiDAR coverage and mostly land, then loaded with a
// procedural forest, mapped water and the GIS layers the land model reads. Nothing is added to the project list's areas.
async function playRandom(o,status,signal){
  const size=o.size||1000,layers={osm:true,forest:true,wetlands:true,roads:true,nsbuildings:false};let last=null;
  status('Loading decoders…');await Promise.all([window.GeoTIFF?null:loadScript(LIBS.geotiff)]);
  for(let n=1;n<=10;n++){
    if(signal.aborted)throw new Error('Stopped');const at=o.pick();status(`Looking for a square · ${at.region} (${n})…`);
    try{const g=cleanGrid(await fetchWcs(squareBounds(at.lat,at.lon,size),32,32,signal,()=>{}),true);let lo=Infinity,hi=-Infinity;for(let k=0;k<g.values.length;k++)if(!g.mask[k]){lo=Math.min(lo,g.values[k]);hi=Math.max(hi,g.values[k]);}
      if(!o.worth(1-g.filledPct/100,hi-lo))continue;}catch(e){if(signal.aborted)throw e;last=e;continue;}
    try{await loadSquare({lat:at.lat,lon:at.lon,size,source:'auto',dsm:false,mapped:true},status,signal);}catch(e){if(signal.aborted)throw e;last=e;continue;}
    const TE=window.TerrainExplorer;activeId=null;window.Project?.adopt({name:`${o.name||'Game'} · ${at.region}`});TE.setProject?.(`${o.name||'Game'} · ${at.region}`);TE.setProjectMode?.('procedural','forest');
    if(TE.loadLayers){status('Reading roads, wetlands and forest stands…');try{await TE.loadLayers(layers);}catch(e){console.warn('[game] layers',e);}}
    $('mapPicker').hidden=true;return at;
  }
  throw new Error(last?last.message:'no suitable square was found in ten tries');
}
document.addEventListener('click',e=>{if(!e.target.closest('.mp-aoi'))document.querySelectorAll('#mpRecent .mp-menu').forEach(x=>x.hidden=true);});
window.HRDEMMapLoader={areas:{read:readAois,write:writeAois,render:renderAois,filter:f=>{if(f)aoiFilter=f;renderAois();return aoiFilter;},kind:aoiKind,active:id=>{if(id!==undefined)activeId=id;return activeId;}},close:closePicker,isBusy:()=>!!busy,playRandom,tile:fetchTile,metresPerDeg,openAoi,openAt,open:openPicker,aois:readAois,load:(lat,lon,size=500,source='auto',dsm=true,mapped=true)=>loadSquare({lat,lon,size,source,dsm,mapped},m=>console.log('[HRDEM]',m),new AbortController().signal),squareBounds};
})();
