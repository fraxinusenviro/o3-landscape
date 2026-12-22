const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const assets = require('../assets/exploration-audio/manifest.json');

test('travel audio routes steps, engines, streets and impacts, releases loops and remembers mute', async t => {
  const {bank} = await import('../assets/exploration-audio/bank.mjs');
  const played = [], stopped = [], storage = new Map();
  const param = () => ({value:0, setTargetAtTime(v){assert.ok(Number.isFinite(v));this.value=v;}});
  function node() {
    return {gain:param(), frequency:param(), Q:param(), playbackRate:param(), pan:param(), ratio:param(), threshold:param(),
      connect(to){return to;}, disconnect(){}, start(){if(this.buffer?.id)played.push(this.buffer.id);},
      stop(){if(this.buffer?.id)stopped.push(this.buffer.id);}};
  }
  class Context {
    constructor(){this.state='running';this.currentTime=0;this.sampleRate=32000;this.destination=node();}
    createBuffer(){return {getChannelData:()=>new Float32Array(50)};}
    decodeAudioData(id){return {id,duration:assets[id].seconds};}
  }
  for(const k of ['Gain','Oscillator','BufferSource','WaveShaper','Analyser','DynamicsCompressor','BiquadFilter','StereoPanner'])Context.prototype['create'+k]=node;
  const missing=[];
  t.mock.method(globalThis,'fetch', async url=>{
    const id=url.pathname.split('exploration-audio/')[1].slice(0,-4);
    if(!assets[id] || !fs.existsSync(url))missing.push(id);
    return {ok:true,arrayBuffer:()=>id};
  });
  let tick;
  const win={AudioContext:Context,IslandFlight:{active:true},OzonePlanetView:{active:false},addEventListener(){},dispatchEvent(){}};
  const code=fs.readFileSync('audio.js','utf8').replace("import('./assets/exploration-audio/bank.mjs')","Promise.resolve({bank})");
  function boot(){
    vm.runInNewContext(code,{bank,self:win,window:win,document:{getElementById:()=>null,addEventListener(){}},
      performance,Event,S:{camera:{x:0,y:2,z:0}},setInterval:f=>{tick=f;},
      localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
    return win.OzoneAudio;
  }
  const sound=boot(), q={env:'island',mode:'walk',hard:true,alt:2,speed:4,traffic:.9,people:5,sideOfCar:.1};
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  async function advance(){sound.state.ctx.currentTime+=1;tick();await flush();}
  sound.start();sound.travel(q);await flush();await advance();
  assert.ok(played.includes('city/crowd') && played.includes('city/traffic'));
  assert.ok(played.some(k=>k.startsWith('steps/hard/walk')));
  q.mode='drive';q.speed=13;await advance();sound.impact(true,1);await flush();
  assert.ok(played.includes('drive/tyres_asphalt') && played.some(k=>k.startsWith('drive/engine')));
  assert.ok(played.some(k=>/^npc\/(angry|startled)/.test(k)));
  win.IslandFlight.active=false;win.OzonePlanetView.active=true;
  sound.travel({env:'planet',mode:'walk',biome:'Mixed forest',speed:8,run:true,rain:true,alt:2});
  await advance();
  assert.ok(stopped.includes('drive/tyres_asphalt') && stopped.includes('city/crowd'));
  assert.ok(played.includes('nature/rain') && played.some(k=>k.startsWith('steps/litter/run')));
  sound.travel({env:'planet',mode:'orbit',alt:2000});await advance();
  assert.ok(stopped.includes('nature/rain'));
  sound.mute(true);const count=played.length;
  sound.impact(true,1);await advance();assert.equal(played.length,count);
  assert.equal(boot().state.muted,true);
  assert.deepEqual(missing,[]);
});
