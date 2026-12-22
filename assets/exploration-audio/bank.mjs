// Pass in the existing Web Audio context and a gain node on its mixer.
export function bank(ctx, bus, base = new URL('./', import.meta.url)) {
  const cache = new Map(), last = new Map(), shots = new Set()
  function load(id) {
    if (!cache.has(id)) cache.set(id, fetch(new URL(id+'.wav',base))
      .then(r=>{if(!r.ok) throw Error(id+' '+r.status);return r.arrayBuffer()})
      .then(b=>ctx.decodeAudioData(b)).catch(e=>{cache.delete(id);throw e}))
    return cache.get(id)
  }
  function pick(key,count,pad=1){
    let n=1+Math.floor(Math.random()*count)
    if(last.get(key)===n)n=n%count+1
    last.set(key,n)
    return key+String(n).padStart(pad,'0')
  }
  async function play(id,{loop=false,gain=.25,pan=0,rate=1,delay=0,valid=()=>true}={}){
    const buffer=await load(id)
    if(!valid())return
    const src=ctx.createBufferSource(),amp=ctx.createGain(),p=ctx.createStereoPanner()
    src.buffer=buffer;src.loop=loop;src.playbackRate.value=rate;p.pan.value=pan
    src.connect(amp).connect(p).connect(bus)
    const t=ctx.currentTime+delay
    amp.gain.value=loop?0:gain
    if(loop)amp.gain.setTargetAtTime(gain,t,.12)
    src.start(t,loop?Math.random()*buffer.duration:0)
    if(!loop)shots.add(src)
    src.onended=()=>{shots.delete(src);src.disconnect();amp.disconnect();p.disconnect()}
    return {
      set(volume,speed=rate,position=pan){
        amp.gain.setTargetAtTime(volume,ctx.currentTime,.06)
        src.playbackRate.setTargetAtTime(speed,ctx.currentTime,.045)
        p.pan.setTargetAtTime(position,ctx.currentTime,.06)
      },
      stop(){amp.gain.setTargetAtTime(0,ctx.currentTime,.04);src.stop(ctx.currentTime+.26)}
    }
  }
  let next=0
  return {load,play,stopShots(){for(const src of shots)src.stop();shots.clear()},forget:id=>cache.delete(id),clear:()=>cache.clear(),
    step(surface,run=false){return play(pick('steps/'+surface+'/'+(run?'run':'walk'),5),{gain:run?.34:.25,rate:.96+Math.random()*.08})},
    hit(pan=0,angry=true){
      if(ctx.currentTime<next)return
      next=ctx.currentTime+2.6
      return Promise.all([play(pick('npc/bump',3),{pan}),play(angry?pick('npc/angry',9,2):pick('npc/startled',8,2),{gain:.42,pan,delay:angry?.24:.08})])
    }
  }
}
