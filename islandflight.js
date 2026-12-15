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
  uniform vec3 eye;
  uniform vec4 rot;
  uniform vec3 lens;
  uniform highp int kind;
  out vec3 delta, colour, data;
  void main(){
    if(kind==3){
      vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(p,1.,1.);
      delta=vec3(p.x*lens.x,p.y,1.45);colour=data=vec3(0.);return;
    }
    vec3 world=pos;
    colour=tint;data=params;
    if(kind==2){
      float broad=species.x;
      float range=length(tree.xyz-eye);
      float h=tree.w*(1.-smoothstep(235.,350.,range));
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
  void main(){
    vec3 haze=vec3(.77,.845,.87);
    if(kind==3){
      float h=normalize(delta).y*rot.z+normalize(delta).z*rot.w;
      frag=vec4(mix(haze,vec3(.21,.47,.73),sqrt(clamp(h*1.6,0.,1.))),1.);return;
    }
    vec3 n=normalize(cross(dFdx(delta),dFdy(delta)));
    vec3 p=delta+eye,c=colour;
    float d=length(delta),light=.68+.57*max(0.,dot(n,normalize(vec3(-.52,.82,.38))));
    if(kind==0){
      float grain=noise(p.xz*2.7)*.24+noise(p.xz*.23)*.23+noise(p.xz*.037)*.21;
      float fine=(1.-smoothstep(8.,48.,d))*(noise(p.xz*37.)-.5);
      grain+=fine*.36;
      c*=.7+grain;
      float road=1.-smoothstep(-.26,.3,data.y);
      vec3 gravel=mix(vec3(.61,.53,.42),vec3(.32,.33,.32),smoothstep(.15,.85,data.z));
      c=mix(c,gravel*(.8+.55*grain),road);
      if(data.x>0.&&road<.45){
        float waves=noise(p.xz*vec2(.21,1.3)+vec2(.07,.46)*clock);
        c=mix(vec3(.11,.49,.53),vec3(.036,.19,.29),smoothstep(0.,18.,data.x));
        c+=.09*waves+.13*pow(waves,5.);
        c=mix(c,haze,.23*pow(1.-abs(normalize(delta).y),4.));
        light=1.;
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
  function treeShape(){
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
    rings([[.014,-.07,.015,-.07],[.008,.56,.008,.56]],5,0);
    rings([[.015,.17,.012,.32],[.19,.24,.18,.43],[.085,.48,.235,.61],
      [.145,.43,.224,.76],[.055,.72,.15,.91],[.10,.66,.09,.96],[.001,1,.001,1]],7,1);
    return {verts:new Float32Array(v),indices:new Uint16Array(e)};
  }
  function renderer(gl,g,surface){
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
    const U={};for(const name of ['eye','rot','lens','kind','clock'])U[name]=gl.getUniformLocation(prog,name);
    function buffer(target,array){
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,array,gl.STATIC_DRAW);return b;
    }
    function attr(i,n,stride,offset){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,4*stride,4*offset);
    }
    const shape=treeShape(),trees=buffer(gl.ARRAY_BUFFER,shape.verts);
    const crowns=buffer(gl.ELEMENT_ARRAY_BUFFER,shape.indices);
    const grid=buffer(gl.ELEMENT_ARRAY_BUFFER,T.indices);
    function make(verts,index,forest=false){
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const b=buffer(gl.ARRAY_BUFFER,verts);
      if(forest){
        attr(3,4,6,0);attr(4,2,6,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
        gl.bindBuffer(gl.ARRAY_BUFFER,trees);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      attr(0,3,9,0);attr(1,3,9,3);attr(2,3,9,6);
      return {vao,b,count:verts.length/6};
    }
    const osm=HRDEMOsm.buildMesh(g.buildings,surface.height);
    const houses=gl.createVertexArray();gl.bindVertexArray(houses);
    buffer(gl.ARRAY_BUFFER,osm.verts);buffer(gl.ELEMENT_ARRAY_BUFFER,osm.indices);
    attr(0,3,osm.stride,0);attr(1,3,osm.stride,6);attr(2,3,osm.stride,9);
    const cache=new Map();
    let frame=0,land=[],forest=[],last='';
    function get(id,create){
      if(!cache.has(id))cache.set(id,create());
      const m=cache.get(id);m.frame=frame;return m;
    }
    function update(s){
      const id=[Math.floor(s.x/8),Math.floor(s.z/8),Math.floor(s.agl/16)].join('/');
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
              if(t)data.push(t.x,t.y,t.z,t.h,+t.broad,t.tone);
            }
            return data.length?make(new Float32Array(data),crowns,true):{count:0};
          });
          if(block.count)forest.push(block);
        }
      }
      for(const [key,m] of cache)if(m.frame!==frame&&(frame-m.frame>6||cache.size>390)){
        if(m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);}
        cache.delete(key);
      }
    }
    return function render(s,time){
      s.agl=Math.max(0,s.y-surface.sample(s.x,s.z).y);
      update(s);
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      gl.viewport(0,0,w,h);
      gl.uniform3f(U.eye,s.x,s.y,s.z);
      gl.uniform4f(U.rot,Math.cos(s.yaw),Math.sin(s.yaw),Math.cos(s.pitch),Math.sin(s.pitch));
      gl.uniform3f(U.lens,w/h,Math.max(.12,s.agl*.012),Math.min(g.span+12000,3500+Math.max(0,s.y)*5));
      gl.uniform1f(U.clock,time*.001);
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);gl.uniform1i(U.kind,3);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.enable(gl.DEPTH_TEST);gl.uniform1i(U.kind,0);
      for(const m of land){gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,T.indices.length,gl.UNSIGNED_SHORT,0);}
      gl.uniform1i(U.kind,1);gl.bindVertexArray(houses);
      gl.drawElements(gl.TRIANGLES,osm.indices.length,gl.UNSIGNED_INT,0);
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
    <button class="fast">Boost</button><button class="village">Village</button><button class="tour">Road tour</button></nav>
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
      $('.lift').style.display=s.mode==='fly'?'flex':'none';
      $('.fast').textContent=s.mode==='drive'?'Brake':'Boost';
      $('.fast').setAttribute('aria-pressed',String(fast));
      read=0;
    }
    for(const b of d.querySelectorAll('[data-mode]'))b.onclick=()=>{ctl.mode(b.dataset.mode);fast=false;clear();sync();};
    $('.fast').onclick=()=>{fast=!fast;sync();};
    $('.tour').hidden=!g.roads.some(r=>r.name==='Island road');
    $('.tour').onclick=()=>{fast=false;clear();ctl.tour(g.roads);sync();};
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
      const scale=Math.min(devicePixelRatio||1,1.4,1550/Math.max(1,canvas.clientWidth));
      const w=Math.round(canvas.clientWidth*scale),h=Math.round(canvas.clientHeight*scale);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      render(s,time);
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
  root.IslandFlight={open,renderer};
})(typeof self==='object'?self:this,IslandTravel);
