/* Island travel view. World coordinates stay fixed while a bounded set of
 * terrain tiles and deterministic 96 m forest blocks follows the camera. */
(function(root,T){
  'use strict';
  const vertex=`#version 300 es
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 tint;
  layout(location=2) in vec3 params;
  layout(location=3) in vec4 tree;
  layout(location=4) in vec2 species;
  layout(location=5) in vec4 mat;
  out vec4 weights;
  uniform float clock;
  uniform float detailed;
  uniform vec3 vehicleOrigin;
  uniform vec4 vehiclePose;
  uniform vec3 eye;
  uniform vec4 rot;
  uniform vec3 lens;
  uniform highp int kind;
  out vec3 delta, colour, data;
  void main(){
    weights=mat;
    if(kind==3){
      vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(p,1.,1.);
      delta=vec3(p.x*lens.x,p.y,1.45);colour=data=vec3(0.);return;
    }
    vec3 world=pos;
    colour=tint;data=params;
    if(kind==7){
      float y=vehiclePose.z*pos.y+vehiclePose.w*pos.z;
      float z=vehiclePose.z*pos.z-vehiclePose.w*pos.y;
      world=vehicleOrigin+vec3(vehiclePose.x*pos.x+vehiclePose.y*z,y,vehiclePose.y*pos.x-vehiclePose.x*z);
    }
    if(kind==5){
      float blade=float(gl_VertexID/3),tip=gl_VertexID%3==2?1.:0.;
      float a=species.y*6.283+blade*2.4;
      vec2 dir=vec2(cos(a),sin(a));
      float h=tree.w*(1.-smoothstep(14.,23.,length(tree.xyz-eye)));
      world=tree.xyz;
      world.xz+=dir*(blade*.022+tip*h*.46)+vec2(dir.y,-dir.x)*float(gl_VertexID%3*2-1)*.024*(1.-tip);
      world.x+=tip*h*.12*sin(clock*1.9+tree.x+tree.z);
      world.y+=tip*h*(1.-.068*blade);
      colour=mix(vec3(.36,.43,.145),vec3(.46,.35,.16),species.x)*(.45+.42*tip+.38*species.y);
    }
    if(kind==4){
      if(length(tree.xyz-eye)>=93.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float a=species.y*6.2831853;
      mat2 yaw=mat2(cos(a),sin(a),-sin(a),cos(a));
      vec3 q=pos*tree.w;
      q.xz=yaw*q.xz;
      q.x+=.024*tree.w*pos.y*pos.y*sin(clock*1.7+tree.z+pos.y*6.);
      world=tree.xyz+q;
      colour=mix(vec3(.13,.29,.18),vec3(.32,.46,.18),mod(species.x,2.))*(.73+.45*species.y);
      weights=vec4(mat.x,mod(species.x,2.),pos.y,0.);
    }
    if(kind==8){
      float range=length(tree.xyz-eye);
      float fade=smoothstep(265.,350.,range)*(1.-smoothstep(1050.,1450.,range));
      world=tree.xyz+vec3(pos.x*1.6,pos.y,pos.z*1.6)*tree.w*fade;
      colour=mix(vec3(.16,.26,.16),vec3(.30,.40,.18),mod(species.x,2.))*(.72+.52*species.y);
    }
    if(kind==2){
      float broad=mod(species.x,2.);
      float range=length(tree.xyz-eye);
      float h=tree.w*(1.-smoothstep(244.,350.,range));
      if(detailed>.5&&range<93.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float crown=mix(pos.x,params.x,broad);
      world=tree.xyz+vec3(crown,mix(pos.y,params.y,broad),mix(pos.z,params.z,broad))*h;
      colour=mix(vec3(.12,.26,.16),vec3(.31,.45,.17),broad);
      colour*=.67+.56*species.y;
      colour*=.68+.43*pos.y;
      if(tint.r>.5){
        float variation=sin(dot(tree.xz,vec2(.52,.84))+pos.y*22.+pos.z*12.);
        world.xz+=vec2(pos.x,pos.z)*h*.24*variation;
        world.x+=species.y*.08*h*pos.y;
      }
      if(tint.r<.5)colour=vec3(.27,.2,.14);
    }
    delta=world-eye;
    float side=dot(delta.xz,vec2(rot.x,rot.y));
    float forward=dot(delta.xz,vec2(rot.y,-rot.x));
    float up=rot.z*delta.y-rot.w*forward, depth=rot.w*delta.y+rot.z*forward;
    float nearZ=lens.y,farZ=lens.z;
    gl_Position=vec4(side*1.45/lens.x,up*1.45,((farZ+nearZ)*depth-2.*nearZ*farZ)/(farZ-nearZ),depth);
  }`;
  const fragment=`#version 300 es
  precision highp float;
  in vec3 delta,colour,data;
  in vec4 weights;
  uniform highp sampler2DArray photos;
  uniform sampler2D leaves;
  uniform float loaded;
  ${root.OzoneMidground.GLSL}
  uniform vec3 eye,lens;
  uniform vec4 rot;
  uniform highp int kind;
  uniform float clock;
  out vec4 frag;
  float hash(vec2 q){
    vec3 p=fract(q.xyx*vec3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec2 q){
    vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  // Blend two orientations at different scales in world metres. Use
  // explicit gradients so oblique surfaces keep their mip level at seams.
  vec3 material(vec2 uv,vec2 dx,vec2 dy,float layer,float mask){
    mat2 turn=mat2(.73,.56,-.56,.73);
    vec3 c=textureGrad(photos,vec3(uv,layer),dx,dy).rgb;
    vec3 alt=textureGrad(photos,vec3(turn*uv+vec2(.38,.74),layer),turn*dx,turn*dy).rgb;
    return mix(c,alt,mask);
  }
  vec3 sky(vec3 ray){
    vec3 sun=normalize(vec3(-.52,.82,.38));
    float y=max(.0,ray.y),glint=max(0.,dot(ray,sun));
    vec3 base=mix(vec3(.81,.865,.886),vec3(.19,.43,.69),sqrt(clamp(y*1.37,0.,1.)));
    if(y>.025){
      vec2 q=ray.xz/(y+.04)*1.7+clock*.0015;
      float cloud=noise(q)*.57+noise(q*3.8)*.28+noise(q*10.)*.15;
      base=mix(base,vec3(.985,.968,.945),smoothstep(.49,.74,cloud)*smoothstep(.025,.28,y)*.75);
    }
    return base+vec3(1.,.87,.65)*(.24*pow(glint,15.)+.88*pow(glint,1400.));
  }
  void main(){
    vec3 haze=vec3(.77,.845,.87);
    if(kind==3){
      float f=rot.z*delta.z-rot.w*delta.y;
      frag=vec4(sky(normalize(vec3(rot.x*delta.x+rot.y*f,rot.z*delta.y+rot.w*delta.z,rot.y*delta.x-rot.x*f))),1.);return;
    }
    vec3 n=normalize(cross(dFdx(delta),dFdy(delta)));
    vec3 p=delta+eye,c=colour;
    float d=length(delta),light=.68+.57*max(0.,dot(n,normalize(vec3(-.52,.82,.38))));
    if(kind==0||kind==6){
      vec2 dx=dFdx(delta.xz),dy=dFdy(delta.xz);
      float fp=max(length(dx),length(dy));
      float macro=noise(p.xz*.071),det=.77+.34*noise(p.xz*1.42)+.13*macro;
      float mask=smoothstep(.30,.69,noise(p.xz*.38));
      float edge=data.y+(macro-.5)*.22;
      float road=1.-smoothstep(-.13,.13,edge);
      float paved=smoothstep(.15,.83,data.z);
      if(data.x>0.&&road<.45){
        // Short ripples ride longer crossing swells. Screen footprint
        // suppresses unresolved waves at the horizon.
        vec2 q=p.xz;
        float warp=noise(q*.09+clock*.04)*4.;
        float wave=(.58*sin(dot(q,vec2(.43,.18))+clock*1.15+warp)
                   +.42*sin(dot(q,vec2(-.19,.61))+clock*.82+warp))*mgVis(10.,fp);
        float chop=(noise(q*vec2(.62,1.8)+clock*vec2(.28,.57))-.5)*mgVis(1.3,fp);
        float fine=(noise(q*vec2(4.,7.)-clock*.75)-.5)*mgVis(.56,fp);
        vec3 wn=normalize(vec3(.066*wave+.23*chop,1.,.15*chop+.18*fine));
        vec3 v=normalize(delta),r=reflect(v,wn);
        float fresnel=.045+.77*pow(1.-abs(dot(v,wn)),4.);
        vec3 bed=mix(vec3(.11,.47,.45),vec3(.025,.16,.23),smoothstep(0.,10.,data.x));
        vec3 reflected=mix(haze,vec3(.28,.53,.72),clamp(r.y,0.,1.));
        c=mix(bed,reflected,fresnel)+.027*wave+.12*chop+.18*fine;
        c+=vec3(1.,.92,.78)*pow(max(0.,dot(r,normalize(vec3(-.52,.82,.38)))),240.);
        float wash=noise(q*.30+clock*.13);
        float foam=(1.-smoothstep(.04,.55,data.x))*smoothstep(.42,.78,wash+chop*.65+wave*.18);
        foam*=.4+.6*mgVis(2.,fp);
        c=mix(c,vec3(.86,.94,.9),foam*.76);
        light=1.;
      }else{
        float grass=max(0.,1.-dot(weights,vec4(1.)));
        float near=1.-smoothstep(36.,190.,d);
        if(near>0.&&loaded>.5){
          vec2 u=p.xz*.29;
          vec3 soil=material(u,dx*.29,dy*.29,0.,mask)*grass;
          if(weights.x>.001)soil+=material(u,dx*.29,dy*.29,1.,mask)*weights.x;
          if(weights.y>.001)soil+=material(u,dx*.29,dy*.29,2.,mask)*weights.y;
          if(weights.z>.001||n.y<.8){
            vec2 rockUV=abs(n.y)>.68?p.xz:(abs(n.z)>abs(n.x)?p.xy:p.zy);
            vec3 rock=material(rockUV*.18,dx*.18,dy*.18,3.,mask);
            soil+=rock*weights.z;soil=mix(soil,rock,1.-smoothstep(.35,.8,abs(n.y)));
          }
          if(weights.w>.001)soil+=material(u,dx*.29,dy*.29,4.,mask)*weights.w;
          c=mix(c,soil*(.62+c*.83),near*.91);
        }
        float damp=weights.w*(1.-smoothstep(.05,.42,-data.x));
        c*=1.-.24*damp;
        c=mgCover(c,p,fp,vec4(grass,weights.y,weights.z*.5,weights.x),1.,near,det);
        float shoulder=1.-smoothstep(.08,.85,edge);
        if(shoulder>.0){
          vec3 gravel=vec3(.56,.50,.42),asphalt=vec3(.29,.3,.3);
          if(near>.0&&loaded>.5){
            gravel=mix(gravel,material(p.xz*.31,dx*.31,dy*.31,5.,mask),near);
            vec2 uv=p.xz*.126+vec2(macro,noise(p.xz*.06+31.))*.24;
            asphalt=mix(asphalt,material(uv,dx*.126,dy*.126,6.,mask)*.79,near*(.45+.52*macro));
          }
          vec3 lane=mix(gravel,asphalt,paved*road);
          float stripe=(1.-smoothstep(.042,.088+fp,abs(edge+.38)))*mgVis(.4,fp);
          lane=mix(lane,vec3(.87,.86,.76),stripe*paved*.76);
          c=mix(c,lane*det,shoulder);
        }
      }
    }else if(kind==4){
      if(data.z<1.5){
        c=vec3(.27,.21,.16);
        if(loaded>.5)c=mix(c,texture(photos,vec3(data.xy,7.)).rgb,.84);
        c*=.72+.43*weights.x;
      }else{
        if(data.z>2.5){
          vec4 card=texture(leaves,data.xy);
          if(card.a<.31)discard;
          c=mix(c,card.rgb,.60);
        }else{
          float cut=noise(p.xz*3.+p.y*5.);
          if(cut<.26)discard;
          c*=.62+.57*cut;
        }
        c*=.58+.67*weights.x;
        light=.84+.34*abs(dot(n,normalize(vec3(-.52,.82,.38))));
      }
    }else if(kind==2){
      float fleck=(noise(p.xz*2.6+p.y*3.)-.5)*.46+(noise(p.xy*12.)-.5)*.27;
      c*=1.+fleck*(1.-smoothstep(28.,100.,d));
    }else if(kind==1&&data.x<.5&&abs(n.y)<.25){
      float u=dot(p.xz,vec2(-n.z,n.x)),v=p.y-data.y;
      vec2 cell=fract(vec2(u/3.3,v/3.05));
      if(v>0.&&cell.x>.32&&cell.x<.72&&cell.y>.25&&cell.y<.76)
        c=cell.x>.35&&cell.x<.69&&cell.y>.29&&cell.y<.72?vec3(.18,.27,.31):vec3(.93,.92,.84);
      else c*=.94+.06*step(.08,fract(v*6.));
    }
    frag=vec4(mix(c*light,haze,smoothstep(.05,1.,d/lens.z)),1.);
  }`;
  function treeShape(sides=7,far=false){
    // A single instanced mesh interpolates between tiered conifers and rounded crowns.
    const v=[],e=[];
    function rings(profile,sides,foliage){
      const base=v.length/9;
      profile.forEach(([r,y,R,Y],j)=>{
        for(let i=0;i<sides;i++){
          const angle=2*Math.PI*i/sides,x=Math.cos(angle),z=Math.sin(angle);
          v.push(r*x,y,r*z,foliage,0,0,R*x,Y,R*z);
          if(j){
            const a=base+(j-1)*sides+i,b=base+(j-1)*sides+(i+1)%sides;
            e.push(a,b,a+sides,b,b+sides,a+sides);
          }
        }
      });
    }
    if(!far)rings([[.014,-.07,.015,-.07],[.008,.56,.008,.56]],5,0);
    if(far)rings([[.06,.21,.13,.34],[.19,.38,.24,.62],[.001,1,.001,1]],sides,1);
    else rings([[.015,.17,.012,.32],[.19,.24,.18,.43],[.085,.48,.235,.61],
      [.145,.43,.224,.76],[.055,.72,.15,.91],[.10,.66,.09,.96],[.001,1,.001,1]],sides,1);
    return {verts:new Float32Array(v),indices:new Uint16Array(e)};
  }
  function bridgeMeshes(surface){
    const decks=[],rails=[];
    for(const b of surface.bridges){
      const point=(along,side,raise)=>[
        b.x+b.ux*along-b.uz*side,surface.deckHeight(b,along,side)+raise,
        b.z+b.uz*along+b.ux*side
      ];
      function quad(dst,a,b,c,d,color,params){
        for(const v of [a,b,c,a,c,d])dst.push(...v,...color,...params,0,0,0,0);
      }
      const count=Math.ceil(b.margin*4);
      for(let i=0;i<count;i++){
        const a=-b.margin+i*2*b.margin/count,z=-b.margin+(i+1)*2*b.margin/count;
        for(const [left,right] of [[-b.width,-b.width+.65],[-b.width+.65,b.width-.65],[b.width-.65,b.width]]){
          const strip=[point(a,left,.015),point(a,right,.015),point(z,right,.015),point(z,left,.015)];
          for(const n of [0,1,2,0,2,3]){
            const side=n===0||n===3?left:right;
            decks.push(...strip[n],.29,.3,.3,-1,Math.abs(side)-b.width,+b.paved,0,0,0,0);
          }
        }
      }
      const metal=[.56,.58,.58],concrete=[.39,.37,.33],params=[0,0,0];
      for(const side of [-b.width,b.width]){
        const sections=Math.ceil(b.halfSpan);
        for(let i=0;i<sections;i++){
          const a=-b.halfSpan+2*b.halfSpan*i/sections,z=-b.halfSpan+2*b.halfSpan*(i+1)/sections;
          quad(rails,point(a,side,-.30),point(z,side,-.30),point(z,side,.04),point(a,side,.04),concrete,params);
          quad(rails,point(a,side,.66),point(z,side,.66),point(z,side,.79),point(a,side,.79),metal,params);
          quad(rails,point(a,side,.04),point(a+.12,side,.04),point(a+.12,side,.79),point(a,side,.79),metal,params);
        }
      }
    }
    return {decks:new Float32Array(decks),rails:new Float32Array(rails)};
  }
  const materials=['ground_grass','ground_litter','ground_heath','ground_rock','ground_sand','ground_gravel','road_asphalt','bark_spruce'];
  function textures(gl,prog,atlas,images){
    const target=gl.TEXTURE_2D_ARRAY;
    const array=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(target,array);
    gl.texStorage3D(target,10,gl.RGBA8,512,512,materials.length);
    gl.uniform1i(gl.getUniformLocation(prog,'photos'),0);
    const loaded=gl.getUniformLocation(prog,'loaded');
    const upload=images=>{
      if(gl.isContextLost()||!gl.isTexture(array))return;
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(target,array);
      images.forEach((image,i)=>gl.texSubImage3D(target,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,image));
      gl.generateMipmap(target);
      gl.useProgram(prog);gl.uniform1f(loaded,1);
    };
    if(images)upload(images);
    else if(typeof Image!=='undefined'){
      Promise.all(materials.map(name=>new Promise((resolve,reject)=>{
        const image=new Image();
        image.onload=()=>image.width===512&&image.height===512?resolve(image):reject(Error(name));
        image.onerror=()=>reject(Error(name));image.src='textures/'+name+'.jpg';
      }))).then(upload).catch(e=>console.warn('Using procedural island materials',e));
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.uniform1i(gl.getUniformLocation(prog,'leaves'),1);
    // Reuse the page's atlas at half resolution in this second GL context.
    const w=atlas?atlas.width/2:1,h=atlas?atlas.height/2:1;
    const px=new Uint32Array(w*h);
    if(atlas){
      const src=new Uint32Array(atlas.pixels.buffer,atlas.pixels.byteOffset);
      for(let j=0;j<h;j++)for(let i=0;i<w;i++)px[j*w+i]=src[j*w*4+i*2];
    }
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(px.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }
  function renderer(gl,g,surface,images){
    const prog=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const sh=gl.createShader(type);
      gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(prog,sh);gl.deleteShader(sh);
    }
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const U={};for(const name of ['eye','rot','lens','kind','clock','vehicleOrigin','vehiclePose'])U[name]=gl.getUniformLocation(prog,name);
    function buffer(target,array){
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,array,gl.STATIC_DRAW);return b;
    }
    function attr(i,n,stride,offset){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,4*stride,4*offset);
    }
    const atlas=typeof treeAtlas!=='undefined'?treeAtlas:null;
    textures(gl,prog,atlas,images);
    const detailed=!!(atlas&&root.VegTrees);
    const quality=gl.getUniformLocation(prog,'detailed');
    // Reuse the Studio skeleton for both detailed levels. Only instance
    // buffers change as new 8 m cells enter the active view.
    const models=[];
    if(detailed)for(const species of ['rspruce','smaple','hemlock','wbirch']){
      const V=root.VegTrees;
      const skeleton=V.growTree(V.resolveTreeParams(species,{seed:4211}));
      for(const lod of [1,2]){
        const vertices=V.meshTree(skeleton,lod,.35).array();
        const vao=gl.createVertexArray();gl.bindVertexArray(vao);
        buffer(gl.ARRAY_BUFFER,vertices);attr(0,3,10,0);attr(1,3,10,3);attr(2,3,10,6);attr(5,1,10,9);
        const b=buffer(gl.ARRAY_BUFFER,new Float32Array(6));
        attr(3,4,6,0);attr(4,2,6,4);
        gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
        models.push({vao,b,vertices:vertices.length/10,instances:0});
      }
    }
    gl.bindVertexArray(null);
    const farShape=treeShape(4,true),farTrees=buffer(gl.ARRAY_BUFFER,farShape.verts);
    const farCrowns=buffer(gl.ELEMENT_ARRAY_BUFFER,farShape.indices);
    const shape=treeShape(),trees=buffer(gl.ARRAY_BUFFER,shape.verts);
    const crowns=buffer(gl.ELEMENT_ARRAY_BUFFER,shape.indices);
    const grid=buffer(gl.ELEMENT_ARRAY_BUFFER,T.indices);
    function make(verts,index,forest=false,far=false){
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const b=buffer(gl.ARRAY_BUFFER,verts);
      if(forest){
        attr(3,4,6,0);attr(4,2,6,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
        gl.bindBuffer(gl.ARRAY_BUFFER,far?farTrees:trees);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      const stride=forest?9:T.STRIDE;
      attr(0,3,stride,0);attr(1,3,stride,3);attr(2,3,stride,6);
      if(!forest)attr(5,4,stride,9);
      return {vao,b,count:verts.length/6};
    }
    const {decks,rails}=bridgeMeshes(surface);
    const bridgeDeck=make(decks,grid),bridgeRails=make(rails,grid);
    const pickup=root.ozoneTravelPickup?.();
    const vehicle=pickup?make(pickup,grid):null;
    const distantMesh=make(new Float32Array(0),farCrowns,true,true);
    const osm=HRDEMOsm.buildMesh(g.buildings,surface.height);
    const houses=gl.createVertexArray();gl.bindVertexArray(houses);
    buffer(gl.ARRAY_BUFFER,osm.verts);buffer(gl.ELEMENT_ARRAY_BUFFER,osm.indices);
    attr(0,3,osm.stride,0);attr(1,3,osm.stride,6);attr(2,3,osm.stride,9);
    const cache=new Map();
    let frame=0,land=[],forest=[],grass=[],last='',farKey='';
    let farCount=0;
    function get(id,create){
      if(!cache.has(id))cache.set(id,create());
      const m=cache.get(id);m.frame=frame;return m;
    }
    function update(s,full){
      const id=[full,Math.floor(s.x/8),Math.floor(s.z/8),Math.floor(s.agl/16)].join('/');
      if(id===last)return;
      last=id;frame++;
      land=T.tiles(s,surface.limit).map(t=>get(t.id,()=>make(T.mesh(t,surface),grid)));
      forest=[];
      if(s.agl<355){
        const cx=Math.floor(s.x/96),cz=Math.floor(s.z/96);
        for(let i=cx-4;i<=cx+4;i++)for(let j=cz-4;j<=cz+4;j++){
          if(Math.hypot(i*96+48-s.x,j*96+48-s.z)>425)continue;
          const block=get('f/'+i+'/'+j,()=>{
            const data=[];
            for(let x=i*16;x<i*16+16;x++)for(let z=j*16;z<j*16+16;z++){
              const t=surface.tree(x,z);
              if(t)data.push(t.x,t.y,t.z,t.h,t.model,t.tone);
            }
            if(!data.length)return {count:0};
            const points=new Float32Array(data);
            return {...make(points,crowns,true),points};
          });
          if(block.count)forest.push(block);
        }
      }
      const cx=Math.floor(s.x/192),cz=Math.floor(s.z/192);
      const farVisible=full&&s.agl<1500;
      const nextFarKey=farVisible?cx+'/'+cz:'';
      if(nextFarKey!==farKey){
        farKey=nextFarKey;
        farCount=0;
        if(farVisible){
          const blocks=[];
          for(let i=cx-8;i<=cx+8;i++)for(let j=cz-8;j<=cz+8;j++){
            if(Math.hypot(i-cx,j-cz)*192>1730)continue;
            const points=get('d/'+i+'/'+j,()=>{
              const data=[];
              for(let x=i*32;x<i*32+32;x+=2)for(let z=j*32;z<j*32+32;z+=2){
                const tree=surface.tree(x,z);
                if(tree)data.push(tree.x,tree.y,tree.z,tree.h,tree.model,tree.tone);
              }
              return {points:new Float32Array(data)};
            }).points;
            if(points.length){blocks.push(points);farCount+=points.length/6;}
          }
          const instances=new Float32Array(farCount*6);
          let offset=0;
          for(const block of blocks){instances.set(block,offset);offset+=block.length;}
          gl.bindBuffer(gl.ARRAY_BUFFER,distantMesh.b);
          gl.bufferData(gl.ARRAY_BUFFER,instances,gl.DYNAMIC_DRAW);
        }
      }
      grass=[];
      if(full&&s.agl<32){
        const cx=Math.floor(s.x/8),cz=Math.floor(s.z/8);
        for(let i=cx-3;i<=cx+3;i++)for(let j=cz-3;j<=cz+3;j++){
          const m=get('g/'+i+'/'+j,()=>{
            const points=surface.grassBlock(i,j);
            return points.length?make(points,crowns,true):{count:0};
          });
          if(m.count)grass.push(m);
        }
      }
      if(full&&detailed){
        const groups=models.map(()=>[]);
        if(s.agl<135)for(const {points} of forest)for(let i=0;i<points.length;i+=6){
          const x=points[i],y=points[i+1],z=points[i+2],r=Math.hypot(x-s.x,y-s.y,z-s.z);
          if(r>117)continue;
          const group=groups[points[i+4]*2+(r<32?0:1)];
          group.push(x,y,z,points[i+3],points[i+4],points[i+5]);
        }
        models.forEach((m,i)=>{
          m.instances=groups[i].length/6;
          if(m.instances){
            gl.bindBuffer(gl.ARRAY_BUFFER,m.b);
            gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(groups[i]),gl.DYNAMIC_DRAW);
          }
        });
      }
      for(const [key,m] of cache)if(m.frame!==frame&&(frame-m.frame>6||cache.size>390)){
        if(m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);}
        cache.delete(key);
      }
    }
    return function render(s,time,full=true,chase=false){
      s.agl=Math.max(0,s.y-surface.sample(s.x,s.z).y);
      gl.uniform1f(quality,+(full&&detailed));
      update(s,full);
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      gl.viewport(0,0,w,h);
      const showVehicle=chase&&vehicle&&s.mode==='drive';
      const pitch=Math.max(-1.54,Math.min(1.54,s.pitch+(s.bodyPitch||0)-(showVehicle?.15:0)));
      const ex=s.x-(showVehicle?7*Math.sin(s.yaw):0),ez=s.z+(showVehicle?7*Math.cos(s.yaw):0);
      const ey=showVehicle?Math.max(s.y+1.7,surface.sample(ex,ez).y+1.8):(s.eyeY??s.y);
      gl.uniform3f(U.eye,ex,ey,ez);
      gl.uniform4f(U.rot,Math.cos(s.yaw),Math.sin(s.yaw),Math.cos(pitch),Math.sin(pitch));
      gl.uniform3f(U.lens,w/h,Math.max(.12,s.agl*.012),Math.min(g.span+12000,3500+Math.max(0,s.y)*5));
      gl.uniform1f(U.clock,time*.001);
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);gl.uniform1i(U.kind,3);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.enable(gl.DEPTH_TEST);gl.uniform1i(U.kind,0);
      for(const m of land){gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,T.indices.length,gl.UNSIGNED_SHORT,0);}
      gl.uniform1i(U.kind,1);gl.bindVertexArray(houses);
      gl.drawElements(gl.TRIANGLES,osm.indices.length,gl.UNSIGNED_INT,0);
      gl.uniform1i(U.kind,6);gl.bindVertexArray(bridgeDeck.vao);
      gl.drawArrays(gl.TRIANGLES,0,decks.length/T.STRIDE);
      gl.uniform1i(U.kind,9);gl.bindVertexArray(bridgeRails.vao);
      gl.drawArrays(gl.TRIANGLES,0,rails.length/T.STRIDE);
      if(showVehicle){
        gl.uniform1i(U.kind,7);gl.bindVertexArray(vehicle.vao);
        gl.uniform3f(U.vehicleOrigin,s.x,s.y-2.1,s.z);
        gl.uniform4f(U.vehiclePose,Math.cos(s.yaw),Math.sin(s.yaw),Math.cos(s.bodyPitch),Math.sin(s.bodyPitch));
        gl.drawArrays(gl.TRIANGLES,0,pickup.length/T.STRIDE);
      }
      gl.uniform1i(U.kind,8);
      if(farCount){
        gl.bindVertexArray(distantMesh.vao);
        gl.drawElementsInstanced(gl.TRIANGLES,farShape.indices.length,gl.UNSIGNED_SHORT,0,farCount);
      }
      gl.uniform1i(U.kind,5);
      for(const m of grass){
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES,0,24,m.count);
      }
      gl.uniform1i(U.kind,4);
      for(const m of models)if(full&&m.instances){
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,m.instances);
      }
      gl.uniform1i(U.kind,2);
      for(const m of forest){
        gl.bindVertexArray(m.vao);
        gl.drawElementsInstanced(gl.TRIANGLES,shape.indices.length,gl.UNSIGNED_SHORT,0,m.count);
      }
    };
  }
  function open(g,map,p,onSelect){
    const d=document.createElement('dialog');
    d.className='is-trip';
    d.innerHTML=`<style>
      .is-trip{border:0;padding:0;margin:auto;width:100vw;max-width:none;height:100dvh;max-height:none;overflow:hidden;background:#162b31;color:#eaf2ec;font:14px system-ui;user-select:none;-webkit-user-select:none;touch-action:none}
      .is-trip::backdrop{background:#162b31}
      .is-trip canvas{display:block;touch-action:none}
      .is-trip .scene{width:100%;height:100%}
      .is-trip nav,.is-trip aside,.is-trip output,.is-trip .pad,.is-trip .chart,.is-trip .lift{position:absolute;display:flex;gap:5px;align-items:center}
      .is-trip nav,.is-trip output,.is-trip aside{padding:6px;background:#10241fea;border:1px solid #d2e3cb55;border-radius:10px}
      .is-trip .route-panel{position:absolute;left:12px;top:64px;max-width:min(310px,calc(100% - 40px));padding:9px;background:#10241ff2;border:1px solid #d2e3cb55;border-radius:10px;color:white;font:13px system-ui;z-index:2}
      .is-trip .route-panel select{max-width:100%;margin:4px 8px 4px 0;padding:6px;background:#132e2b;color:white;border:1px solid #c1d6ce;border-radius:4px}
      .is-trip .route-panel p{margin:7px 0}
      .is-trip nav{left:12px;top:max(12px,env(safe-area-inset-top));flex-wrap:wrap;max-width:calc(100% - 42px)}
      .is-trip button{height:42px;border:1px solid #c1d6ce4d;border-radius:6px;background:#132e2bdd;color:#fff;padding:0 13px;font:600 13px system-ui;touch-action:none}
      .is-trip button[aria-pressed=true],.is-trip button:active{background:#d0f2a0;color:#132920}
      .is-trip button:disabled{opacity:.47}
      .is-trip aside{right:12px;top:max(12px,env(safe-area-inset-top))}
      .is-trip output{left:50%;transform:translateX(-50%);bottom:max(16px,env(safe-area-inset-bottom));font:12px/1.65 monospace;white-space:pre;text-align:center;padding:7px 13px;pointer-events:none}
      .is-trip .pad{width:122px;height:122px;left:max(20px,env(safe-area-inset-left));bottom:30px;justify-content:center;border-radius:50%;background:#10241f77;border:1px solid #ffffff99;touch-action:none}
      .is-trip .pad i{height:46px;width:46px;border-radius:50%;background:#e0f0d8aa;pointer-events:none}
      .is-trip .chart{top:86px;right:14px;width:clamp(114px,18vw,194px);height:auto;border:1px solid #e5f4ecaa;border-radius:8px;cursor:crosshair}
      .is-trip .lift{right:18px;bottom:30px;flex-direction:column}
      .is-trip .lift button{min-width:64px;font-size:17px}
      .is-trip .zoom{position:absolute;top:calc(92px + clamp(114px,18vw,194px));right:14px;height:32px;font-size:12px}
      .is-trip .hint{position:absolute;left:15px;top:86px;background:#10241fcc;padding:9px 12px;max-width:45%;line-height:1.55;border-radius:7px;pointer-events:none}
      @media(max-width:760px){.is-trip button{padding:0 8px;font-size:12px}.is-trip aside{top:78px;left:12px;right:auto}.is-trip .chart{top:79px}.is-trip .hint{top:143px;font-size:12px}.is-trip nav button{padding:0 5px;font-size:11px}.is-trip nav{max-width:none;right:12px;flex-wrap:nowrap;overflow-x:auto}.is-trip nav button{white-space:nowrap;flex-shrink:0}.is-trip output{bottom:175px;font-size:10px}.is-trip nav{gap:3px}}
      @media(max-height:510px){.is-trip .chart{width:96px}.is-trip .zoom{top:186px;right:116px}.is-trip .pad{height:96px;width:96px;bottom:14px}.is-trip .lift{bottom:14px}.is-trip .hint{display:none}.is-trip output{bottom:8px}}
    </style>
    <canvas class="scene" aria-label="First person island view"></canvas>
    <nav><button data-mode="walk">Walk</button><button data-mode="drive">Drive</button><button data-mode="fly">Fly</button>
    <button class="fast">Boost</button><button class="village">Village</button><button class="tour">Road tour</button><button class="routes" aria-expanded="false" aria-controls="island-route-panel">Route</button><button class="chase" aria-pressed="false" hidden>Chase</button><button class="detail" aria-pressed="true">Detail</button></nav>
    <section id="island-route-panel" class="route-panel" hidden>
      <label>Destination <select class="destination"></select></label>
      <p class="route-status" role="status"></p>
      <button class="route-start" disabled>Drive from route start</button>
    </section>
    <aside><button class="edit">Set Studio square</button><button class="close">Close</button></aside>
    <canvas class="chart" width="384" height="384" aria-label="Tap to fly to a location"></canvas>
    <button class="zoom">Local map</button>
    <div class="hint">Move with the left stick or WASD. Drag to look. Use Q/E to descend or climb. Tap the map to relocate.</div>
    <div class="pad"><i></i></div><div class="lift"><button aria-label="Climb">↑</button><button aria-label="Descend">↓</button></div>
    <output></output>`;
    document.body.append(d);d.showModal();
    const $=sel=>d.querySelector(sel),canvas=$('.scene'),chart=$('.chart'),ctx=chart.getContext('2d');
    const gl=canvas.getContext('webgl2',{antialias:false,alpha:false});
    const keys=new Set(),surface=T.surface(g,p),ctl=T.controller(surface,...OzoneIsland.origin(g,p)),s=ctl.s;
    // Face the island interior at a coastal start.
    s.yaw=Math.atan2(-s.x,s.z);s.pitch=-.67;
    let frame=0,prev=0,read=0,village=0,fast=false,lift=0,drag=null,stick=null,side=0,forward=0;
    function clear(){keys.clear();drag=stick=null;side=forward=lift=0;$('.pad i').style.transform='';}
    const events=new AbortController();
    const listen=(obj,name,fn)=>obj.addEventListener(name,fn,{signal:events.signal});
    d.onclose=()=>{cancelAnimationFrame(frame);events.abort();gl?.getExtension('WEBGL_lose_context')?.loseContext();d.remove();};
    $('.close').onclick=()=>d.close();
    let render;
    try{if(!gl)throw Error('WebGL2 is unavailable');render=renderer(gl,g,surface);}
    catch(e){$('.hint').textContent='Could not open island travel. '+e.message;console.error(e);return;}
    function sync(){
      for(const b of d.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode));
      $('.chase').hidden=s.mode!=='drive'||!root.ozoneTravelPickup;
      $('.lift').style.display=s.mode==='fly'?'flex':'none';
      $('.fast').textContent=s.mode==='drive'?'Brake':'Boost';
      $('.fast').setAttribute('aria-pressed',String(fast));
      read=0;
    }
    for(const b of d.querySelectorAll('[data-mode]'))b.onclick=()=>{ctl.mode(b.dataset.mode);fast=false;clear();sync();};
    let full=true,chase=false;
    $('.chase').onclick=()=>{chase=!chase;$('.chase').setAttribute('aria-pressed',String(chase));};
    $('.detail').onclick=()=>{full=!full;$('.detail').setAttribute('aria-pressed',String(full));};
    $('.fast').onclick=()=>{fast=!fast;sync();};
    $('.tour').hidden=!g.roads.some(r=>r.name==='Island road');
    $('.tour').onclick=()=>{fast=false;clear();ctl.tour(g.roads);sync();};
    const panel=$('.route-panel'),destination=$('.destination'),routeStart=$('.route-start');
    let planned=null,obstruction=null;
    $('.routes').hidden=$('.tour').hidden;
    g.centres.forEach((_,i)=>destination.add(new Option('Village '+(i+1),String(i))));
    if(g.centres.length>1)destination.value='1';
    function plan(){
      planned=T.roadRoute(g.roads,s.x,s.z,g.centres[Number(destination.value)]);
      obstruction=planned?ctl.inspectRoute(planned.line):null;
      const distance=planned&&(planned.length/1000).toFixed(2)+' km';
      $('.route-status').textContent=!planned?'No road connection to this village':
        obstruction?distance+' · blocked by '+obstruction.reason.toLowerCase():
        planned.line.length<2?'Already at destination':
        distance+' by road · start is '+Math.round(planned.gap)+' m away';
      routeStart.disabled=!planned||!!obstruction||planned.line.length<2;
      read=0;
    }
    $('.routes').onclick=()=>{
      panel.hidden=!panel.hidden;
      $('.routes').setAttribute('aria-expanded',String(!panel.hidden));
      if(!panel.hidden)plan();
    };
    destination.onchange=plan;
    routeStart.onclick=()=>{
      plan();
      if(routeStart.disabled)return;
      fast=false;clear();
      if(ctl.startRoute(planned.line)){
        panel.hidden=true;
        $('.routes').setAttribute('aria-expanded','false');
      }
      sync();
    };
    $('.village').disabled=!g.centres.length;
    $('.village').onclick=()=>{const c=g.centres[village++%g.centres.length];ctl.place(c.x,c.z,60);s.pitch=-1;fast=false;sync();};
    $('.edit').onclick=()=>{onSelect({auto:false,x:s.x,z:s.z});d.close();};
    let local=false;
    function mapWindow(){
      const side=local?Math.min(1400,g.span):g.span;
      const bound=(g.span-side)/2,clip=x=>Math.max(-bound,Math.min(bound,x));
      return {x:clip(s.x)-side/2,z:clip(s.z)-side/2,side};
    }
    $('.zoom').onclick=()=>{local=!local;$('.zoom').textContent=local?'Whole island':'Local map';read=0;};
    chart.onpointerdown=e=>{
      const r=chart.getBoundingClientRect();
      const m=mapWindow();
      ctl.place(m.x+(e.clientX-r.left)/r.width*m.side,m.z+(e.clientY-r.top)/r.height*m.side,local?65:200);
      s.pitch=-1.15;fast=false;sync();
      if(!panel.hidden)plan();
    };
    canvas.onpointerdown=e=>{if(drag)return;canvas.setPointerCapture(e.pointerId);drag=e;};
    canvas.onpointermove=e=>{
      if(drag?.pointerId!==e.pointerId)return;
      s.yaw+=(e.clientX-drag.clientX)*.004;
      s.pitch=Math.max(-1.53,Math.min(1.42,s.pitch-(e.clientY-drag.clientY)*.004));drag=e;
    };
    canvas.onlostpointercapture=()=>{drag=null;};
    const pad=$('.pad');
    function move(e){
      if(e.pointerId!==stick)return;
      const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
      const len=Math.max(1,Math.hypot(x,y)/38);
      side=x/len/38;forward=-y/len/38;
      $('.pad i').style.transform='translate('+side*38+'px,'+(-forward*38)+'px)';
    }
    pad.onpointerdown=e=>{stick=e.pointerId;pad.setPointerCapture(stick);move(e);};
    pad.onpointermove=move;
    pad.onlostpointercapture=()=>{stick=null;side=forward=0;$('.pad i').style.transform='';};
    d.querySelectorAll('.lift button').forEach((b,i)=>{
      b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);lift=i?-1:1;};
      b.onlostpointercapture=()=>{lift=0;};
    });
    function key(e){
      if(e.target===destination&&e.type==='keydown')return;
      if(e.metaKey||e.ctrlKey||e.altKey||!['KeyW','KeyA','KeyS','KeyD','KeyE','KeyQ','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code))return;
      e.preventDefault();e.stopPropagation();
      if(e.type==='keydown')keys.add(e.code);else keys.delete(e.code);
    }
    listen(window,'blur',clear);listen(document,'visibilitychange',clear);
    for(const name of ['keydown','keyup'])window.addEventListener(name,key,{capture:true,signal:events.signal});
    const down=k=>+keys.has(k);
    function draw(time){
      if(!d.open)return;
      const dt=prev?(time-prev)/1000:0;prev=time;
      ctl.tick({forward:forward+down('KeyW')-down('KeyS'),side:side+down('KeyD')-down('KeyA'),
        lift:lift+down('KeyE')-down('KeyQ'),turn:down('ArrowRight')-down('ArrowLeft'),
        pitch:down('ArrowUp')-down('ArrowDown'),fast:fast||down('ShiftLeft')||down('ShiftRight'),
        brake:down('Space')||(s.mode==='drive'&&fast)},dt);
      const scale=Math.min(devicePixelRatio||1,full?1.4:1,(full?1550:1100)/Math.max(1,canvas.clientWidth));
      const w=Math.round(canvas.clientWidth*scale),h=Math.round(canvas.clientHeight*scale);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      render(s,time,full,chase);
      if(!read||time-read>120){
        read=time;
        const a=surface.sample(s.x,s.z);
        $('.tour').textContent=s.touring?'End tour':'Road tour';
        $('.tour').setAttribute('aria-pressed',String(!!s.touring));
        $('.edit').disabled=!a.biome||a.depth>0;
        const hdg=(Math.round(s.yaw*180/Math.PI)%360+360)%360;
        $('output').textContent=hdg+'°   '+Math.round(Math.abs(s.speed)*3.6)+' km/h   '+Math.round(s.agl)+' m AGL\n'+
          (s.message||(s.touring?(s.remaining/1000).toFixed(2)+' km left':a.road<0?'Road':a.depth>0?'Water':OzoneProcWorld.LABELS[OzoneIsland.names[a.biome]]||'Shore'));
        const m=mapWindow(),f=map.width/g.span;
        ctx.drawImage(map,(m.x+g.span/2)*f,(m.z+g.span/2)*f,m.side*f,m.side*f,0,0,384,384);
        if(local){
          ctx.strokeStyle='#ffe5ab';ctx.lineWidth=2;ctx.beginPath();
          for(const r of g.roads){
            let active=false;
            for(const [x,z] of r.line){
              const u=(x-m.x)*384/m.side,v=(z-m.z)*384/m.side;
              if(u< -25||u>409||v< -25||v>409){active=false;continue;}
              if(active)ctx.lineTo(u,v);else ctx.moveTo(u,v);
              active=true;
            }
          }
          ctx.stroke();
        }
        const chartX=x=>(x-m.x)*384/m.side,chartZ=z=>(z-m.z)*384/m.side;
        if(local){
          ctx.fillStyle='#d4eaff';
          for(const b of surface.bridges)ctx.fillRect(chartX(b.x)-2,chartZ(b.z)-2,4,4);
        }
        if(planned){
          ctx.beginPath();
          for(const [i,[x,z]] of planned.line.entries()){
            if(i===0)ctx.moveTo(chartX(x),chartZ(z));else ctx.lineTo(chartX(x),chartZ(z));
          }
          ctx.lineWidth=5;ctx.strokeStyle=obstruction?'#ffb069':'#84edff';ctx.stroke();
          if(obstruction){
            ctx.fillStyle='#fa7249';
            ctx.beginPath();ctx.arc(chartX(obstruction.x),chartZ(obstruction.z),7,0,Math.PI*2);ctx.fill();
          }
        }
        if(!local||planned){
          ctx.font='bold 14px system-ui';
          ctx.textAlign='center';ctx.textBaseline='middle';
          g.centres.forEach((v,i)=>{
            const x=chartX(v.x),z=chartZ(v.z);
            ctx.beginPath();ctx.arc(x,z,10,0,Math.PI*2);
            ctx.fillStyle=planned&&i===Number(destination.value)?'#84edff':'#fff4cf';ctx.fill();
            ctx.fillStyle='#10241f';ctx.fillText(String(i+1),x,z);
          });
        }
        ctx.save();ctx.translate((s.x-m.x)*384/m.side,(s.z-m.z)*384/m.side);ctx.rotate(s.yaw);
        ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(12,12);ctx.lineTo(0,7);ctx.lineTo(-12,12);ctx.closePath();
        ctx.lineWidth=4;ctx.strokeStyle='#12231e';ctx.stroke();ctx.fillStyle='#fff4a2';ctx.fill();ctx.restore();
      }
      frame=requestAnimationFrame(draw);
    }
    listen(canvas,'webglcontextlost',()=>{cancelAnimationFrame(frame);$('.hint').hidden=false;$('.hint').textContent='Graphics context lost. Close travel and reopen it.';});
    setTimeout(()=>{if(d.open)$('.hint').hidden=true;},8500);
    sync();frame=requestAnimationFrame(draw);
  }
  root.IslandFlight={open,renderer,materials};
})(typeof self==='object'?self:this,IslandTravel);
