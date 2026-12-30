/* Browser script order and project lifecycle, using stand-ins for DOM and GPU. */
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('Island picker, paint, new project and reopen; islands are the only new world',async()=>{
  const controls={},storage=new Map(),html=read('index.html');
  const el=id=>{
    assert.ok(html.includes('id="'+id+'"'),id);
    return controls[id]??={dataset:{},style:{},options:[{}],children:[],classList:{add(){},remove(){}},
      closest(){return {style:{}};},add(){},append(){},querySelectorAll(){return [];},addEventListener(type,cb){this['on'+type]=cb;},
      setAttribute(){},getContext(){return ctx;},width:384,height:384};
  };
  const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(t,k)=>t[k]||(()=>{})});
  let list=[],active,info;
  const c={console,Event,CustomEvent:Event,Option:class{},MutationObserver:class{observe(){}},
    setTimeout,clearTimeout,dispatchEvent(){},document:{getElementById:el,querySelector:()=>({style:{}}),createElement:()=>el('pwCanvas')},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    TerrainExplorer:{N:257,applyDEM:(h,x,z,o)=>{info=o;},showToast(){}},PAINT:{n:256},
    HRDEMMapLoader:{areas:{read:()=>list,write:l=>{list=l;},active:id=>id?active=id:active,render(){}}}};
  c.window=c.self=c;vm.createContext(c);
  for(const f of ['hydrology.js','procworld.js','procworldui.js','city.js','erosion.js','terraingen.js','island.js','islandview.js'])vm.runInContext(read(f),c,{filename:f});
  const ui=c.OzoneProcUI;ui.show('proc');ui.set({seed:4211});assert.ok(ui.state().island,'a new world is an island');
  await c.IslandUI.draw(ui.state());assert.match(el('pwFacts').textContent,/mainland/);
  await el('pwGo').onclick();
  assert.equal(list.length,1);assert.equal(list[0].veg,'communities');assert.ok(info.proc.buildings.length);
  assert.ok(info.hgrid.mappedWater);assert.ok(c.PAINT.incoming.grid.some(Boolean));
  const src=info.source;
  assert.equal(c.OzoneProcWorld.sourceId(c.OzoneProcWorld.parseSource(src,1000)),src);
  info=null;await ui.select(list[0],true);assert.equal(info.source,src);assert.equal(list.length,1);
  assert.ok(!html.includes('id="isLandscape"')&&!html.includes('id="pwPresets"'),'no Landscape switch or landform presets');
  ui.set({landform:'lakes'});assert.ok(ui.state().island,'still an island');
  el('isGenerator').onchange({target:{value:'city'}});
  await c.IslandUI.draw(ui.state());
  assert.match(el('pwFacts').textContent,/Atlantic Harbour/);
  await el('pwGo').onclick();
  const citySource=info.source;
  assert.match(citySource,/:c2-/,'a new city is a City Creator 2.0 city');
  assert.ok(info.proc.buildings.some(b=>b.source==='City'));
  assert.ok(info.proc.roads.some(r=>r.bridge));
  const project=list.find(a=>a.proc.island.city);
  assert.equal(c.OzoneProcWorld.sourceId(c.OzoneProcWorld.parseSource(citySource,1000)),citySource);
  info=null;await ui.select(project,true);assert.equal(info.source,citySource);
  // The classic Atlantic Harbour of 1.89 is still offered, with its own source id.
  el('cityPreset').onchange({target:{value:'classic'}});
  assert.ok(!ui.state().island.city.v);
  await c.IslandUI.draw(ui.state());await el('pwGo').onclick();
  assert.match(info.source,/:c1-/);
  el('pwPane').hidden=true;
});

