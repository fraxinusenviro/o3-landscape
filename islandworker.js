importScripts('hydrology.js','procworld.js','buildgen.js','city.js','erosion.js','gullies.js','bogs.js','terraingen.js','coastkit.js','coastwaves.js','coastgeology.js','coastforms.js','coasttide.js','coaststorm.js','coastrock.js','coast.js','island.js','roadnet.js','roadgrade.js','roadworks.js');
onmessage = ({data:p}) => {
  // The new line of a road, for a world that is there already (roadworks.js worker): plain numbers in, plain numbers out.
  if(p&&p.op==='roadworks'){try{if(p.input.fail)throw Error('told to fail');postMessage({id:p.id,out:OzoneRoadWorks.compute(p.input)});}catch(e){postMessage({id:p.id,error:String(e&&e.message||e)});}return;}
  const g = OzoneIsland.generate(p);
  postMessage(g,Object.values(g).filter(ArrayBuffer.isView).map(a=>a.buffer));
};
