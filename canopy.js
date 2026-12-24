/* HRDEM World Explorer — canopy height model (CHM) helper, dependency-free.
 *
 * CHM = DSM − DTM (metres above bare earth), on the grid the loader fetched (1 m cells for a
 * 500 m square). The explorer reads it directly: trees where it is ≥ 7 m, tall shrubs 2–7 m,
 * low vegetation 0.5–2 m, each at the height the CHM gives there (see buildForest in app.js). The tall trees stand on the
 * treetops found in it (tops, below), and the canopy between them is filled as before.
 * Cover and heights are measured; species are an inference. Buildings are tall in a CHM too
 * and are not separated from trees.
 */
(function(root){
'use strict';
/** Bilinear CHM value at a fractional cell position. */
function sample(chm,w,h,fx,fy){fx=Math.min(w-1.0001,Math.max(0,fx));fy=Math.min(h-1.0001,Math.max(0,fy));const i=Math.floor(fx),j=Math.floor(fy),u=fx-i,v=fy-j,k=j*w+i;
  return(chm[k]*(1-u)+chm[k+1]*u)*(1-v)+(chm[k+w]*(1-u)+chm[k+w+1]*u)*v;}
/** The treetops of a canopy height model: [{ i, j (its cell, fractional), h (m, the canopy's own height there) }], tallest first.
 * The canopy is smoothed a little (3 × 3, the middle counting most), then a cell is a top where nothing in a circle round it is
 * higher; the circle's diameter grows with the height there, 3 m + a tenth of it, 3.7 to 6 m, since tall trees have wide crowns.
 * That is the usual local-maximum method with a variable window (Popescu and Wynne 2004; the widths here are the app's own choice,
 * not fitted to a stand). cx, cz: a cell's size (m). Cells over 1.6 m are too coarse to tell one crown from the next: none. */
function tops(chm,w,h,cx,cz,opt){
  const min=opt&&opt.min||7,out=[];if(!(cx>0&&cz>0)||Math.max(cx,cz)>1.6||w<5||h<5)return out;
  const s=new Float32Array(w*h);
  for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){const k=j*w+i;
    s[k]=(4*chm[k]+2*(chm[k-1]+chm[k+1]+chm[k-w]+chm[k+w])+chm[k-w-1]+chm[k-w+1]+chm[k+w-1]+chm[k+w+1])/16;}
  for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){
    const k=j*w+i,a=s[k];if(!(a>=min))continue;
    const r=Math.min(6,3+.1*a)/2,ri=Math.floor(r/cx),rj=Math.floor(r/cz);let top=true;
    for(let v=-rj;v<=rj&&top;v++){const y=j+v;if(y<1||y>h-2)continue;
      for(let u=-ri;u<=ri;u++){const x=i+u;if(!u&&!v||x<1||x>w-2||u*u*cx*cx+v*v*cz*cz>r*r)continue;const b=s[y*w+x];
        if(b>a||b===a&&(v<0||v===0&&u<0)){top=false;break;}}} // of a level top, its first cell
    if(!top)continue;
    // Between the cells: the peak of the curve through each three.
    const fit=(p,q)=>{const d=p-2*a+q;return d<0?Math.max(-.5,Math.min(.5,.5*(p-q)/d)):0;};
    out.push({i:i+fit(s[k-1],s[k+1]),j:j+fit(s[k-w],s[k+w]),h:Math.max(chm[k],chm[k-1],chm[k+1],chm[k-w],chm[k+w])});
  }
  return out.sort((a,b)=>b.h-a.h);
}
const api={sample,tops};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HRDEMCanopy=api;
})(typeof self!=='undefined'?self:this);
