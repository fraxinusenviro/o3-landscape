importScripts('hydrology.js','procworld.js','city.js','erosion.js','gullies.js','bogs.js','terraingen.js','island.js');
onmessage = ({data:p}) => {
  const g = OzoneIsland.generate(p);
  postMessage(g,Object.values(g).filter(ArrayBuffer.isView).map(a=>a.buffer));
};
