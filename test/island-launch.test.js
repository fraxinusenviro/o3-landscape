/* Browser script order and project lifecycle, using stand-ins for DOM and GPU. */
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('Island picker, paint, new project, reopen and return to Landscape',async()=>{
  const controls={},storage=new Map(),html=read('index.html');
  const el=id=>{
    assert.ok(html.includes('id="'+id+'"'),id);
    return controls[id]??={dataset:{},style:{},options:[{}],children:[],classList:{add(){},remove(){}},
      closest(){return {style:{}};},add(){},querySelectorAll(){return [];},addEventListener(type,cb){this['on'+type]=cb;},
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
  for(const f of ['hydrology.js','procworld.js','island.js','islandview.js'])vm.runInContext(read(f),c,{filename:f});
  const ui=c.OzoneProcUI;ui.show('proc');ui.set({seed:4211});el('isIsland').onclick();
  await c.IslandUI.draw(ui.state());assert.match(el('pwFacts').textContent,/mainland/);
  await el('pwGo').onclick();
  assert.equal(list.length,1);assert.equal(list[0].veg,'communities');assert.ok(info.proc.buildings.length);
  assert.ok(info.hgrid.mappedWater);assert.ok(c.PAINT.incoming.grid.some(Boolean));
  const src=info.source;
  assert.equal(c.OzoneProcWorld.sourceId(c.OzoneProcWorld.parseSource(src,1000)),src);
  info=null;await ui.select(list[0],true);assert.equal(info.source,src);assert.equal(list.length,1);
  el('isLandscape').onclick();assert.ok(!ui.state().island);el('pwPane').hidden=true;
});
