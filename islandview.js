/* Launch pane and island-wide relief viewer. Studio uses the normal engine. */
(function(I,PW,UI){
  'use strict';
  const $=id=>document.getElementById(id), cv=$('pwCanvas');
  const change=patch=>UI.set({island:{...UI.state().island,...patch}});
  const mix=$('pwForest').parentElement,oldParent=mix?.parentElement;
  const home=mix?.nextSibling;
  let last,job,revision=0,displayed,regionalMap;
  function region(p){
    const key=JSON.stringify([p.seed,p.relief,p.forest,{...p.island,x:0,z:0,auto:true}]);
    if(job?.key===key)return job.promise;
    if(job?.worker){job.worker.terminate();job.cancel();}
    const entry=job={key};
    entry.promise=new Promise((resolve,reject)=>{
      entry.cancel=()=>reject(new Error('Settings changed'));
      function fallback(){
        entry.worker?.terminate();entry.worker=null;
        try{resolve(I.generate(p));}catch(e){reject(e);}
      }
      try{
        const w=entry.worker=new Worker('islandworker.js');
        w.onmessage=e=>{w.terminate();entry.worker=null;resolve(e.data);};
        w.onerror=e=>{e.preventDefault();fallback();};
        w.postMessage(p);
      }catch(e){fallback();}
    });
    entry.promise.catch(()=>{if(job===entry)job=null;});
    return entry.promise;
  }
  function sync(p){
    revision++;
    const o=p.island;
    if(oldParent){
      if(o&&mix.parentElement===oldParent)$('isLandscapeOptions').querySelector('.mp-opts').append(mix);
      else if(!o&&mix.parentElement!==oldParent)oldParent.insertBefore(mix,home);
    }
    $('isOptions').hidden=!o;
    // Islands are the only new world the pane makes: the landscape controls stay hidden. A landscape world saved before
    // (picked from the recent list) still opens, with its own settings.
    for(const el of [$('pwForms'),$('pwSize').closest('.mp-opts'),$('pwWaterRow')])el.style.display='none';
    $('pwGo').textContent=o?'OPEN STUDIO SQUARE':'OPEN WORLD';
    cv.style.cursor=o?'crosshair':'';
    if(!o){displayed=null;return;}
    last=o;
    const city=o.city;
    $('isGenerator').value=city?'city':'island';
    for(const id of ['isLandscapeOptions','isMixBox','isAreaNote'])$(id).hidden=!!city;
    $('cityControls').hidden=!city;
    $('isTravel').textContent=city?'Travel city':'Travel island';
    if(window.OzoneShell&&document.querySelector('#ozIslandExplore')){
      const b=$('ozIslandExplore');
      b.textContent=city?'EXPLORE CITY →':'EXPLORE ISLAND →';
      b.title=city?'Explore Atlantic Harbour':'Explore island';
    }
    if(city){
      $('cityPlan').value=o.townSeed;
      $('cityArch').value=city.arch;
      $('cityDensity').value=city.density;
      $('cityFocus').disabled=$('cityExport').disabled=true;
    }
    for(const [id,v] of Object.entries({Type:o.type,Diameter:o.diameter/1000,Coast:o.coast,Forest:o.forestCover,Settlement:o.settlement,Size:p.size}))$('is'+id).value=v;
    $('isTravel').disabled=$('isExplore').disabled=true;
  }
  $('isGenerator').onchange=e=>change({city:e.target.value==='city'?{}:null,auto:true,x:0,z:0});
  const restyle=patch=>change({city:{...UI.state().island.city,...patch}});
  $('cityArch').onchange=e=>restyle({arch:e.target.value});
  $('cityDensity').onchange=e=>restyle({density:e.target.value});
  $('cityPlan').onchange=e=>change({townSeed:e.target.value,auto:true});
  $('cityRoll').onclick=()=>$('isRoll').onclick();
  $('cityStyle').onclick=()=>restyle({arch:1+Math.floor(Math.random()*999999)});
  $('cityFocus').onchange=e=>{
    const c=displayed.g.centres[+e.target.value];
    if(c)change({x:c.x,z:c.z,auto:false});
  };
  $('cityExport').onclick=()=>{
    const {city,centres,buildings,roads}=displayed.g;
    const plan={version:1,coordinates:'Local metres from map centre, x east and z south',settings:UI.state(),...city,centres,buildings,roads};
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(plan)],{type:'application/json'}));
    a.download='Atlantic-Harbour-'+plan.settings.seed+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  for(const [key,name] of Object.entries(I.types))$('isType').add(new Option(name,key));
  for(const [id,k] of Object.entries({Type:'type',Diameter:'diameter',Coast:'coast',Forest:'forestCover',Settlement:'settlement'}))
    $('is'+id).onchange=e=>change({[k]:k==='diameter'?1000*e.target.value:e.target.value,auto:true,x:0,z:0});
  $('isSize').onchange=e=>UI.set({size:+e.target.value});
  // THE BIOME MIX (mixeditor.js): each biome's share of the island as the site makes it, or as set here.
  let natural={};
  const mixEd=window.OzoneMixEditor&&$('isMix')?OzoneMixEditor($('isMix'),{
    biomes:Object.keys(PW.BIOMES).map(id=>({id,name:PW.LABELS[id]||id,rgb:PW.BIOMES[id][0],group:window.PaintBiomes?.BIOMES[id]?.group||''})).sort((a,b)=>{const G=['Forest','Water and wetland','Shore','Open and barren','Agriculture','Desert','Disturbed'];return (G.indexOf(a.group)+1||99)-(G.indexOf(b.group)+1||99);}),
    natural:()=>natural,mix:()=>UI.state().island?.mix||null,
    apply:m=>change({mix:m}),
    note:'Shares are of the land. Each biome keeps to the ground that suits it (farmland on gentle dry ground, wetland in hollows, desert where it is driest), and the site\'s own biome is kept wherever it can be.'}):null;
  $('isHome').onclick=()=>change({auto:true,x:0,z:0});
  $('isRoll').onclick=()=>change({townSeed:1+Math.floor(Math.random()*999999),auto:true,x:0,z:0});
  const zone={residential:'#829583',park:'#39694c',centre:'#996344',port:'#596f82',market:'#a34234',civic:'#6a5577'};
  function raster(g){
    const {n,H,sea,biome,cell}=g,c=document.createElement('canvas');
    c.width=c.height=n;
    const ctx=c.getContext('2d'),im=ctx.createImageData(n,n);
    for(let k=0;k<H.length;k++){
      const depth=Math.min(1,Math.max(0,-H[k]/37));
      const rgb=sea[k]?[35-depth*22,126-depth*78,138-depth*68]:biome[k]?PW.BIOMES[I.names[biome[k]]][0]:[60,132,158];
      const light=biome[k]?Math.max(.5,Math.min(1.65,1.12+(H[k+1]-H[k-1]+H[k+n]-H[k-n])*.8/cell)):1;
      for(let a=0;a<3;a++)im.data[4*k+a]=rgb[a]*light;
      im.data[4*k+3]=255;
    }
    ctx.putImageData(im,0,0);
    ctx.strokeStyle='#68beda';ctx.lineWidth=1.2;ctx.beginPath();
    for(const k of g.streams){const r=g.next[k];ctx.moveTo(k%n,Math.floor(k/n));ctx.lineTo(r%n,Math.floor(r/n));}
    ctx.stroke();
    ctx.translate(n/2,n/2);ctx.scale(1/cell,1/cell);
    if(g.city)for(const b of g.city.blocks){
      ctx.fillStyle=zone[b.district];
      ctx.fillRect(b.west,b.north,b.east-b.west,b.south-b.north);
    }
    for(const road of g.roads){
      ctx.strokeStyle=road.paved?'#ffdf9b':'#cabb95';ctx.lineWidth=Math.max(cell*.8,road.half*2);
      ctx.beginPath();for(const q of road.line)ctx.lineTo(...q);ctx.stroke();
    }
    ctx.fillStyle='#fbf0dd';
    for(const b of g.buildings)ctx.fillRect(b.x-(b.w||10)/2,b.z-(b.depth||10)/2,b.w||10,b.depth||10);
    return c;
  }
  function mapFor(g){
    if(regionalMap?.g!==g)regionalMap={g,map:raster(g)};
    return regionalMap;
  }
  async function openStudioTravel(source,size,camera,isCurrent){
    // The loaded Studio source contains the island seed and square origin.
    // Launcher settings can describe a different island.
    const p=PW.parseSource(source,size);
    if(!p?.island)throw Error('The loaded terrain has no island settings');
    if(!window.IslandFlight)throw Error('Reload OZONE to load the Island Travel controls');
    const g=await region(p);
    if(!isCurrent())return false;
    const [x,z]=I.origin(g,p);
    return IslandFlight.open(g,mapFor(g).map,p,null,{
      ...camera,x:x+camera.x,z:z+camera.z
    });
  }
  async function draw(p){
    const turn=++revision;
    $('pwFacts').textContent='Mapping coast, catchments and settlements…';
    try{
      const g=await region(p);if(turn!==revision)return;
      displayed=mapFor(g);
      const ctx=cv.getContext('2d'),w=cv.width,f=w/g.span;
      ctx.drawImage(displayed.map,0,0,w,w);
      const [x,z]=I.origin(g,p);
      ctx.strokeStyle='#fff';ctx.lineWidth=1.6;
      ctx.strokeRect(w/2+(x-p.size/2)*f,w/2+(z-p.size/2)*f,p.size*f,p.size*f);
      const km=g.span<12000?1:g.span<30000?2:5;
      ctx.fillStyle='white';ctx.fillRect(15,w-18,km*1000*f,2);ctx.font='12px system-ui';ctx.fillText(km+' km',15,w-24);
      $('pwFacts').textContent=g.area.toFixed(1)+' km² mainland · '+Math.round(g.top)+' m peak · '+Object.keys(g.share).length+' communities · '+g.buildings.length+' buildings';
      const all=Object.values(g.share).reduce((a,v)=>a+v,0)||1;
      $('pwLegend').innerHTML=Object.entries(g.share).sort((a,b)=>b[1]-a[1]).slice(0,9).map(([b,v])=>'<span><i style="background:rgb('+PW.BIOMES[b][0]+')"></i>'+(PW.LABELS[b]||b)+' '+(v/all>=.01?Math.round(v/all*100):'<1')+'%</span>').join('');
      if(g.city){
        $('pwFacts').textContent='Atlantic Harbour · '+g.city.blocks.length+' blocks · '+g.buildings.length+' buildings · '+g.roads.filter(r=>r.bridge).length+' bridges';
        $('pwLegend').innerHTML=Object.entries(zone).map(([k,v])=>'<span><i style="background:'+v+'"></i>'+k+'</span>').join('');
        const focus=$('cityFocus');
        focus.textContent='';
        focus.add(new Option('Map selection','-1'));
        g.centres.forEach((c,i)=>focus.add(new Option(c.name,String(i))));
        focus.value=String(g.centres.findIndex(c=>c.x===x&&c.z===z));
        focus.disabled=$('cityExport').disabled=false;
      }
      natural=g.natural||g.share;mixEd?.refresh();
      $('isTravel').disabled=$('isExplore').disabled=false;
    }catch(e){if(turn===revision)$('pwFacts').textContent=e.message;}
  }
  cv.addEventListener('click',e=>{
    if(!UI.state().island||!displayed||$('isExplore').disabled)return;
    const r=cv.getBoundingClientRect(),g=displayed.g,x=((e.clientX-r.left)/r.width-.5)*g.span,z=((e.clientY-r.top)/r.height-.5)*g.span;
    if(!g.biome[I.sampler(g).key(x,z)]){$('pwStatus').textContent='Choose a point on land.';return;}
    change({auto:false,x,z});
  });
  $('isTravel').onclick=()=>IslandFlight.open(displayed.g,displayed.map,UI.state(),change);
  $('isExplore').onclick=()=>explore(displayed.g,displayed.map,UI.state());
  /** Island Travel on the island of settings p, with no pane open first (Home's Resume): its region is made again from its seed. */
  // `start` (optional): where to arrive, in the island's own metres { x, z, yaw, pitch, agl } (extract.js: back to where a Studio square was cut).
  async function travel(p,start){const g=await region(p);const m=mapFor(g);displayed=m;return IslandFlight.open(g,m.map,p,change,start||undefined);}
  window.IslandUI={sync,draw,region,openStudioTravel,travel};
  if(!UI.state().island)UI.set({island:I.settings(),size:1000});
  sync(UI.state());
  draw(UI.state());

  // Render the same regional mesh and land-cover raster from an orbit camera.
  // Only redraw on input. Keep the Studio GL context and camera untouched.
  function explore(g,map,p){
    const d=document.createElement('dialog');
    d.style.cssText='padding:0;background:#102424;color:white;border:1px solid #577;width:94vw;max-width:1280px;border-radius:10px';
    d.innerHTML='<canvas style="width:100%;height:70vh;display:block;touch-action:none"></canvas><div style="display:flex;align-items:center;gap:8px;padding:12px;flex-wrap:wrap"><span style="flex:1;font:13px system-ui">Drag to orbit · 3× relief</span><button class="mp-chip">−</button><button class="mp-chip">+</button><button class="mp-chip">Village</button><button class="mp-chip">Centre square</button><button class="mp-chip">Pan</button><button class="mp-chip">Close</button></div>';
    document.body.append(d);d.showModal();
    const canvas=d.firstChild,gl=canvas.getContext('webgl2',{antialias:true});
    d.onclose=()=>{gl?.getExtension('WEBGL_lose_context')?.loseContext();d.remove();};
    d.querySelector('button:last-child').onclick=()=>d.close();
    if(!gl){d.querySelector('span').textContent='WebGL2 unavailable';return;}
    const program=gl.createProgram();
    function shader(type,src){
      const s=gl.createShader(type);gl.shaderSource(s,'#version 300 es\n'+src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);
    }
    shader(gl.VERTEX_SHADER,`layout(location=0) in vec3 pos;
      uniform vec4 camera; uniform vec4 scale; out vec2 uv; out float elevation;
      void main(){
        uv=pos.xz/scale.z+0.5;elevation=pos.y/scale.z;
        vec2 v=pos.xz-camera.xy;
        float a=camera.z,b=camera.w;
        float x=dot(v,vec2(cos(a),-sin(a))),z=dot(v,vec2(sin(a),cos(a)));
        float y=3.*pos.y-scale.w;
        gl_Position=vec4(x*scale.x,(y*cos(b)-z*sin(b))*scale.y,-(z*cos(b)+y*sin(b))/scale.z,1.);
      }`);
    shader(gl.FRAGMENT_SHADER,`precision highp float;in vec2 uv;uniform sampler2D tex;out vec4 color;
      uniform bool houses;in float elevation;
      void main(){
        if(houses){
          vec3 n=normalize(cross(dFdx(vec3(uv.x,elevation,uv.y)),dFdy(vec3(uv.x,elevation,uv.y))));
          color=vec4(abs(n.y)>.45?vec3(.48,.23,.14):vec3(.96,.91,.76),1.);
        }else color=texture(tex,uv);
      }`);
    gl.linkProgram(program);gl.useProgram(program);
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,map);gl.generateMipmap(gl.TEXTURE_2D);
    const n=g.n,V=new Float32Array(n*n*3),E=new Uint32Array((n-1)**2*6);
    for(let k=0,t=0;k<n*n;k++){
      const i=k%n,j=Math.floor(k/n);
      V[k*3]=i*g.cell-g.span/2;V[k*3+1]=Math.max(g.H[k],g.lake[k]);V[k*3+2]=j*g.cell-g.span/2;
      if(i<n-1&&j<n-1){E[t++]=k;E[t++]=k+1;E[t++]=k+n;E[t++]=k+1;E[t++]=k+n;E[t++]=k+n+1;}
    }
    const land=gl.createVertexArray();gl.bindVertexArray(land);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,V,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,E,gl.STATIC_DRAW);
    const buildings=gl.createVertexArray();gl.bindVertexArray(buildings);
    const mesh=HRDEMOsm.buildMesh(g.buildings,I.sampler(g).ground);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.verts,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,4*mesh.stride,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);gl.clearColor(.05,.19,.265,1);
    let x=0,z=0,a=.14,b=.83,zoom=1,drag=null,village=0;
    let pan=false;
    const sample=I.sampler(g),buttons=d.querySelectorAll('button');
    function render(){
      const w=Math.round(canvas.clientWidth*1.3),h=Math.round(canvas.clientHeight*1.3);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const r=zoom*2.4*Math.min(w,h)/g.span;
      gl.uniform4f(gl.getUniformLocation(program,'camera'),x,z,a,b);
      gl.uniform4f(gl.getUniformLocation(program,'scale'),r/w,r/h,g.span,3*Math.max(0,sample.ground(x,z)));
      const houses=gl.getUniformLocation(program,'houses');
      gl.bindVertexArray(land);gl.uniform1i(houses,0);gl.drawElements(gl.TRIANGLES,E.length,gl.UNSIGNED_INT,0);
      gl.bindVertexArray(buildings);gl.uniform1i(houses,1);gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_INT,0);
      buttons[3].disabled=!g.biome[sample.key(x,z)];
    }
    buttons[0].onclick=()=>{zoom=Math.max(.65,zoom/1.6);render();};
    buttons[1].onclick=()=>{zoom=Math.min(20,zoom*1.6);render();};
    buttons[2].disabled=!g.centres.length;
    buttons[2].onclick=()=>{({x,z}=g.centres[village++%g.centres.length]);zoom=7;render();};
    buttons[3].onclick=()=>{change({x,z,auto:false});d.close();};
    buttons[4].onclick=()=>{pan=!pan;buttons[4].textContent=pan?'Orbit':'Pan';d.querySelector('span').textContent=(pan?'Drag to pan':'Drag to orbit')+' · 3× relief';};
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e;};
    canvas.onlostpointercapture=()=>{drag=null;};
    canvas.onpointermove=e=>{
      if(!drag)return;
      const dx=e.clientX-drag.clientX,dy=e.clientY-drag.clientY;drag=e;
      if(e.shiftKey||pan){
        const s=g.span/(1.2*zoom*Math.min(canvas.clientWidth,canvas.clientHeight));
        x-=s*(dx*Math.cos(a)+dy*Math.sin(a)/Math.sin(b));z-=s*(-dx*Math.sin(a)+dy*Math.cos(a)/Math.sin(b));
      }else{a+=dx*.008;b=Math.max(.14,Math.min(1.55,b+dy*.008));}
      render();
    };
    render();
  }
})(OzoneIsland,OzoneProcWorld,OzoneProcUI);
