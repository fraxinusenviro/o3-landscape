/* Atlantic Harbour. Local metres, x east and z south. Plain data crosses the
 * existing island worker boundary. No DOM, renderer or camera dependency. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./procworld'));
  else root.OzoneCity=factory(root.OzoneProcWorld);
})(typeof self==='object'?self:this,function(PW){
  'use strict';
  const clamp=t=>Math.min(1,Math.max(0,t));
  function random(seed){
    let s=seed;
    return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
  }
  const colours={
    residential:['#c7d0cb','#b7644c','#e4d4ad','#71929b','#b6b2a6','#e9e2d6'],
    market:['#a55742','#b67754','#ddc39c','#ba9475'],
    port:['#8a999b','#b3b8b5','#a25344'],civic:['#dbcbb5','#c2b39a'],
    centre:['#9faeb6','#b7b1a6','#a27461','#cad2d3']
  };
  function generate(p,o,names){
    const n=769,span=4000,cell=span/(n-1),N=n*n;
    const H=new Float32Array(N),sea=new Uint8Array(N),exposure=new Uint8Array(N),biome=new Uint8Array(N);
    const codes=Object.fromEntries(names.map((v,i)=>[v,i]));
    const noise=PW.makeNoise(p.seed),phase=p.seed*2.39996;
    const share={},roads=[],centres=[],buildings=[],blocks=[],parcels=[];
    let top=0,land=0;
    // A sheltered tidal creek broadens into the harbour. Hold the two
    // terraces above high water and increase relief outside the town.
    for(let j=0,k=0;j<n;j++){
      const z=j*cell-span/2,az=Math.abs(z),outer=clamp((az-580)/550);
      const coast=646+36*Math.sin(z/170+phase)+outer*(355*Math.sin(z/315+phase)+110*noise(z/141,2));
      for(let i=0;i<n;i++,k++){
        const x=i*cell-span/2;
        const rural=clamp(Math.max((-x-675)/490,(az-590)/520));
        const coastDistance=coast-x+outer*32*noise(x/65,z/65);
        // Two stone wharves with a common apron on the south shore.
        const pier=Math.min(x-550,Math.max(Math.min(767-x,32-Math.abs(z-164)),
          Math.min(730-x,32-Math.abs(z-356)),Math.min(665-x,145-Math.abs(z-260))));
        const d=Math.max(coastDistance,pier);
        const bend=8*Math.sin(x/119+phase)+rural*98*Math.sin(x/226);
        const bank=Math.max(-x-1250,Math.abs(z-bend)-18-5*Math.sin(x/98)-.34*Math.max(0,x-535));
        const shore=Math.min(d,bank),v=noise(x/290,z/290);
        const plateau=3.8+.008*Math.max(0,d)+1.6*v+rural*rural*p.relief*(55+62*v+12*noise(x/80,z/80));
        const h=H[k]=Math.min(plateau,Math.max(coastDistance*.13,pier*.52),bank*.19,Math.max(0,bank-34)*.034+4.4);
        exposure[k]=Math.round(255*clamp((x-420)/580));
        if(h<=0){sea[k]=1;H[k]=Math.max(-42,h);continue;}
        top=Math.max(top,h);land++;
        const cover=pier>0&&x>600?'gravelbeach':shore<17?(bank<d?'saltmarsh':'cobblebeach'):
          rural>.2&&v<-.29?'bog':rural>.1&&noise(x/147,z/147)<o.forestCover/65-.8?
          (v>.1?'mixedwood':'sprucefir'):'meadow';
        biome[k]=codes[cover];
      }
    }
    const index=(x,z)=>Math.round((z+2000)/cell)*n+Math.round((x+2000)/cell);
    const dry=(x,z)=>{const k=index(x,z);return H[k]>2&&biome[k]!==codes.bog&&biome[k]!==codes.saltmarsh;};
    const plan=random(o.townSeed),lot=random(o.townSeed+53),art=random(o.city.arch);
    const steps=(count,start,delta)=>Array.from({length:count},(_,i)=>Math.round(start+i*delta+16*plan()-8));
    const xs=steps(11,-625,115),zs=[...steps(6,-547,96),...steps(6,67,96)];
    const node=(i,j)=>[xs[i],zs[j]];
    function street(line,name,primary,bridge=false){
      roads.push({city:true,line,half:primary?5:3.4,paved:true,name,bridge});
    }
    for(let j=0;j<zs.length;j++)street(xs.map((_,i)=>node(i,j)),['Pine','Ash','Alder','Queen','Market','North Bank','South Bank','King','Mill','Garden','Hill','Birch'][j]+' Street',[4,7].includes(j));
    for(let i=0;i<xs.length;i++){
      const name=['Ridge','West','Grove','Park','Union','Central','Duke','Chapel','Dock','Water','Quay'][i]+' Avenue';
      const artery=[2,5,9].includes(i);
      for(const j of [0,6])street(zs.slice(j,j+6).map((_,t)=>node(i,j+t)),name,artery);
      if(artery)street([node(i,5),node(i,6)],name+' Bridge',true,true);
    }
    // Short connectors join the piers at the existing junctions.
    for(const [j,z,x] of [[7,164,749],[9,356,710]])
      street([node(10,j),[580,z],[x,z]],'Wharf '+(j===7?'North':'South'),false);
    for(const [name,i,j] of [['Market Square',7,4],['South Wharf',10,7],['West Park',2,3],['Civic Hall',5,7],['North Quay',10,5]]){
      centres.push({name,x:xs[i],z:zs[j]});
    }
    for(let i=0;i<10;i++)for(let j=0;j<11;j++){
      if(j===5)continue;
      // Step back from higher ground. The inner streets and all bridge
      // approaches remain connected, including the five arrival points.
      const fringe=Math.max(0,Math.abs(j-5)-3);
      if(i<fringe+(fringe?Math.floor(plan()*2):0)||i>9-fringe&&j<5||i===9&&j===10)continue;
      const west=xs[i]+10,east=xs[i+1]-10,north=zs[j]+10,south=zs[j+1]-10;
      const district=i===2&&j===3||plan()<.075&&i<5?'park':
        i>=8&&j>=6?'port':i===5&&j===7?'civic':i>=6&&j===4?'market':
        i>=4&&i<=8&&j>=2&&j<=7?'centre':'residential';
      const block={id:i+'-'+j,west,east,north,south,district};
      blocks.push(block);
      if(district==='park'){
        for(let x=west+5;x<east-4;x+=cell)for(let z=north+5;z<south-4;z+=cell)
          biome[index(x,z)]=noise(x/34,z/34)>.08?codes.wildflower:codes.hardwood;
        continue;
      }
      const large=district==='port'||district==='civic',house=district==='residential';
      const count=large?2:Math.max(2,Math.round((east-west)/(house?25:21)*o.city.density/100));
      const width=(east-west)/count;
      for(let side=0;side<2;side++)for(let t=0;t<count;t++){
        const a=west+t*width,b=a+width,front=side?south:north,back=(north+south)/2;
        const id=block.id+'-'+side+'-'+t,x=(a+b)/2;
        const w=Math.min(width-2,house?11+lot()*5:large?36:22);
        const depth=Math.min(Math.abs(back-front)-8,large?22:house?12+lot()*4:18);
        const z=front+(side?-1:1)*(depth/2+(house?4+3*lot():1.5));
        const ring=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([u,v])=>[x+u*w/2,z+v*depth/2]);
        const levels=ring.map(q=>H[index(...q)]);
        if(!ring.every(q=>dry(...q))||Math.max(...levels)-Math.min(...levels)>1.6)continue;
        parcels.push({id,block:block.id,west:a,east:b,front,back,street:roads[j+side].name});
        const palette=colours[district],colour=palette[Math.floor(art()*palette.length)];
        const height=house?5+art()*4:district==='centre'?14+Math.floor(art()**3*10)*3.25:
          district==='market'?10+Math.floor(art()*3)*3:district==='port'?7+art()*3:16;
        buildings.push({id:'city-'+id,parcel:id,x,z,w,depth,rings:[ring],height,colour,district,source:'City'});
      }
    }
    // Trim unoccupied street ends. All remaining links retain their
    // exact junction coordinates for routing and shared tile boundaries.
    const occupied=new Set(blocks.map(b=>b.id));
    const has=(i,j)=>occupied.has(i+'-'+j);
    for(const road of roads){
      if(road.bridge||road.name.startsWith('Wharf '))continue;
      const used=([x,z])=>{
        const i=xs.indexOf(x),j=zs.indexOf(z);
        return has(i,j)||has(i-1,j)||has(i,j-1)||has(i-1,j-1)||
          ([2,5,9].includes(i)&&[5,6].includes(j));
      };
      while(road.line.length&&!used(road.line[0]))road.line.shift();
      while(road.line.length&&!used(road.line.at(-1)))road.line.pop();
    }
    for(let i=roads.length-1;i>=0;i--)if(roads[i].line.length<2)roads.splice(i,1);
    for(const b of biome)if(b)share[names[b]]=(share[names[b]]||0)+1;
    return {n,span,cell,H,sea,biome,exposure,share,natural:share,top,area:land*cell*cell/1e6,
      lake:new Float32Array(N),lakeArea:new Float32Array(N),streams:[],flow:new Float32Array(N),
      next:new Int32Array(N).fill(-1),threshold:Infinity,roads,buildings,centres,city:{blocks,parcels,xs,zs}};
  }
  return {generate};
});
