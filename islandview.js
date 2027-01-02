/* Launch pane and island-wide relief viewer. Studio uses the normal engine. */
(function(I,PW,UI){
  'use strict';
  const $=id=>document.getElementById(id), cv=$('pwCanvas');
  const change=patch=>UI.set({island:{...UI.state().island,...patch}});
  const mix=$('pwForest').parentElement,oldParent=mix?.parentElement;
  const home=mix?.nextSibling;
  let last,job,revision=0,displayed,regionalMap;
  // One worker kept between jobs (1.98): an island or city on a Terrain Lab landscape makes that landscape once, in the
  // worker, and every change after it reuses it. A job still running when the settings change is stopped with its worker.
  let pool=null;const worker=()=>pool||(pool=new Worker('islandworker.js'));
  const drop=w=>{if(!w)return;w.terminate();if(pool===w)pool=null;};
  function region(p){
    const key=JSON.stringify([p.seed,p.relief,p.forest,{...p.island,x:0,z:0,auto:true}]);
    if(job?.key===key)return job.promise;
    if(job?.worker){drop(job.worker);job.cancel();}
    const entry=job={key};
    entry.promise=new Promise((resolve,reject)=>{
      entry.cancel=()=>reject(new Error('Settings changed'));
      function fallback(){
        drop(entry.worker);entry.worker=null;
        try{resolve(I.generate(p));}catch(e){reject(e);}
      }
      try{
        const w=entry.worker=worker();
        w.onmessage=e=>{entry.worker=null;resolve(e.data);};
        w.onerror=e=>{e.preventDefault();fallback();};
        w.postMessage(p);
      }catch(e){fallback();}
    });
    entry.promise.catch(()=>{if(job===entry)job=null;});
    return entry.promise;
  }
  $('isLabOff')?.addEventListener('click',()=>{const o=UI.state().island;if(!o)return;const {lab,...rest}=o;UI.set({island:I.settings({...rest,g:2,erosion:rest.city?rest.erosion:I.EROSION_DEFAULT})});});
  /* A MADE COAST (4.15): the ground from a Coastal Lab coast (island.js `shore`), chosen here by its kind, or brought from the lab. */
  const CO=()=>window.OzoneCoast,shoreBox=$('isShore');
  function shoreReady(){ // once coast.js is there: it is read after this script
    if(!shoreBox||!CO()||shoreBox.options.length>1)return;
    for(const k of CO().PRESET_IDS)shoreBox.add(new Option(CO().PRESETS[k].name,k));
    const put=code=>{const {shore,lab,...rest}=UI.state().island||I.NEW;UI.set({island:I.settings({...rest,...(code?{shore:code}:{g:2}),auto:true,x:0,z:0})});};
    shoreBox.onchange=()=>put(shoreBox.value?CO().drawn(1+Math.floor(Math.random()*99998),[shoreBox.value]):'');
    $('isShoreNext').onclick=()=>put(CO().drawn(1+Math.floor(Math.random()*99998),[CO().decode(UI.state().island.shore).preset]));
    $('isShoreLab').onclick=()=>{const L=window.OzoneCoastLab,s=CO().decode(UI.state().island.shore);if(!L||!s)return;$('mapPicker').hidden=true;L.open({settings:s,back:()=>{$('mapPicker').hidden=false;}});};
  }
  function syncShore(o){if(!shoreBox||!CO())return;shoreReady();const s=o.shore?CO().decode(o.shore):null;shoreBox.value=s?s.preset:'';$('isShoreNext').hidden=$('isShoreLab').hidden=!s;}
  /* TERRAIN (1.99): a new island's ground is a Terrain Lab landscape (island.js labPreset). The section shows the type's
   * terrain settings with this island's changes (`tune`), and opens the whole landscape in the lab. */
  const TG=()=>window.OzoneTerrainGen;
  const tuneEls=()=>$('isTerrain')?.querySelectorAll?Array.from($('isTerrain').querySelectorAll('[data-tune]')):[];
  for(const el of tuneEls())el.onchange=e=>{const o=UI.state().island;if(!o)return;const k=e.target.dataset.tune,v=k==='cover'?e.target.value:+e.target.value;
    const tune={...(o.tune||{}),[k]:v};if(tune[k]===I.PRESETS[o.type][k])delete tune[k];change({tune:Object.keys(tune).length?tune:null,auto:true,x:0,z:0});};
  $('isTuneReset')&&($('isTuneReset').onclick=()=>change({tune:null,auto:true,x:0,z:0}));
  $('isTerrainOn')&&($('isTerrainOn').onclick=()=>change({g:2,auto:true,x:0,z:0}));
  $('isTuneLab')&&($('isTuneLab').onclick=()=>{const TL=window.OzoneTerrainLab,p=UI.state(),o=p.island;if(!TL||!o)return;
    const s=I.labPreset(I.settings(o),p.seed,p.relief);$('mapPicker').hidden=true;TL.open({settings:s,back:()=>{$('mapPicker').hidden=false;}});});
  function syncTerrain(o){
    const box=$('isTerrain');if(!box||!$('isTerrainOpts'))return;const v2=o.g===2&&!o.lab;box.hidden=!!o.city||!!o.lab||!!o.shore;
    $('isTerrainOpts').hidden=!v2;$('isTerrainOld').hidden=v2;$('isTerrainSub').textContent=v2?'— the Terrain Lab settings this island is made from':'— this island keeps its own terrain';
    if(v2){const P={...I.PRESETS[o.type],...(o.tune||{})},G=TG();
      for(const el of tuneEls()){if(el.tagName==='SELECT'&&!el.options.length&&G)for(const c of G.COVERS)el.add(new Option(G.COVER_LABEL[c]||c,c));el.value=P[el.dataset.tune];}}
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
    if(!o){displayed=null;vibeDial?.sync(null);return;}
    last=o;
    const city=o.city;
    $('isGenerator').value=city?'city':'island';
    // A Terrain Lab landscape as the ground (island.js `lab`): said, and undone with one button.
    { const G=window.OzoneTerrainGen,ls=o.lab&&G?G.decode(o.lab):null;$('isLab').hidden=$('isLabOff').hidden=!ls;
      if(ls)$('isLab').textContent=city?`Hills from a Terrain Lab landscape · seed ${ls.seed} · ${ls.extent} km`:`Terrain: a Terrain Lab landscape · seed ${ls.seed} · ${ls.extent} km across — its size and relief replace the island’s own`; }
    for(const id of ['isLandscapeOptions','isMixBox','isAreaNote'])$(id).hidden=!!city;
    syncTerrain(o);syncShore(o);
    $('cityControls').hidden=!city;vibeDial?.sync(city);
    $('isTravel').textContent=city?'Travel city':'Travel island';
    if(window.OzoneShell&&document.querySelector('#ozIslandExplore')){
      const b=$('ozIslandExplore');
      b.textContent=city?'EXPLORE CITY →':'EXPLORE ISLAND →';
      b.title=city?'Explore '+(city.v===2?City?.PRESETS[city.preset]?.name||'the city':'Atlantic Harbour'):'Explore island';
    }
    if(city){
      $('cityPlan').value=o.townSeed;
      $('cityArch').value=city.arch;
      $('cityDensity').value=city.density;
      $('cityFocus').disabled=$('cityExport').disabled=true;
      syncCity(city);
    }
    for(const [id,v] of Object.entries({Type:o.type,Diameter:o.diameter/1000,Coast:o.coast,Forest:o.forestCover,Erosion:o.erosion,Gully:o.gully||0,Peat:o.peat||0,Settlement:o.settlement,Size:p.size}))$('is'+id).value=v;
    $('isTravel').disabled=$('isExplore').disabled=true;
  }
  $('isGenerator').onchange=e=>change({city:e.target.value==='city'?{preset:'harbour'}:null,auto:true,x:0,z:0,g:2,gully:UI.state().island?.gully||I.GULLY_DEFAULT,peat:UI.state().island?.peat||I.PEAT_DEFAULT,...(e.target.value==='city'?{}:{erosion:UI.state().island?.erosion||I.EROSION_DEFAULT})});
  /* CITY CREATOR 2.0: a starting city (one of six, Custom, or the classic Atlantic Harbour of 1.89) and six panels of
   * settings drawn from city.js FIELDS. A change to any setting makes the city Custom and keeps every other value. */
  const City=window.OzoneCity,CLASSIC='classic';
  let picking=false;
  const PANELS=[
    ['Geography and placement',[['setting','Setting'],['pop','Population',{step:500}],['extent','Urban extent (km², 0 = from population)',{scale:10,step:.5}],['orient','Facing the water (°, 360 = any)',{step:5}],
      ['centres','Settlement pattern'],['slope','Steepest buildable slope (%)'],['setback','Shore setback (m)'],['relief','Relief (%)'],['wetlands','Keep off wetlands',{check:1}],['flood','Keep off floodplains',{check:1}],['place','Centre placed on the map',{check:1}]],
      'Auto placement finds gentle, dry ground near the water; tick the last box and tap the map to choose the centre yourself.'],
    ['Street morphology',[['pattern','Street pattern'],['regularity','Grid regularity (%)'],['curvature','Curvature (%)'],['blockL','Block length (m)',{step:5}],['blockW','Block width (m)',{step:5}],['conform','Terrain conformity (%)'],
      ['hierarchy','Road hierarchy (%)'],['connect','Connectivity (%)'],['culdesac','Cul-de-sacs (%)'],['bridges','Bridges (%)']]],
    ['Historical development',[['founded','Founded']],'The city grows outward through each period from its founding: pre-1800 lanes, Victorian grids, streetcar suburbs, post-war curves, infill and new towers. A Hybrid historical street pattern lays out each period in its own way.'],
    ['Land use and density',[['downtown','Downtown intensity (%)'],['height','Tallest building (m)',{step:2}],['resid','Residential density (%)'],['industry','Industry and port (%)'],['civic','Civic sites (%)'],['waterfront','Working waterfront (%)'],
      ['parks','Parkland (%)'],['canopy','Tree canopy (%)'],['vacant','Vacant land (%)'],['agri','Farmland fringe (%)'],['sprawl','Sprawl (%)']]],
    ['Architectural character',[['style','Style'],['massing','Building shape: corners, terraces, courts (%)'],['arch','Architecture seed',{number:1}],['density','Lot density (%)',{number:1}]]],
    ['Urban activity',[['pedestrians','Pedestrians (%)'],['traffic','Traffic (%)'],['transit','Public transit (%)'],['parking','Parking (%)'],['commerce','Commercial activity (%)'],['lighting','Street lighting (%)'],['rhythm','Follows the time of day',{check:1}]],
      'Seen in Travel: cars, buses and trams on the streets, people on the sidewalks, parked cars and car parks, street lamps. With the time of day on, the morning and evening rush come and go and the city lights up after dark (choose a sky look or set the Studio hour). These settings leave the streets and buildings as they are.'],
    ['People and street furniture',[['manner','Most people here are'],['furniture','Street furniture (%)'],['gardens','Gardens, for show and for the table (%)'],['wear','Litter, graffiti and empty buildings (%)'],['mayhem','Mayhem: how far things fly, and odd wildlife (%)'],['works','Power lines, substation, power plant and lagoons',{check:1}]],
      'On foot, go up to someone and press E (or tap Talk). Litter, graffiti and empty buildings brings the camps and those sleeping outdoors with it; at 0 there are none. Every city has all kinds of people; this sets which kind most of them are, or leaves it to chance.']];
  // Settings that change only what the city looks like or what goes on in it, not its streets and lots: they keep the
  // preset's name and the chosen square.
  const ACTIVITY=new Set(['pedestrians','traffic','transit','parking','commerce','lighting','rhythm','furniture','gardens','works','manner','wear','mayhem']);
  const LABELS={setting:City?.SETTING_LABEL,pattern:City?.PATTERN_LABEL,centres:City?.CENTRE_LABEL,style:City?.STYLE_LABEL,manner:City?.MANNER_LABEL,founded:Object.fromEntries((City?.PERIODS||[]).map((p,i)=>[i,p.name]))};
  function buildPanels(){
    const box=$('cityPanels');if(!box||!City||box.childElementCount)return;
    const sel=$('cityPreset');
    for(const id of City.PRESET_IDS)sel.add(new Option(id==='custom'?'Custom':City.PRESETS[id].name,id));
    sel.add(new Option('Classic Atlantic Harbour (4 km, 1.89)',CLASSIC));
    sel.onchange=e=>{const v=e.target.value,c=UI.state().island.city||{};
      let next=v===CLASSIC?{arch:c.arch,density:c.density}:v==='custom'?{...c,v:2,preset:'custom'}:City.preset(v,c);
      if(c.v===2&&next.v===2&&v!=='custom')next={...next,...City.vibe(c.mayhem,next)}; // the dial stays where it was turned to
      change({city:next,auto:true,x:0,z:0});};
    PANELS.forEach(([title,rows,note],i)=>{
      const d=document.createElement('details');if(i<2)d.open=true;
      d.innerHTML='<summary>'+(i+1)+' · '+title+'</summary>';
      for(const [key,label,opt={}] of rows)d.append(settingRow(key,label,opt,v=>{
          const c=UI.state().island.city;
          if(key==='place'&&v){picking=true;$('pwStatus').textContent='Tap the map where the city centre should be.';return;}
          const restyleOnly=key==='arch'||key==='density'||ACTIVITY.has(key);
          change({city:{...c,[key]:v,preset:restyleOnly?c.preset:'custom'},...(restyleOnly?{}:{auto:true,x:0,z:0})});
      }));
      if(note){const p=document.createElement('p');p.className='mp-note';p.textContent=note;d.append(p);}
      box.append(d);
    });
  }
  /* THE DIAL ON THE MAP (2.5): Normal to Unhinged (city.js vibe). Turned by dragging round it, or with the arrow keys; the city is
   * made again when it is let go. */
  const vibeDial=(()=>{
    const box=$('cityVibe');if(!box||!City?.vibe||!box.append||!document.createElementNS)return null;
    const A=n=>(-135+2.7*n)*Math.PI/180,at=(n,r)=>[60+r*Math.sin(A(n)),58-r*Math.cos(A(n))].map(v=>v.toFixed(2)).join(' ');
    const hue=n=>`hsl(${Math.round(120-n*1.35+(n>89?360:0))} 72% 62%)`,arcs=[];
    for(let n=0;n<100;n+=4)arcs.push(`<path data-n="${n}" d="M${at(n+.5,47)}A47 47 0 0 1 ${at(n+3.5,47)}" stroke="${hue(n)}"/>`);
    box.className='vibe';
    box.innerHTML=`<svg viewBox="0 0 120 105" role="slider" tabindex="0" aria-label="How unhinged the city is" aria-valuemin="0" aria-valuemax="100"><g fill="none" stroke-width="8">${arcs.join('')}</g><circle cx="60" cy="58" r="36" fill="#1d332f" stroke="#86b9a388"/><path class="v-hand" stroke-width="6" stroke-linecap="round"/></svg><div class="v-ends"><span>Normal</span><span>Unhinged</span></div><b></b><small></small>`;
    const svg=box.querySelector('svg'),hand=box.querySelector('.v-hand');let n=0,held=false,was=0;
    const show=(v,own)=>{
      n=Math.max(0,Math.min(100,Math.round(v)));const name=City.vibeOf({mayhem:n}).name;
      hand.setAttribute('d',`M${at(n,16)}L${at(n,31)}`);hand.setAttribute('stroke',hue(n));
      for(const p of box.querySelectorAll('[data-n]'))p.style.opacity=+p.dataset.n<n?1:.2;
      svg.setAttribute('aria-valuenow',n);svg.setAttribute('aria-valuetext',name);box.querySelector('b').textContent=name;box.querySelector('small').textContent=own?'with your own changes':'';
    };
    const set=()=>{const c=UI.state().island?.city;if(c?.v===2)change({city:{...c,...City.vibe(n,c)}});};
    // The gap at the foot belongs to whichever end is nearer, and a drag never jumps across it.
    const turn=e=>{const r=svg.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*120-60,y=(e.clientY-r.top)/r.height*105-58;if(Math.hypot(x,y)<5)return;
      const v=Math.max(0,Math.min(100,(Math.atan2(x,-y)*180/Math.PI+135)/2.7));show(e.type==='pointermove'&&Math.abs(v-n)>55?(n>50?100:0):v);};
    svg.addEventListener('pointerdown',e=>{held=true;was=n;box.classList.add('on');svg.setPointerCapture(e.pointerId);turn(e);});
    svg.addEventListener('pointermove',e=>{if(held)turn(e);});
    const drop=()=>{if(!held)return;held=false;box.classList.remove('on');if(n!==was)set();};
    svg.addEventListener('pointerup',drop);svg.addEventListener('pointercancel',drop);
    svg.addEventListener('keydown',e=>{const d={ArrowRight:5,ArrowUp:5,ArrowLeft:-5,ArrowDown:-5,PageUp:20,PageDown:-20,Home:-100,End:100}[e.key];if(!d)return;e.preventDefault();e.stopPropagation();const o=n;show(n+d);if(n!==o)set();});
    return {sync(c){box.hidden=c?.v!==2;if(!box.hidden&&!held){const v=City.vibeOf(c);show(v.n,v.own);}}};
  })();
  /** One setting of city.js FIELDS as a labelled control; set(value) is called when it is changed. */
  function settingRow(key,label,opt,set){
        const f=City.FIELDS.find(f=>f[0]===key),row=document.createElement('label');row.className='cc-row';
        const list=Array.isArray(f[2])?f[2]:key==='founded'?[0,1,2,3,4,5]:null;
        let input;
        if(list){input=document.createElement('select');for(const v of list)input.add(new Option(LABELS[key]?.[v]||v,v));row.append(label,input);}
        else if(opt.check){input=document.createElement('input');input.type='checkbox';row.append(label,input);}
        else if(opt.number){input=document.createElement('input');input.type='number';input.min=f[2];input.max=f[3];row.append(label,input);}
        else{input=document.createElement('input');input.type='range';input.min=f[2]/(opt.scale||1);input.max=f[3]/(opt.scale||1);input.step=opt.step||1;const out=document.createElement('output');row.append(label,out,input);input.oninput=()=>{out.textContent=input.value;};}
        input.dataset.key=key;input.dataset.scale=opt.scale||1;
        input.onchange=()=>set(input.type==='checkbox'?+input.checked:list&&key!=='founded'?input.value:Math.round(+input.value*(opt.scale||1)));
        return row;
  }
  function fillRows(box,city){
    for(const el of box.querySelectorAll('[data-key]')){
      const k=el.dataset.key,val=city[k];
      if(el.type==='checkbox')el.checked=!!val;
      else if(el.type==='range'){el.value=val/(+el.dataset.scale);el.previousSibling.textContent=el.value;}
      else el.value=val;
    }
  }
  /* THE CITY'S SETTINGS FROM INSIDE IT (2.3): islandflight.js shows these in its own panel. Look keeps the streets; the last group
   * lays them out anew. remake() generates the city again with what was changed and arrives in it where the visitor stood. */
  const SCENE=[
    ['Look',[['style','Architectural style'],['massing','Building shape: corners, terraces, courts (%)'],['height','Tallest building (m)',{step:2}],['arch','Architecture seed',{number:1}],['canopy','Tree canopy (%)'],['parks','Parkland (%)'],['furniture','Street furniture (%)'],['wear','Litter, graffiti and empty buildings (%)'],['works','Power lines, power plant and lagoons',{check:1}]]],
    ['People and traffic',[['manner','Most people here are'],['mayhem','Mayhem: how far things fly, and odd wildlife (%)'],...PANELS[5][1]]],
    ['Layout (new streets)',[['pattern','Street pattern'],['pop','Population',{step:500}],['downtown','Downtown intensity (%)'],['resid','Residential density (%)'],['industry','Industry and port (%)'],['founded','Founded'],['setting','Setting']]]];
  function scenePanel(box,city,changed){
    const patch={};
    SCENE.forEach(([title,rows],i)=>{const d=document.createElement('details');d.open=i<2;d.innerHTML='<summary>'+title+'</summary>';
      for(const [key,label,opt={}] of rows)d.append(settingRow(key,label,opt,v=>{if(v===city[key])delete patch[key];else patch[key]=v;changed(patch);}));box.append(d);});
    fillRows(box,city);
    return {patch,reset(){for(const k in patch)delete patch[k];fillRows(box,city);changed(patch);}};
  }
  async function remake(p,patch,again,onSelect){
    const was=City.normalize2(p.island.city),own=Object.keys(patch).every(k=>k==='arch'||ACTIVITY.has(k));
    const city=City.normalize2({...was,...patch,preset:own?was.preset:'custom'}),q={...p,island:{...p.island,city}},g=await region(q);
    return ()=>{const m=mapFor(g);if(onSelect){UI.set({island:{...UI.state().island,city}});displayed=m;}return IslandFlight.open(g,m.map,q,onSelect,{again});};
  }
  function syncCity(city){
    buildPanels();
    const v2=city.v===2;
    $('cityPreset').value=v2?city.preset:CLASSIC;
    $('cityPanels').hidden=!v2;
    for(const id of ['cityArch','cityDensity'])$(id).closest('label').hidden=v2;
    const pre=v2&&City.PRESETS[city.preset];
    $('cityPresetNote').textContent=pre?'Population '+pre.pop.toLocaleString()+' · after '+pre.after+' (a procedural interpretation, not a map)':v2?'Your own settings':'The 1.89 harbour town, kept as it was.';
    if(v2)fillRows($('cityPanels'),city);
    $('cityNote').textContent=v2?Math.round(City.extentOf(city)*10)/10+' km² urban area · Select a place or tap the map to put the Studio square there. A new architecture seed keeps the same streets.':'4 × 4 km · Select a district or tap the map to place the Studio square. Restyling keeps the same lots.';
  }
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
    const {mask,zones,activity,...rest}=city;
    // Street lamps and parked cars as plain lists: [x, z, heading] and [x, z, heading, variant], one after another.
    const flat=a=>Array.from(a,v=>+v.toFixed(3));
    const life=activity&&{...activity,lamps:flat(activity.lamps),parked:flat(activity.parked)};
    const plan={version:city.v===2?2:1,coordinates:'Local metres from map centre, x east and z south',settings:UI.state(),...rest,...(life?{activity:life}:{}),centres,buildings,roads};
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(plan)],{type:'application/json'}));
    a.download=(city.v===2?city.name.replace(/\W+/g,'-'):'Atlantic-Harbour')+'-'+plan.settings.seed+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  for(const [key,name] of Object.entries(I.types))$('isType').add(new Option(name,key));
  for(const [id,k] of Object.entries({Type:'type',Diameter:'diameter',Coast:'coast',Forest:'forestCover',Erosion:'erosion',Gully:'gully',Peat:'peat',Settlement:'settlement'}))
    $('is'+id).onchange=e=>change({[k]:k==='diameter'?1000*e.target.value:e.target.value,auto:true,x:0,z:0});
  $('isSize').onchange=e=>UI.set({size:+e.target.value});
  // THE BIOME MIX (mixeditor.js): each biome's share of the island as the site makes it, or as set here.
  let natural={};
  const mixEd=window.OzoneMixEditor&&$('isMix')?OzoneMixEditor($('isMix'),{
    biomes:Object.keys(PW.BIOMES).map(id=>({id,name:PW.LABELS[id]||id,rgb:PW.BIOMES[id][0],group:window.PaintBiomes?.BIOMES[id]?.group||''})).sort((a,b)=>{const G=['Forest','Water and wetland','Shore','Open and barren','Agriculture','Desert','Disturbed'];return (G.indexOf(a.group)+1||99)-(G.indexOf(b.group)+1||99);}),
    natural:()=>natural,mix:()=>UI.state().island?.mix||null,
    apply:m=>change({mix:m}),
    note:'Shares are of the land. Each biome keeps to the terrain that suits it (farmland on gentle dry ground, wetland in hollows, desert where it is driest), and the site\'s own biome is kept wherever it can be.'}):null;
  $('isHome').onclick=()=>change({auto:true,x:0,z:0});
  $('isRoll').onclick=()=>change({townSeed:1+Math.floor(Math.random()*999999),auto:true,x:0,z:0});
  const zone={residential:'#829583',park:'#39694c',centre:'#996344',port:'#596f82',market:'#a34234',civic:'#6a5577',industrial:'#5d5f6e',vacant:'#9b9468'};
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
    // City 2.0: its land-use grid, a little transparent over the ground.
    if(g.city?.zones){
      const {G,gc,zones,districts}=g.city;ctx.globalAlpha=.55;
      for(let k=0;k<G*G;k++){const d=districts[zones[k]];if(!d||!zone[d])continue;ctx.fillStyle=zone[d];ctx.fillRect((k%G)*gc-g.span/2,Math.floor(k/G)*gc-g.span/2,gc+.6,gc+.6);}
      ctx.globalAlpha=1;
    }
    for(const road of g.roads){
      ctx.strokeStyle=road.paved?'#ffdf9b':'#cabb95';ctx.lineWidth=Math.max(cell*.8,road.half*2);
      ctx.beginPath();for(const q of road.line)ctx.lineTo(...q);ctx.stroke();
    }
    ctx.fillStyle='#fbf0dd';
    for(const b of g.buildings){
      if(b.angle!==undefined){ctx.beginPath();for(const q of b.rings[0])ctx.lineTo(...q);ctx.fill();continue;}
      ctx.fillRect(b.x-(b.w||10)/2,b.z-(b.depth||10)/2,b.w||10,b.depth||10);
    }
    // City 2.0's bus and tram lines, in their own colours, with a dot at each stop.
    for(const r of g.city?.activity?.routes||[]){
      ctx.strokeStyle=r.colour;ctx.lineWidth=Math.max(cell*.5,4);ctx.globalAlpha=.85;
      ctx.beginPath();for(const q of r.line)ctx.lineTo(...q);ctx.stroke();ctx.globalAlpha=1;
    }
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
        const st=g.city.stats;
        $('pwFacts').textContent=g.city.v===2?g.city.name+' · '+st.population.toLocaleString()+' people · '+st.extent+' km² · '+st.streets+' km of streets · '+st.bridges+' bridges · '+st.buildings.toLocaleString()+' buildings'+(g.city.activity?.routes.length?' · '+g.city.activity.routes.length+' transit lines':''):
          'Atlantic Harbour · '+g.city.blocks.length+' blocks · '+g.buildings.length+' buildings · '+g.roads.filter(r=>r.bridge).length+' bridges';
        $('pwLegend').innerHTML=Object.entries(zone).filter(([k])=>g.city.v===2||!['industrial','vacant'].includes(k)).map(([k,v])=>'<span><i style="background:'+v+'"></i>'+k+'</span>').join('');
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
    if(picking){picking=false;$('pwStatus').textContent='';const c=UI.state().island.city;
      change({city:{...c,preset:'custom',place:1,px:Math.round(x+50000),pz:Math.round(z+50000)},auto:true,x:0,z:0});return;}
    change({auto:false,x,z});
  });
  $('isTravel').onclick=()=>IslandFlight.open(displayed.g,displayed.map,UI.state(),change);
  $('isExplore').onclick=()=>explore(displayed.g,displayed.map,UI.state());
  /** Island Travel on the island of settings p, with no pane open first (Home's Resume): its region is made again from its seed. */
  // `start` (optional): where to arrive, in the island's own metres { x, z, yaw, pitch, agl } (extract.js: back to where a Studio square was cut).
  async function travel(p,start){const g=await region(p);const m=mapFor(g);displayed=m;return IslandFlight.open(g,m.map,p,change,start||undefined);}
  window.IslandUI={sync,draw,region,openStudioTravel,travel,scenePanel,remake};
  if(!UI.state().island)UI.set({island:I.settings({...I.NEW}),size:1000});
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