test('Studio Fly opens the saved island with live controls beyond the editing square',async()=>{
  const picker={},elements={},windowEvents={};
  let drawFrame,dialog,eye,sea;
  const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(t,k)=>t[k]||(()=>{})});
  const gl=new Proxy({getUniformLocation:(_,k)=>k,getExtension:()=>null,drawingBufferWidth:800,drawingBufferHeight:600,
    uniform4fv:(k,v)=>{if(k==='uSea')sea=v;},
    uniform3f:(k,x,y,z)=>{if(k==='eye')eye=[x,y,z];}},
  {get:(t,k)=>t[k]||(()=>true)});
  const node=(table,k)=>table[k]??={
    dataset:{},style:{},classList:{add(){},remove(){},toggle(){}},options:[{}],children:[],width:384,height:384,clientWidth:800,clientHeight:600,
    add(){},closest(){return {style:{}};},setAttribute(name,value){this[name]=value;},focus(){},
    addEventListener(name,callback){this[name]=callback;},
    getContext(type){return type==='webgl2'?gl:ctx;},
    querySelector(){return {append(){}};},querySelectorAll(){return [];}
  };
  const c={console,Event,CustomEvent:Event,AbortController,MutationObserver:class{observe(){}},devicePixelRatio:1,Option:class{},
    setTimeout:()=>0,clearTimeout(){},dispatchEvent(){},
    requestAnimationFrame:callback=>{drawFrame=callback;return 1;},cancelAnimationFrame(){},
    addEventListener:(name,fn)=>{windowEvents[name]=fn;},
    document:{getElementById:k=>node(picker,k),querySelector:()=>({style:{}}),
      body:{append(){}},addEventListener(){},
      createElement(tag){
        if(tag!=='dialog')return {getContext:()=>ctx};
        return dialog={classList:{add(){},remove(){},toggle(){}},querySelector:k=>node(elements,k),querySelectorAll:()=>[],remove(){},
          showModal(){this.open=true;},close(){this.open=false;this.onclose();}};
      }},
    localStorage:{getItem:()=>null,setItem(){}},
    HRDEMOsm:require('../osm'),
    OzoneMidground:require('../midground')
  };
  c.window=c.self=c;vm.createContext(c);
  for(const f of ['controls.js','bookmarks.js','gamepad.js','hydrology.js','procworld.js','procworldui.js','city.js','erosion.js','terraingen.js','island.js','islandtravel.js','marine.js','rockgen.js','atmosphere.js','islandflight.js','islandview.js'])
    vm.runInContext(read(f),c,{filename:f});
  // Use a loaded square with an offset, while the launcher shows another island.
  const p={seed:4211,size:1000,island:c.OzoneIsland.settings({auto:false,x:2700,z:4800})};
  const source=c.OzoneProcWorld.sourceId(p);
  assert.notEqual(c.OzoneProcWorld.sourceId(c.OzoneProcUI.state()),source);
  // Run the production Studio command with stand-ins for unrelated Studio state.
  const app=read('app.js');
  const start=app.indexOf('let islandTravelRequest=0;'),end=app.indexOf('function setMode(mode)',start);
  assert.ok(start>=0&&end>start);
  c.S={source,width:1000,demInput:{},mode:'walk',camera:{x:80,z:120,y:40,yaw:0,pitch:0},keys:new Set()};
  c.heightAt=()=>20;c.showToast=message=>{c.toast=message;};
  c.setMode=mode=>{c.localMode=mode;};
  vm.runInContext(app.slice(start,end),c,{filename:'app.js (Studio navigation)'});
  c.navigateStudio('fly');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(c.IslandFlight.active,true,c.toast);
  assert.equal(elements['.close'].textContent,'Back to Studio');
  assert.equal(elements['.flight-settings'].hidden,false);
  assert.equal(elements['.alt-mode'].textContent,'Hold ASL');
  let time=100;
  drawFrame(time);
  const calm=sea[2];
  elements['.sky-select'].value='squall';
  elements['.sky-select'].onchange();
  drawFrame(time+=16);
  assert.ok(sea[2]>calm,'sky selector drives wind sea');
  assert.equal(eye[0],2780);
  assert.equal(eye[2],4920);
  function key(code,type='keydown'){
    windowEvents[type]({code,type,preventDefault(){},stopPropagation(){}});
  }
  const oldTarget=Number(elements['.alt-value'].value);
  key('PageUp');
  assert.equal(Number(elements['.alt-value'].value),oldTarget+10);
  key('KeyW');key('ShiftLeft');
  for(let i=0;i<32;i++)drawFrame(time+=100);
  assert.ok(eye[2]<4300,'camera crossed the north edge of the Studio square');
  key('KeyW','keyup');
  dialog.close();
  assert.equal(c.IslandFlight.active,false);
  assert.equal(c.S.camera.z,120,'the Studio camera is preserved');
  c.S.source='demo';
  c.navigateStudio('fly');
  assert.equal(c.localMode,'fly','other terrains retain Studio flight');
});
