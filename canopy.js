/* HRDEM World Explorer — canopy height model (CHM) helper, dependency-free.
 *
 * CHM = DSM − DTM (metres above bare earth), on the grid the loader fetched (1 m cells for a
 * 500 m square). The explorer reads it directly: trees where it is ≥ 7 m, tall shrubs 2–7 m,
 * low vegetation 0.5–2 m, each at the height the CHM gives there (see buildForest in app.js).
 * Cover and heights are measured; species are an inference. Buildings are tall in a CHM too
 * and are not separated from trees.
 */
(function(root){
'use strict';
/** Bilinear CHM value at a fractional cell position. */
function sample(chm,w,h,fx,fy){fx=Math.min(w-1.0001,Math.max(0,fx));fy=Math.min(h-1.0001,Math.max(0,fy));const i=Math.floor(fx),j=Math.floor(fy),u=fx-i,v=fy-j,k=j*w+i;
  return(chm[k]*(1-u)+chm[k+1]*u)*(1-v)+(chm[k+w]*(1-u)+chm[k+w+1]*u)*v;}
const api={sample};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HRDEMCanopy=api;
})(typeof self!=='undefined'?self:this);
