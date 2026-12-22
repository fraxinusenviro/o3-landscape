/* OZONE — the .glb reader (classic script, before app.js; also on a page without the explorer, such as games/pigeoncity/).
 * parseGLB(bytes, name, { split, noTextures }) → { parts, image } with split: the geometry itself; without it a model ready to place, which
 * needs the explorer (its gl, modelProgram and IMPORTED). */
// A minimal glTF 2.0 binary reader: triangle meshes, node transforms, base colour factor and texture. No Draco, meshopt or KTX2.
const MESHOPT_LIB='https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_decoder.module.js';
async function parseGLB(buf,name,opts){const dv=new DataView(buf);if(dv.getUint32(0,true)!==0x46546C67)throw new Error('not a .glb file (glTF binary)');
  let off=12,json=null,bin=null;while(off<buf.byteLength){const len=dv.getUint32(off,true),type=dv.getUint32(off+4,true);if(type===0x4E4F534A)json=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,off+8,len)));else if(type===0x004E4942)bin=buf.slice(off+8,off+8+len);off+=8+len;}
  if(!json||!bin)throw new Error('the file has no embedded geometry (external .bin files are not supported — export as a single .glb)');
  const need=json.extensionsRequired||[],bad=need.filter(e=>/draco|basisu/i.test(e));if(bad.length)throw new Error('uses '+bad.join(', ')+' compression, which this reader does not decode — re-export without it (meshopt compression is read)');
  // EXT_meshopt_compression (gltfpack -c / -cc): each compressed buffer view is decoded once, by meshoptimizer's own decoder
  // (MIT; loaded on demand from jsDelivr, like the other optional readers). Quantised attributes (KHR_mesh_quantization)
  // and the texture transform that goes with quantised UVs are read below.
  let views=null;if((json.bufferViews||[]).some(b=>b.extensions&&b.extensions.EXT_meshopt_compression)){let D;try{D=(await import(MESHOPT_LIB)).MeshoptDecoder;await D.ready;}catch(e){throw new Error('this file is meshopt-compressed and the decoder could not be loaded (it needs a connection)');}
    views=json.bufferViews.map(bv=>{const e=bv.extensions&&bv.extensions.EXT_meshopt_compression;if(!e)return null;const out=new Uint8Array(e.count*e.byteStride);D.decodeGltfBuffer(out,e.count,e.byteStride,new Uint8Array(bin,e.byteOffset||0,e.byteLength),e.mode,e.filter||'NONE');out.stride=e.byteStride;return out;});}
  const T={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array},NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
  const read=i=>{const a=json.accessors[i],bv=json.bufferViews[a.bufferView],C=T[a.componentType],nc=NC[a.type],dec=views&&views[a.bufferView],stride=(dec?dec.stride:bv.byteStride)||C.BYTES_PER_ELEMENT*nc,base=(dec?0:bv.byteOffset||0)+(a.byteOffset||0),out=new Float32Array(a.count*nc),d=dec?new DataView(dec.buffer):new DataView(bin);
    const get={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType],div=a.normalized?{5120:127,5121:255,5122:32767,5123:65535}[a.componentType]||1:1;
    for(let k=0;k<a.count;k++)for(let c=0;c<nc;c++)out[k*nc+c]=d[get](base+k*stride+c*C.BYTES_PER_ELEMENT,true)/div;return out;};
  const textures=await Promise.all((json.textures||[]).map(async t=>{if(opts&&opts.noTextures)return null;try{const im=json.images[t.source],bv=json.bufferViews[im.bufferView],bmp=await createImageBitmap(new Blob([new Uint8Array(bin,bv.byteOffset||0,bv.byteLength)],{type:im.mimeType}));
      const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bmp);gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);return tex;}catch(e){return null;}}));
  const mat4=(n)=>{if(n.matrix)return Float32Array.from(n.matrix);const t=n.translation||[0,0,0],q=n.rotation||[0,0,0,1],sc=n.scale||[1,1,1],[x,y,z,w]=q;
    return new Float32Array([(1-2*(y*y+z*z))*sc[0],2*(x*y+z*w)*sc[0],2*(x*z-y*w)*sc[0],0,2*(x*y-z*w)*sc[1],(1-2*(x*x+z*z))*sc[1],2*(y*z+x*w)*sc[1],0,2*(x*z+y*w)*sc[2],2*(y*z-x*w)*sc[2],(1-2*(x*x+y*y))*sc[2],0,t[0],t[1],t[2],1]);};
  const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;};
  const raw=[];let lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],rootNo=-1;
  const walk=(ni,parent)=>{const n=json.nodes[ni],M=mul(parent,mat4(n));
    if(n.mesh!=null)for(const pr of json.meshes[n.mesh].primitives){if(pr.mode!=null&&pr.mode!==4)continue;const tt=json.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorTexture?.extensions?.KHR_texture_transform||{},uvS=tt.scale||[1,1],uvO=tt.offset||[0,0];const P=read(pr.attributes.POSITION),cnt=P.length/3,Nn=pr.attributes.NORMAL!=null?read(pr.attributes.NORMAL):null,UV=pr.attributes.TEXCOORD_0!=null?read(pr.attributes.TEXCOORD_0):null,CO=pr.attributes.COLOR_0!=null?read(pr.attributes.COLOR_0):null,coN=CO?NC[json.accessors[pr.attributes.COLOR_0].type]:0;
        const idx=pr.indices!=null?Uint32Array.from(read(pr.indices)):Uint32Array.from({length:cnt},(_,k)=>k),v=new Float32Array(cnt*8);
        for(let k=0;k<cnt;k++){const x=P[k*3],y=P[k*3+1],z=P[k*3+2],wx=M[0]*x+M[4]*y+M[8]*z+M[12],wy=M[1]*x+M[5]*y+M[9]*z+M[13],wz=M[2]*x+M[6]*y+M[10]*z+M[14];v[k*8]=wx;v[k*8+1]=wy;v[k*8+2]=wz;
          lo=[Math.min(lo[0],wx),Math.min(lo[1],wy),Math.min(lo[2],wz)];hi=[Math.max(hi[0],wx),Math.max(hi[1],wy),Math.max(hi[2],wz)];
          if(Nn){const a=Nn[k*3],b=Nn[k*3+1],c=Nn[k*3+2];v[k*8+3]=M[0]*a+M[4]*b+M[8]*c;v[k*8+4]=M[1]*a+M[5]*b+M[9]*c;v[k*8+5]=M[2]*a+M[6]*b+M[10]*c;}if(UV){v[k*8+6]=UV[k*2]*uvS[0]+uvO[0];v[k*8+7]=UV[k*2+1]*uvS[1]+uvO[1];}}
        if(!Nn)for(let t=0;t<idx.length;t+=3){const a=idx[t]*8,b=idx[t+1]*8,c=idx[t+2]*8,ux=v[b]-v[a],uy=v[b+1]-v[a+1],uz=v[b+2]-v[a+2],wx=v[c]-v[a],wy=v[c+1]-v[a+1],wz=v[c+2]-v[a+2],nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;for(const q of[a,b,c]){v[q+3]+=nx;v[q+4]+=ny;v[q+5]+=nz;}}
        const m=json.materials?.[pr.material]||{},pbr=m.pbrMetallicRoughness||{};raw.push({v,idx,root:rootNo,col:CO,colN:coN,node:n.name||'',material:m.name||'',image:pbr.baseColorTexture?json.textures[pbr.baseColorTexture.index].source:null,color:pbr.baseColorFactor||[1,1,1,1],tex:pbr.baseColorTexture?textures[pbr.baseColorTexture.index]:null,ntex:m.normalTexture?textures[m.normalTexture.index]:null});}
    for(const c of n.children||[])walk(c,M);};
  const I=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),scene=json.scenes?.[json.scene||0];for(const r of scene?scene.nodes:json.nodes.map((_,i)=>i).filter(i=>!json.nodes.some(n=>(n.children||[]).includes(i)))){rootNo++;walk(r,I);}
  if(!raw.length)throw new Error('no triangle meshes found in the file');
  if(opts&&opts.split)return{parts:raw, // the plant library (library.js) and the model vehicles (drive.js) take the geometry itself
    image:k=>{const im=json.images[k],bv=json.bufferViews[im.bufferView];return new Blob([new Uint8Array(bin,bv.byteOffset||0,bv.byteLength)],{type:im.mimeType});}};
  // Stand the model on the ground at its own centre.
  const cx=(lo[0]+hi[0])/2,cz=(lo[2]+hi[2])/2,prims=raw.map(r=>{for(let k=0;k<r.v.length;k+=8){r.v[k]-=cx;r.v[k+1]-=lo[1];r.v[k+2]-=cz;}
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,r.v,gl.STATIC_DRAW);
    for(const [n,c,o] of[['aPos',3,0],['aNorm',3,12],['aUV',2,24]]){const loc=gl.getAttribLocation(modelProgram,n);if(loc<0)continue;gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,c,gl.FLOAT,false,32,o);}
    const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,r.idx,gl.STATIC_DRAW);gl.bindVertexArray(null);return{vao,count:r.idx.length,tex:r.tex,color:r.color};});
  return{id:'glb:'+IMPORTED.length,name,prims,height:hi[1]-lo[1],radius:Math.max(hi[0]-lo[0],hi[2]-lo[2])/2,triangles:raw.reduce((t,r)=>t+r.idx.length/3,0)};}
