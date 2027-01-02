/* City Creator: Atlantic Harbour (1.0) and City Creator 2.0. Local metres, x east and z south. Plain data crosses the
 * existing island worker boundary. No DOM, renderer or camera dependency. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./procworld'),require('./buildgen'),require('./ruralgen'));
  else root.OzoneCity=factory(root.OzoneProcWorld,root.OzoneBuildGen,root.OzoneRuralGen);
})(typeof self==='object'?self:this,function(PW,BG,Rural){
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
  function generate1(p,o,names){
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
  /* ================================================================== City Creator 2.0: settings
   * A city is described by one flat object of numbers and words (`city.v === 2`), kept in the island's source id as
   * `c2-` and two-letter codes (encode2/decode2), so a city is made again exactly from its id. Atlantic Harbour 1.0
   * (`c1-`, generate above) is kept as it was: a city saved with it opens the same. */
  const SETTINGS=['coastal','estuary','valley','lake','inland','mountain','island']; // a city's id keeps the place in this list: new ones go last
  const SETTING_LABEL={coastal:'Coastal',estuary:'Estuarine',valley:'River valley',lake:'Lakeshore',inland:'Inland',mountain:'Mountain valley',island:'Island'};
  const PATTERNS=['grid','irregular','organic','radial','concentric','suburban','linear','historic'];
  const PATTERN_LABEL={grid:'Orthogonal grid',irregular:'Irregular grid',organic:'Organic',radial:'Radial',concentric:'Concentric',suburban:'Curvilinear suburban',linear:'Linear',historic:'Hybrid historical'};
  const CENTRES=['single','poly','satellite'];
  const CENTRE_LABEL={single:'Single centre',poly:'Polycentric',satellite:'Satellite towns'};
  const STYLES=['maritime','newengland','european','contemporary','nordic','mediterranean','industrial','metro'];
  const STYLE_LABEL={maritime:'Atlantic Canadian maritime',newengland:'New England',european:'Traditional European',contemporary:'Contemporary North American',nordic:'Nordic',mediterranean:'Mediterranean',industrial:'Industrial port',metro:'Modern metropolitan'};
  /** The periods a city grows through, oldest first: each period's share of the land built (renormalised over the
   *  periods from the city's founding on) and the street pattern it lays out in a Hybrid historical city. */
  const PERIODS=[
    {id:'pre1800',name:'Before 1800',share:.05,pattern:'organic'},
    {id:'1800',name:'1800–1900',share:.12,pattern:'grid'},
    {id:'1900',name:'1900–1945',share:.15,pattern:'irregular'},
    {id:'1945',name:'1945–1980',share:.28,pattern:'suburban'},
    {id:'1980',name:'1980–2010',share:.25,pattern:'suburban'},
    {id:'2010',name:'2010–present',share:.15,pattern:'grid'}];
  const MANNERS=['random','polite','chatty','gruff','eccentric','unhinged'],MANNER_LABEL={random:'Surprise me',polite:'Polite and civil',chatty:'Friendly, a bit nosy',gruff:'Gruff',eccentric:'Eccentric',unhinged:'Unhinged'};
  // [key, code, low, high] for numbers (integers); [key, code, list] for a choice.
  const FIELDS=[
    ['preset','pr',null],['arch','ar',1,999999],['density','de',65,125],
    // 1 · geography and placement
    ['setting','se',SETTINGS],['pop','po',500,500000],['extent','ex',0,1000],['orient','or',0,360],['centres','ce',CENTRES],
    ['place','pl',0,1],['px','px',0,100000],['pz','pz',0,100000],['slope','sl',4,40],['setback','sb',0,200],['wetlands','wl',0,1],['flood','fl',0,1],['relief','re',0,100],
    // 2 · street morphology
    ['pattern','pa',PATTERNS],['regularity','rg',0,100],['curvature','cu',0,100],['blockL','bl',60,300],['blockW','bw',40,200],['conform','co',0,100],
    ['hierarchy','hi',0,100],['connect','cn',0,100],['culdesac','cd',0,100],['bridges','br',0,100],
    // 3 · historical development
    ['founded','fo',0,5],
    // 4 · land use and density
    ['downtown','dt',0,100],['height','hm',8,250],['resid','rd',0,100],['industry','in',0,60],['civic','ci',0,30],['waterfront','wf',0,100],
    ['parks','pk',0,40],['canopy','ca',0,80],['vacant','va',0,40],['agri','ag',0,100],['sprawl','sp',0,100],
    // 5 · architectural character
    ['style','st',STYLES],
    // how much more shape a lot's building is given (4.8, buildgen.js articulate): 0 leaves every building as it was before 4.8
    ['massing','mg',0,100],
    ['farms','fm',0,100],
    // 6 · urban activity (does not change the streets or buildings)
    ['pedestrians','pe',0,100],['traffic','tr',0,100],['transit','tn',0,100],['parking','pg',0,100],['commerce','cm',0,100],['lighting','lt',0,100],['rhythm','ry',0,1],
    // 7 · street furniture, the utilities (cityworks.js) and how its people talk (citypeople.js) (2.3)
    ['furniture','fu',0,100],['gardens','gd',0,100],['works','wk',0,1],['manner','mn',MANNERS],
    // 8 · wear: litter, graffiti, empty buildings, and the people who live outdoors (citywear.js) (2.4)
    ['wear','we',0,100],
    // mayhem: how far things fly when struck, past what is true to life, and how much odd wildlife there is (2.5)
    ['mayhem','mh',0,100]];
  const BASE={arch:314,density:100,extent:0,orient:360,place:0,px:50000,pz:50000,wetlands:1,flood:1,setback:30,slope:20,relief:30,regularity:70,curvature:15,
    blockL:130,blockW:80,conform:50,hierarchy:50,connect:70,culdesac:10,bridges:50,founded:0,downtown:50,height:40,resid:50,industry:10,civic:5,waterfront:50,
    parks:10,canopy:30,vacant:5,agri:40,sprawl:40,centres:'single',pattern:'grid',setting:'coastal',style:'maritime',pop:10000,
    pedestrians:50,traffic:50,transit:40,parking:50,commerce:50,lighting:70,rhythm:1,furniture:60,gardens:60,works:1,manner:'unhinged',wear:35,mayhem:60,massing:50,farms:60};
  /** The six starting cities: procedural interpretations of regional settlement patterns, not maps of real places. */
  const PRESETS={
    harbour:{name:'Atlantic Harbour',after:'Halifax',pop:150000,setting:'estuary',pattern:'historic',centres:'poly',founded:0,relief:35,slope:20,regularity:65,curvature:15,blockL:120,blockW:80,conform:55,hierarchy:60,connect:70,culdesac:15,bridges:55,downtown:65,height:70,resid:50,industry:12,civic:6,waterfront:70,parks:10,canopy:35,vacant:4,agri:30,sprawl:50,style:'maritime',pedestrians:60,traffic:60,transit:55,parking:50,commerce:60,lighting:75},
    village:{name:'Fishing Village',after:'Lunenburg',pop:3000,setting:'coastal',pattern:'grid',centres:'single',founded:0,relief:45,slope:25,regularity:88,curvature:5,blockL:95,blockW:60,conform:30,hierarchy:35,connect:85,culdesac:3,bridges:30,downtown:25,height:14,resid:40,industry:8,civic:4,waterfront:85,parks:6,canopy:25,vacant:6,agri:45,sprawl:15,style:'maritime',pedestrians:40,traffic:20,transit:10,parking:35,commerce:35,lighting:50},
    valley:{name:'River Valley Town',after:'Wolfville',pop:8000,setting:'valley',pattern:'irregular',centres:'single',founded:1,relief:25,slope:18,regularity:55,curvature:20,blockL:140,blockW:90,conform:60,hierarchy:45,connect:70,culdesac:20,bridges:40,downtown:30,height:16,resid:40,industry:5,civic:8,waterfront:20,parks:12,canopy:50,vacant:6,agri:85,sprawl:35,style:'newengland',pedestrians:35,traffic:30,transit:15,parking:45,commerce:40,lighting:55},
    industrial:{name:'Industrial Port',after:'Sydney',pop:35000,setting:'estuary',pattern:'grid',centres:'poly',founded:1,relief:15,slope:18,regularity:75,curvature:8,blockL:150,blockW:90,conform:40,hierarchy:55,connect:75,culdesac:10,bridges:60,downtown:45,height:30,resid:50,industry:35,civic:5,waterfront:90,parks:8,canopy:25,vacant:12,agri:25,sprawl:45,style:'industrial',pedestrians:35,traffic:55,transit:35,parking:60,commerce:40,lighting:65},
    hillside:{name:'Historic Hillside',after:"St. John's",pop:75000,setting:'coastal',pattern:'organic',centres:'single',founded:0,relief:85,slope:35,regularity:35,curvature:45,blockL:110,blockW:70,conform:80,hierarchy:50,connect:65,culdesac:15,bridges:30,downtown:55,height:45,resid:60,industry:10,civic:6,waterfront:75,parks:10,canopy:20,vacant:5,agri:10,sprawl:40,style:'maritime',pedestrians:55,traffic:45,transit:45,parking:40,commerce:55,lighting:70},
    metro:{name:'Planned Metropolitan',after:'a modern North American city',pop:300000,setting:'lake',pattern:'grid',centres:'poly',founded:2,relief:10,slope:15,regularity:95,curvature:4,blockL:200,blockW:100,conform:25,hierarchy:85,connect:90,culdesac:25,bridges:70,downtown:85,height:200,resid:60,industry:15,civic:6,waterfront:60,parks:12,canopy:25,vacant:5,agri:30,sprawl:70,style:'metro',pedestrians:80,traffic:85,transit:85,parking:70,commerce:85,lighting:90}};
  for(const [id,wear] of [['village',12],['valley',10],['industrial',62],['hillside',32],['metro',45]])PRESETS[id].wear=wear;
  const PRESET_IDS=[...Object.keys(PRESETS),'custom'];
  FIELDS[0][2]=PRESET_IDS;
  const num2=(v,a,b,d)=>Number.isFinite(+v)&&v!==''&&v!=null?Math.min(b,Math.max(a,Math.round(+v))):d;
  /** A complete City 2.0 description from a partial one: a preset's values under what is given. */
  function normalize2(c={}){
    const pre=PRESET_IDS.includes(c.preset)?c.preset:'harbour',src={...BASE,...(PRESETS[pre]||{}),...c},out={v:2};
    for(const [key,,a,b] of FIELDS){
      const d=key==='preset'?pre:{...BASE,...(PRESETS[pre]||{})}[key];
      if(Array.isArray(a))out[key]=a.includes(src[key])?src[key]:Number.isInteger(+src[key])&&a[+src[key]]?a[+src[key]]:d;
      else out[key]=num2(src[key],a,b,d);
    }
    // A city made before 4.8 (a complete description, kept in a saved game or a project) says nothing of massing: its buildings stay as they were.
    if(c.v===2&&c.massing===undefined)out.massing=0;
    if(c.v===2&&c.farms===undefined)out.farms=0; // nor, before 4.15, of farms
    out.preset=pre;return out;
  }
  /** A preset's city, keeping the seeds and the lot density of `keep`. */
  function preset(id,keep={}){return normalize2({...PRESETS[id],preset:id,arch:keep.arch,density:keep.density});}
  /* THE DIAL (2.5): one turn from Normal to Unhinged, on the creator's map. It sets how most people talk, how far things fly and how
   * much odd wildlife there is, and the wear of the place, which keeps to its own city: at 60, where a new city starts, it is the
   * starting city's own. Each of the three can still be set by itself. */
  const VIBES=[[12,'Normal','polite'],[34,'Neighbourly','chatty'],[56,'A bit odd','eccentric'],[86,'Unhinged','unhinged'],[101,'Full goat','unhinged']],VIBE=60;
  const vibeAt=n=>VIBES.find(v=>n<v[0]);
  /** What the dial at n (0..100) sets for a city. */
  function vibe(n,c={}){n=num2(n,0,100,VIBE);return {manner:vibeAt(n)[2],wear:Math.min(100,Math.round((PRESETS[c.preset]?.wear??BASE.wear)*(.3+.7*n/VIBE))),mayhem:n};}
  /** Where the dial stands for a city: { n, name, own: something under it has been set by hand }. */
  function vibeOf(c){const n=num2(c.mayhem,0,100,VIBE),v=vibe(n,c);return {n,name:vibeAt(n)[1],own:v.manner!==c.manner||v.wear!==c.wear};}
  const encode2=c=>{c=normalize2(c);return 'c2-'+FIELDS.map(([key,code,a])=>code+(Array.isArray(a)?a.indexOf(c[key]):c[key])).join('-');};
  function decode2(s){
    const m=/^c2-([a-z0-9-]+)$/.exec(String(s||''));if(!m)return null;const o={};
    for(const t of m[1].split('-')){const q=/^([a-z]{2})(\d+)$/.exec(t);if(!q)continue;const f=FIELDS.find(f=>f[1]===q[1]);if(f)o[f[0]]=Array.isArray(f[2])?f[2][+q[2]]:+q[2];}
    if(o.farms===undefined)o.farms=0;if(o.massing===undefined)o.massing=0; // an id written before 4.8: the buildings it had
    return normalize2(o);
  }
  /** The urban extent (km²): as set, or from the population at the density the land use asks for. */
  function extentOf(c){
    if(c.extent>0)return Math.max(.25,c.extent/10);
    const perKm=(1000+40*c.resid+25*c.downtown)*(1.3-c.sprawl/100);
    return Math.min(100,Math.max(.25,c.pop/perKm));
  }

  /* ================================================================== City Creator 2.0: the land
   * The ground is made for the city, as Atlantic Harbour's is, in one of seven settings. Its water is the sea (H below 0,
   * `sea`), or a river or lake held at its own level (`lake`, the level in metres) as an island's lakes are. The water's
   * shape is kept as curves (`feature`) so a Linear city can follow it. */
  const WET=new Set(['bog','fen','marsh','saltmarsh','swamp','mudflat']);
  function land2(C,o,seed,names){
    const codes=Object.fromEntries(names.map((v,i)=>[v,i]));
    const area=extentOf(C),R=Math.sqrt(area/Math.PI)*1000,Rk=Math.max(R,520);
    // An island (3.0): sea on every side, half as wide again as the town, so that there is country round it and a coast to walk.
    const isle=C.setting==='island'?1.38*Rk:0,span=Math.min(24000,Math.max(3000,Math.ceil((isle?2*isle*1.24+1500:2*R+2*Math.max(900,.7*R))/500)*500));
    const n=span<=4500?769:1025,cell=span/(n-1),N=n*n;
    const H=new Float32Array(N),sea=new Uint8Array(N),lake=new Float32Array(N),exposure=new Uint8Array(N),biome=new Uint8Array(N);
    const noise=PW.makeNoise(seed),n2=PW.makeNoise(seed+17),n3=PW.makeNoise(seed+29),r0=random(seed*7+3);
    const th=C.orient>=360?r0()*2*Math.PI:C.orient*Math.PI/180,ux=Math.sin(th),uz=-Math.cos(th); // toward the water (a bearing: 0 north, 90 east)
    const U=(x,z)=>x*ux+z*uz,W=(x,z)=>-x*uz+z*ux,at=(u,w)=>[u*ux-w*uz,u*uz+w*ux];
    const ph=r0()*6.283,ph2=r0()*6.283,rel=C.relief/100,set=C.setting;
    const coastLike=set==='coastal'||set==='estuary'||set==='lake'||!!isle,riverLike=set==='valley'||set==='mountain'||set==='inland'||set==='estuary';
    const L0=set==='lake'?35:0;
    // The shore (seaward distance u of the water's edge at w) and the river (its line, width and level).
    const shoreU=w=>.32*Rk+.09*Rk*Math.sin(w/(.9*Rk)+ph)+.06*Rk*noise(w/(.5*Rk),3.1)-(set==='lake'?0:.16*Rk*Math.exp(-(((w-.05*Rk)/(.32*Rk))**2)));
    const river=set==='estuary'?{line:u=>.1*Rk*Math.sin(u/(.7*Rk)+ph2)+.05*Rk*noise(u/(.45*Rk),7.7)-.02*Rk,width:u=>14+(50+.06*Rk)*Math.min(1,Math.max(0,(u+1.1*Rk)/(1.1*Rk+shoreU(0))))}
      :set==='valley'?{line:w=>.14*Rk*Math.sin(w/(.85*Rk)+ph2)+.05*Rk*noise(w/(.5*Rk),5.3)+.2*Rk,width:()=>26+.012*Rk,level:w=>8+.0012*(span/2-w),plain:.18*Rk+200,rise:.045*(.4+rel)}
      :set==='mountain'?{line:w=>.08*Rk*Math.sin(w/(.8*Rk)+ph2)+.04*Rk*noise(w/(.5*Rk),5.3),width:()=>20+.008*Rk,level:w=>140+.004*(span/2-w),plain:.22*Rk+160,rise:.2*(.4+rel)}
      :set==='inland'?{line:w=>.25*Rk*Math.sin(w/(1.1*Rk)+ph2)+.06*Rk*noise(w/(.6*Rk),5.3)+.5*Rk,width:()=>7+.003*Rk,level:w=>46+.0015*(span/2-w),plain:.06*Rk+120,rise:.012*(.4+rel)}:null;
    // Its coast, as how far out it is each way: headlands and bays, two or three great ones and many small, and one deep harbour on
    // the side the town looks to. What is measured along the shore is measured round it.
    const round=(x,z)=>Math.atan2(z,x),bay=Math.atan2(uz,ux),turn=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b)),out=isle?(a,k=1)=>{const c=Math.cos(a),s=Math.sin(a);
      return isle*(1+.09*Math.sin(2*a+ph)+.06*Math.sin(3*a+ph2)+.13*noise(c*1.7+9,s*1.7+4)+k*k*(.06*n2(c*5+3,s*5+7)+.022*n3(c*15,s*15)-.3*Math.exp(-((turn(a,bay)/.3)**2))));}:null;
    const seaward=isle?(x,z)=>{const q=Math.hypot(x,z);return (out(round(x,z),Math.min(1,q/isle))-q)*.93;} /* the small bays are felt at the shore, not in the middle */ :(x,z)=>shoreU(W(x,z))-U(x,z); // how far inland (m); below 0, how far out
    let top=0,landCells=0;
    for(let j=0,k=0;j<n;j++){
      const z=j*cell-span/2;
      for(let i=0;i<n;i++,k++){
        const x=i*cell-span/2,u=U(x,z),w=W(x,z);
        // Hills: the city's own noise, or a Terrain Lab landscape's relief stretched over the map (island.js labField).
        const hills=o.labSoft?rel*(Rk*.03*o.labField(x/span,z/span)+Rk*.012*n2(x/(.25*Rk),z/(.25*Rk)))+1.1*n3(x/90,z/90):o.labField?(.4+rel)*Rk*.06*o.labField(x/span,z/span)+.6*n3(x/90,z/90):rel*(Rk*.035*noise(x/(.8*Rk),z/(.8*Rk))+Rk*.012*n2(x/(.25*Rk),z/(.25*Rk)))+1.1*n3(x/90,z/90);
        let h,lv=NaN,edge=Infinity,bank=Infinity;
        if(coastLike){
          const d=seaward(x,z);edge=d;
          if(d>0)h=L0+1.8+d*(.004+.05*rel*rel+.012*rel)+Math.max(-1.2,hills)*Math.min(1,d/(.28*Rk));
          if(isle&&d>0){const q=Math.min(1,d/(.95*Rk));h+=(.25+rel)*Rk*.085*q*q*(3-2*q)*(1+.5*noise(x/(.55*Rk)+5,z/(.55*Rk)));} /* high ground in the middle */
          if(d<=0){h=L0-Math.min(set==='lake'?18:40,1.5-d*.045);if(set==='lake')lv=L0;}
          if(set==='estuary'&&d>-60){
            const dr=Math.abs(w-river.line(u))-river.width(u)/2;
            bank=dr;
            if(dr<0)h=Math.min(h,-(1.2+Math.min(7,-dr*.16)));
            else h=Math.min(h,1.7+dr*(.03+.05*rel)+Math.max(0,hills)*Math.min(1,dr/(.2*Rk)));
          }
        }else{
          const dr=Math.abs(u-river.line(w))-river.width(w)/2,level=river.level(w);bank=dr;
          if(dr<0){h=level-(.8+Math.min(4,-dr*.12));lv=level;}
          else{const off=Math.max(0,dr-river.plain);h=level+1.3+Math.min(dr,45)*.035+dr*.004+off*river.rise*(set==='mountain'?1+off/(.6*Rk):1)+hills*Math.min(1,dr/(river.plain+40));}
        }
        H[k]=h;
        if(lv===lv&&h<lv){lake[k]=lv;}
        else if(h<=0){sea[k]=1;H[k]=Math.max(-42,h);}
        if(isle)exposure[k]=Math.round(255*Math.min(1,Math.max(0,1-edge/(.3*Rk)))*(.55+.45*Math.min(1,Math.abs(turn(round(x,z),bay))/.8))); /* the harbour is the sheltered side */
        else if(coastLike&&set!=='lake')exposure[k]=Math.round(255*Math.min(1,Math.max(0,(u-shoreU(w)+.22*Rk)/(.45*Rk))));
        if(sea[k]||lake[k])continue;
        top=Math.max(top,h);landCells++;
        // The rural cover, before the town: beaches and marsh at the water, floodplain by the river, bog in hollows,
        // forest as the island's forest cover asks, krummholz high on a mountain's shoulders, else open meadow.
        const ex=exposure[k]/255,v=noise(x/290+9,z/290),f=n2(x/147,z/147),above=h-(river&&river.level?river.level(w):L0);
        let b;
        if(edge<10+26*ex)b=set==='lake'?(f>0?'sandbeach':'gravelbeach'):ex>.55?(v>-.1?'sandbeach':'cobblebeach'):h<1.7?(v>.2?'mudflat':'saltmarsh'):'gravelbeach';
        else if(bank<14&&above<2.6)b=set==='estuary'?'saltmarsh':v>.25?'marsh':'floodplain';
        else if(river&&river.plain&&bank<river.plain&&above<3.2)b=v<-.3?'marsh':'floodplain';
        else if(n3(x/700,z/700)<-.5&&v<-.2&&above>2)b=set==='mountain'?'fen':'bog';
        else if(set==='mountain'&&above>230+300*(1-rel))b=f>.1?'outcrop':'krummholz';
        else if(f<o.forestCover/65-.8)b=set==='valley'||set==='inland'?(v>0?'hardwood':'mixedwood'):v>.15?'mixedwood':'sprucefir';
        else b=v>.3?'pasture':'meadow';
        biome[k]=codes[b];
      }
    }
    // The water's edge, for a Linear city's streets and for distances: points along it, in order.
    const along=isle?(x,z)=>round(x,z)*isle:W,feature=isle?{kind:'shore',pt:(w,off)=>{const a=w/isle,q=out(a)-off;return [q*Math.cos(a),q*Math.sin(a)];}}:coastLike?{kind:'shore',pt:(w,off)=>at(shoreU(w)-off,w)}:{kind:'river',pt:(w,off)=>at(river.line(w)-off,w),pt2:(w,off)=>at(river.line(w)+off,w)};
    return {n,span,cell,N,H,sea,lake,exposure,biome,codes,R,Rk,area,top,landCells,U,W:along,at,th,isle:out,feature,river,shoreU,coastLike,riverLike,noise,n2,n3};
  }
  /* ------------------------------------------------------------------ suitability, placement and growth
   * On a coarse grid (G × G over the map): the slope, the water and the distance to it, wetland and flood ground, and
   * the setback. From the centre or centres the city grows over the ground fit to build on, the nearest and easiest
   * first (cost = distance × the slope's penalty × the pattern's pull), until it covers the extent; the order it is
   * reached in is when it was built, period by period from the founding. */
  function grow2(C,L,seed){
    const {n,span,cell,H,sea,lake,biome,codes,R}=L,G=256,gc=span/G,GG=G*G,names=Object.keys(codes);
    const key=(x,z)=>Math.min(n-1,Math.max(0,Math.round((z+span/2)/cell)))*n+Math.min(n-1,Math.max(0,Math.round((x+span/2)/cell)));
    const h=new Float32Array(GG),water=new Uint8Array(GG),slope=new Float32Array(GG),wet=new Uint8Array(GG),dist=new Float64Array(GG).fill(1e9),lev=new Float32Array(GG);
    const cx=c=>(c%G+.5)*gc-span/2,cz=c=>(Math.floor(c/G)+.5)*gc-span/2;
    for(let c=0;c<GG;c++){
      const x=cx(c),z=cz(c),k=key(x,z);h[c]=H[k];water[c]=sea[k]||lake[k]?1:0;lev[c]=sea[k]?0:lake[k];
      const s=Math.max(2*cell,gc*.5),a=H[key(x+s,z)]-H[key(x-s,z)],b=H[key(x,z+s)]-H[key(x,z-s)];slope[c]=Math.hypot(a,b)/(2*s);
    }
    // The distance to water (m) and the level of the water nearest, by a Dijkstra over the 8 neighbours.
    { const heap=new Heap();for(let c=0;c<GG;c++)if(water[c]){dist[c]=0;heap.push(c,0);}
      while(heap.size){const [c,d]=heap.pop();if(d>dist[c])continue;const i=c%G,j=(c/G)|0;
        for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){if(!di&&!dj)continue;const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=G||jj>=G)continue;const q=jj*G+ii,nd=d+gc*(di&&dj?1.4142:1);if(nd<dist[q]){dist[q]=nd;lev[q]=lev[c];heap.push(q,nd);}}}}
    const setback=C.setback*(1-.8*C.waterfront/100),maxS=C.slope/100;
    const fit=new Uint8Array(GG),flood=new Uint8Array(GG);
    for(let c=0;c<GG;c++){
      if(water[c])continue;const b=names[biome[key(cx(c),cz(c))]];wet[c]=WET.has(b)?1:0;
      flood[c]=dist[c]<450&&h[c]-lev[c]<(L.coastLike&&!L.riverLike?1.6:2.4)?1:0;
      fit[c]=slope[c]<maxS&&!(C.wetlands&&wet[c])&&!(C.flood&&flood[c])&&dist[c]>=setback&&h[c]>.8?1:0;
    }
    // The centre: as placed, or where a town would start (by the water, on easy ground, near the middle of the map).
    const wantWater=C.setting==='inland'||C.setting==='mountain'?0:1,cellAt=(x,z)=>Math.min(G-1,Math.max(0,Math.floor((z+span/2)/gc)))*G+Math.min(G-1,Math.max(0,Math.floor((x+span/2)/gc)));
    function nearestFit(x,z){let best=-1,bd=Infinity;for(let c=0;c<GG;c++)if(fit[c]){const d=(cx(c)-x)**2+(cz(c)-z)**2;if(d<bd){bd=d;best=c;}}return best;}
    let main=-1;
    if(C.place)main=nearestFit(C.px-50000,C.pz-50000);
    else{let bs=Infinity;for(let c=0;c<GG;c++){if(!fit[c])continue;let f=0,m=0;const i=c%G,j=(c/G)|0;for(let dj=-2;dj<=2;dj++)for(let di=-2;di<=2;di++){const q=(j+dj)*G+i+di;if(i+di>=0&&j+dj>=0&&i+di<G&&j+dj<G){m++;f+=fit[q];}}
      const s=(wantWater?Math.abs(dist[c]-(setback+90))/Math.max(300,R*.5):0)+slope[c]*6+Math.hypot(cx(c),cz(c))/(span/2)*(wantWater?.6:1.4)+(1-f/m)*1.2;if(s<bs){bs=s;main=c;}}}
    if(main<0)main=nearestFit(0,0);
    const sources=[{c:main,delay:0,kind:'main'}],rnd=random(seed*13+5);
    if(C.centres!=='single'&&main>=0){
      const k=C.centres==='poly'?(R>3000?4:R>1500?3:2):(R>2500?3:2),far=C.centres==='poly'?.6*R:1.75*R+300,a0=rnd()*6.283;
      for(let t=0;t<k;t++){const a=a0+t*6.283/k+(rnd()-.5)*.6,c=nearestFit(cx(main)+Math.cos(a)*far,cz(main)+Math.sin(a)*far);if(c>=0&&!sources.some(s=>s.c===c))sources.push({c,delay:C.centres==='poly'?.22*R:.3*R,kind:C.centres==='poly'?'district':'satellite'});}
    }
    // Growth: the ground's cost of building on (the slope, the pull to the water of a Linear city, the sprawl's leaps).
    const want=Math.max(4,Math.round(L.area*1e6/(gc*gc))),cost=new Float64Array(GG).fill(Infinity),owner=new Int16Array(GG).fill(-1),order=new Int32Array(GG).fill(-1);
    const pull=C.pattern==='linear'?3.2:wantWater?.35:0,spr=C.sprawl/100,noise=L.n2;
    const heap=new Heap();for(const [s,{c,delay}] of sources.entries()){cost[c]=delay;owner[c]=s;heap.push(c,delay);}
    let count=0;
    while(heap.size&&count<want){
      const [c,d]=heap.pop();if(d>cost[c]||order[c]>=0)continue;order[c]=count++;const i=c%G,j=(c/G)|0;
      for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){if(!di&&!dj)continue;const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=G||jj>=G)continue;const q=jj*G+ii;if(!fit[q]||order[q]>=0)continue;
        const s=slope[q]/maxS,leap=1+spr*1.6*Math.max(0,noise(cx(q)/(.35*R+200),cz(q)/(.35*R+200))+.15);
        const nd=d+gc*(di&&dj?1.4142:1)*(1+2.5*s*s)*(1+pull*dist[q]/Math.max(400,R))*leap;
        if(nd<cost[q]){cost[q]=nd;owner[q]=owner[c];heap.push(q,nd);}}
    }
    // The periods: the order reached, in shares of the land built.
    const P=PERIODS.slice(C.founded),tot=P.reduce((a,p)=>a+p.share,0),bounds=[];let acc=0;for(const p of P){acc+=p.share/tot;bounds.push(acc);}
    const period=new Int8Array(GG).fill(-1);
    for(let c=0;c<GG;c++)if(order[c]>=0){const r=order[c]/Math.max(1,count);let t=0;while(t<bounds.length-1&&r>bounds[t])t++;period[c]=C.founded+t;}
    return {G,gc,GG,cx,cz,cellAt,h,water,slope,wet,flood,dist,lev,fit,cost,owner,order,period,count,sources,setback,key};
  }
  /** A binary heap of [item, priority], smallest first. */
  function Heap(){const a=[],p=[];return{get size(){return a.length;},push(v,w){a.push(v);p.push(w);let i=a.length-1;while(i){const q=(i-1)>>1;if(p[q]<=w)break;a[i]=a[q];p[i]=p[q];i=q;}a[i]=v;p[i]=w;},
    pop(){const v=a[0],w=p[0],lv=a.pop(),lw=p.pop();if(a.length){let i=0;for(;;){let l=2*i+1,r=l+1,m=i;if(l<a.length&&p[l]<(m===i?lw:p[m]))m=l;if(r<a.length&&p[r]<(m===i?lw:p[m]))m=r;if(m===i)break;a[i]=a[m];p[i]=p[m];i=m;}a[i]=lv;p[i]=lw;}return [v,w];}};}

  /* ------------------------------------------------------------------ land use
   * Each grown cell of the coarse grid gets a district: the downtown about each centre (its radius from the downtown
   * setting), the port and industry by the water and on the flat, civic sites, parks and vacant ground by share, and
   * homes elsewhere. Shares are met by quantile of a noise field, so a park is a patch, not scattered cells. */
  const DISTRICTS=['','residential','centre','market','port','industrial','civic','park','vacant'];
  const D_=Object.fromEntries(DISTRICTS.map((d,i)=>[d,i]));
  function zone2(C,L,Gr,seed){
    const {GG,cx,cz,order,owner,dist,lev,slope,sources}=Gr,R=L.R,zones=new Uint8Array(GG);
    const nP=PW.makeNoise(seed+101),nI=PW.makeNoise(seed+202),nV=PW.makeNoise(seed+303),nC=PW.makeNoise(seed+404);
    const Rd=Math.max(110,R*(.05+.25*C.downtown/100)),cells=[];
    for(let c=0;c<GG;c++)if(order[c]>=0)cells.push(c);
    const centreD=c=>{let best=Infinity;for(const [i,s] of sources.entries()){const d=Math.hypot(cx(c)-cx(s.c),cz(c)-cz(s.c))/(i?(s.kind==='satellite'?.35:.5):1);if(d<best)best=d;}return best;};
    const quant=(list,val,share)=>{if(share<=0||!list.length)return Infinity;const v=list.map(val).sort((a,b)=>b-a);return v[Math.min(v.length-1,Math.floor(share*v.length))];};
    const cd=new Float32Array(GG);for(const c of cells){cd[c]=centreD(c);zones[c]=D_.residential;}
    const sc=Math.max(250,R*.3);
    // Parks first (they may lie anywhere), then the centre, the waterfront port, industry, civic sites and vacant land.
    const parkV=c=>nP(cx(c)/sc,cz(c)/sc)+.15*(dist[c]<Gr.setback+3*Gr.gc?1:0)*(1-C.industry/60),parkT=quant(cells,parkV,C.parks/100);
    for(const c of cells)if(parkV(c)>=parkT&&cd[c]>Rd*.35)zones[c]=D_.park;
    for(const c of cells)if(zones[c]!==D_.park&&cd[c]<Rd)zones[c]=cd[c]<Rd*.72?D_.centre:D_.market;
    const salt=L.coastLike&&C.setting!=='lake';
    const portV=c=>(salt||lev[c]<1?1:.6)*(1-dist[c]/(260+2*Gr.gc))-slope[c]*3,portCells=cells.filter(c=>zones[c]===D_.residential&&dist[c]<240+2*Gr.gc);
    const portT=quant(portCells,portV,Math.min(.9,C.waterfront/100*(.25+C.industry/60)));
    for(const c of portCells)if(portV(c)>=portT&&portV(c)>0)zones[c]=D_.port;
    const indV=c=>nI(cx(c)/sc,cz(c)/sc)-slope[c]*4+(dist[c]<500?.2:0)+Math.min(1,cd[c]/R)*.3,rest=cells.filter(c=>zones[c]===D_.residential&&cd[c]>Rd*1.1);
    const indT=quant(rest,indV,C.industry/100*.8);
    for(const c of rest)if(indV(c)>=indT)zones[c]=D_.industrial;
    const civV=c=>nC(cx(c)/(sc*.35),cz(c)/(sc*.35)),civT=quant(cells.filter(c=>zones[c]===D_.residential),civV,C.civic/100);
    for(const c of cells)if(zones[c]===D_.residential&&civV(c)>=civT)zones[c]=D_.civic;
    const vacV=c=>nV(cx(c)/(sc*.6),cz(c)/(sc*.6))+Math.min(1,cd[c]/R)*.4,vacT=quant(cells.filter(c=>zones[c]===D_.residential||zones[c]===D_.industrial),vacV,C.vacant/100);
    for(const c of cells)if((zones[c]===D_.residential||zones[c]===D_.industrial)&&vacV(c)>=vacT)zones[c]=D_.vacant;
    return {zones,Rd,cd};
  }
  /* ------------------------------------------------------------------ streets
   * Each pattern draws lines over the part of the city that is to have it (a region: the cells of one pattern about
   * one centre); the lines are bent by the curvature, cut where they leave the region, climb too steeply or meet
   * water (a crossing the bridge setting allows becomes a straight bridge), then cut into a planar graph whose
   * junctions are shared points, trimmed and joined into one network, and named. */
  function streets2(C,L,Gr,Z,seed){
    const {G,gc,GG,cx,cz,cellAt,order,owner,period,sources,dist}=Gr,{span,H,sea,lake,n,cell,R}=L;
    const rnd=random(seed*31+7),fine=(x,z)=>Math.min(n-1,Math.max(0,Math.round((z+span/2)/cell)))*n+Math.min(n-1,Math.max(0,Math.round((x+span/2)/cell)));
    const ground=(x,z)=>{const i=Math.min(n-1.001,Math.max(0,(x+span/2)/cell)),j=Math.min(n-1.001,Math.max(0,(z+span/2)/cell)),k=Math.floor(i)+n*Math.floor(j),a=i%1,b=j%1;return (H[k]*(1-a)+H[k+1]*a)*(1-b)+(H[k+n]*(1-a)+H[k+n+1]*a)*b;};
    const wet=(x,z)=>{const k=fine(x,z);return sea[k]||lake[k]||H[k]<=.4;};
    const bl=C.blockL*(100/C.density)**.3,bw=C.blockW*(100/C.density)**.3,reg=C.regularity/100,curv=C.curvature/100,conf=C.conform/100;
    const maxGrade=Math.max(.08,C.slope/100*(1.35-.6*conf)),bridgeMax=60+5*C.bridges,bri=C.bridges/100;
    const warpN=PW.makeNoise(seed+505),warpA=curv*bl*.75,warpL=2.6*bl;
    const warp=([x,z],k=1)=>warpA?[x+k*warpA*warpN(x/warpL,z/warpL),z+k*warpA*warpN(x/warpL+31.7,z/warpL-17.3)]:[x,z];
    const patternAt=c=>C.pattern==='historic'?PERIODS[Math.max(0,period[c])].pattern:C.pattern;
    // Regions: a pattern about a centre.
    const regions=new Map(),regionOf=new Int16Array(GG).fill(-1);
    for(let c=0;c<GG;c++){if(order[c]<0)continue;const key=patternAt(c)+'/'+owner[c];if(!regions.has(key))regions.set(key,{id:regions.size,pattern:patternAt(c),owner:owner[c],cells:[]});const r=regions.get(key);r.cells.push(c);regionOf[c]=r.id;}
    const regionList=[...regions.values()];
    // Sample classes along a line: 1 in the region, 2 water, 3 land by the water (passable to a bridge), 0 out.
    function classify(x,z,rid){
      if(wet(x,z))return 2;const c=cellAt(x,z);if(regionOf[c]===rid||rid===-2&&order[c]<0)return 1;
      if(order[c]>=0)return 4;
      return dist[c]<Gr.setback+2.2*gc?3:0;
    }
    const segs=[],bridges=[];let nameSeq=0;
    // Every street piece, hashed, so a walker can find a street of any district to join.
    const hash=new Map(),HB=40,hk=(x,z)=>Math.floor(x/HB)*100003+Math.floor(z/HB),covered=new Uint8Array(GG);
    function put(q){const {a,b}=q;for(const k of new Set([hk(...a),hk(...b),hk((a[0]+b[0])/2,(a[1]+b[1])/2)])){if(!hash.has(k))hash.set(k,[]);hash.get(k).push(q);}
      const rr=Math.max(gc,.5*bw),m=Math.ceil(rr/gc),c0=cellAt(a[0],a[1]),i0=c0%G,j0=(c0/G)|0;
      for(let dj=-m;dj<=m;dj++)for(let di=-m;di<=m;di++){const ii=i0+di,jj=j0+dj;if(ii>=0&&jj>=0&&ii<G&&jj<G&&(di*di+dj*dj)*gc*gc<=rr*rr+gc*gc)covered[jj*G+ii]=1;}}
    const near=(x,z,id,rad,par=-1)=>{let best=null;const i0=Math.floor(x/HB),j0=Math.floor(z/HB);
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const s of hash.get((i0+i)*100003+j0+j)||[]){if(s.walker>=0&&(s.walker===id||s.walker===par))continue;const p=proj(s.a,s.b,x,z);if(p.d<rad&&(!best||p.d<best.d))best=p;}return best;};
    function addLine(pts,cls,rid,o={}){
      // Densify, warp, classify; keep runs inside, bridge short water crossings, drop what is steep.
      const name=o.name??nameSeq++,step=Math.min(9,gc/3),P=[];
      for(let i=1;i<pts.length;i++){const [x0,z0]=pts[i-1],[x1,z1]=pts[i],m=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/step));for(let t=i===1?0:1;t<=m;t++)P.push([x0+(x1-x0)*t/m,z0+(z1-z0)*t/m]);}
      const Q=o.nowarp?P:P.map(p=>warp(p,o.warp??1)),K=Q.map(([x,z])=>classify(x,z,rid));
      const Y=Q.map(([x,z])=>ground(x,z));
      // Steep pieces are out (a stair, not a street).
      for(let i=1;i<Q.length;i++)if(K[i]===1&&K[i-1]===1&&Math.abs(Y[i]-Y[i-1])/Math.max(.1,Math.hypot(Q[i][0]-Q[i-1][0],Q[i][1]-Q[i-1][1]))>maxGrade)K[i]=0;
      // A street runs on a little into a neighbouring district (4), so districts meet at junctions; an arterial further.
      const ext=rid===-2?1.2*bl:cls===0?1.5*bl:cls===1?.8*bl:.45*bw,arc=[0];for(let i=1;i<Q.length;i++)arc.push(arc[i-1]+Math.hypot(Q[i][0]-Q[i-1][0],Q[i][1]-Q[i-1][1]));
      const inn=K.map(k=>k===1||o.keepAll&&k===4);
      { let last=-Infinity;for(let i=0;i<Q.length;i++){if(K[i]===1)last=arc[i];else if(K[i]===4&&arc[i]-last<=ext)inn[i]=true;}
        last=Infinity;for(let i=Q.length-1;i>=0;i--){if(K[i]===1)last=arc[i];else if(K[i]===4&&last-arc[i]<=ext)inn[i]=true;} }
      let run=[];const flush=()=>{for(let i=1;i<run.length;i++){const q={a:run[i-1],b:run[i],cls,name,dead:o.dead,walker:o.walker??-1};segs.push(q);put(q);}run=[];};
      for(let i=0;i<Q.length;i++){
        if(inn[i]){run.push(Q[i]);continue;}
        // A gap: find its end; bridge it when it is only shore and water, short enough, and allowed.
        if(K[i]===4){flush();continue;}
        let j=i;while(j<Q.length&&!inn[j]&&K[j]!==4)j++;
        const gap=K.slice(i,j),hasWater=gap.includes(2);
        if(j<Q.length&&run.length&&hasWater&&!gap.includes(0)){
          let a=i;while(K[a]!==2)a++;let b=j-1;while(K[b]!==2)b--;
          const A=Q[a-1],B=Q[b+1],len=Math.hypot(B[0]-A[0],B[1]-A[1]),allow=rid===-2?1:cls===0?.3+.7*bri:cls===1?.6*bri:.12*bri;
          const mid=[(A[0]+B[0])/2,(A[1]+B[1])/2],mk=fine(...mid),deep=(sea[mk]?0:lake[mk]||-Infinity)-ground(...mid)>.6;
          if(len>=20&&deep&&len<=bridgeMax*(cls===0?1.4:1)&&rnd()<allow&&!bridges.some(q=>Math.hypot((q.a[0]+q.b[0])/2-(A[0]+B[0])/2,(q.a[1]+q.b[1])/2-(A[1]+B[1])/2)<Math.max(140,bl*1.2)||crosses(q.a,q.b,A,B))){
            for(let t=i;t<a;t++)run.push(Q[t]);flush();
            bridges.push({a:A,b:B,cls,name});run=[B];for(let t=b+2;t<j;t++)run.push(Q[t]);
            // Landing in another district: run on into it far enough to meet its streets.
            for(let t=j;t<Q.length&&(K[t]===4||K[t]===1)&&arc[t]-arc[j]<=1.5*bl;t++)inn[t]=true;
            i=j-1;continue;
          }
        }
        flush();i=j-1;
      }
      flush();
    }
    const R2=(x,z,a)=>[x*Math.cos(a)-z*Math.sin(a),x*Math.sin(a)+z*Math.cos(a)];
    const extentOfRegion=(r,ox,oz,a)=>{let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;for(const c of r.cells){const [u,v]=R2(cx(c)-ox,cz(c)-oz,-a);u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);}const p=gc+warpA;return [u0-p,u1+p,v0-p,v1+p];};
    const hierStep=Math.round(10-6*C.hierarchy/100),clsOf=k=>k%hierStep===0?0:C.hierarchy>25&&k%Math.max(2,Math.round(hierStep/2))===0?1:2;
    // The grid's angle about a centre: along the water, turning to the contour as conformity rises.
    function angleAt(ox,oz,r){
      let a=L.th+Math.PI/2;
      const e=40,gx=ground(ox+e,oz)-ground(ox-e,oz),gz=ground(ox,oz+e)-ground(ox,oz-e);
      if(Math.hypot(gx,gz)/(2*e)>.02&&conf>.5){const ca=Math.atan2(gz,gx)+Math.PI/2;a=a+(((ca-a)%Math.PI+1.5*Math.PI)%Math.PI-Math.PI/2)*(conf-.5)*2;}
      return a+(1-reg)*.35*(rnd()-.5)+(r.owner>0?(rnd()-.5)*.5:0);
    }
    function grid(r,irregular){
      const s=sources[r.owner],ox=cx(s.c),oz=cz(s.c),a=angleAt(ox,oz,r),[u0,u1,v0,v1]=extentOfRegion(r,ox,oz,a),jit=(1-reg)*(irregular?.32:.18);
      const fam=(sp,along,lo,hi,a0,a1)=>{for(let k=Math.floor(lo/sp);k<=Math.ceil(hi/sp);k++){
        const off=k*sp+jit*sp*(rnd()-.5)*2,cls=clsOf(Math.abs(k));
        if(!irregular||cls===0){const pts=[];for(let t=a0;t<=a1+1;t+=Math.min(60,(a1-a0)/2)){const [x,z]=along?R2(t,off,a):R2(off,t,a);pts.push([x+ox,z+oz]);}addLine(pts,cls,r.id);continue;}
        // Irregular: pieces a few blocks long, each set a little aside and turned a little.
        let t=a0;while(t<a1){const len=(2+3*rnd())*(along?bl:bw)*1.6,sh=(rnd()-.5)*sp*.45*(1-reg+.3),tw=(rnd()-.5)*.14*(1.2-reg);
          const pts=[];for(let q=0;q<=6;q++){const tt=t+len*q/6,o2=off+sh+(tt-t)*Math.tan(tw);const [x,z]=along?R2(tt,o2,a):R2(o2,tt,a);pts.push([x+ox,z+oz]);}
          addLine(pts,cls,r.id);t+=len*(.92+.1*rnd());}
      }};
      fam(bw,true,v0,v1,u0,u1);fam(bl,false,u0,u1,v0,v1);
    }
    function radial(r,concentric){
      const s=sources[r.owner],ox=cx(s.c),oz=cz(s.c);let rmax=0;for(const c of r.cells)rmax=Math.max(rmax,Math.hypot(cx(c)-ox,cz(c)-oz));rmax+=gc+warpA;
      const ringStep=concentric?bw*1.15:Math.max(bl*1.5,150),a0=rnd()*6.283,spokes0=concentric?6:8;
      // Spokes double outward, so the blocks between them stay near the block length.
      let k=spokes0,r0=concentric?ringStep*.8:ringStep*.6;
      const lines=[];for(let t=0;t<k;t++)lines.push({a:a0+t*6.283/k,from:r0*.5,cls:0});
      for(let rr=r0;rr<rmax;rr+=ringStep){if(6.283*rr/k>(concentric?1.9:2.3)*bl){for(let t=0;t<k;t++)lines.push({a:a0+(t+.5)*6.283/k,from:rr,cls:k>=spokes0*2?2:1});k*=2;}}
      for(const q of lines){const pts=[];for(let rr=q.from;rr<=rmax+1;rr+=Math.min(40,(rmax-q.from)/2||40))pts.push([ox+Math.cos(q.a)*rr,oz+Math.sin(q.a)*rr]);if(pts.length>1)addLine(pts,q.cls,r.id);}
      let ring=0;for(let rr=r0;rr<rmax;rr+=ringStep,ring++){const pts=[],m=Math.max(24,Math.ceil(6.283*rr/24));for(let t=0;t<=m;t++){const a=a0+6.283*t/m;pts.push([ox+Math.cos(a)*rr,oz+Math.sin(a)*rr]);}addLine(pts,ring%3===1?(concentric?0:1):ring%3===2&&concentric?1:2,r.id);}
    }
    function linear(r){
      const f=L.feature,s=sources[r.owner],w0=L.W(cx(s.c),cz(s.c));let wl=Infinity,wh=-Infinity;for(const c of r.cells){const w=L.W(cx(c),cz(c));wl=Math.min(wl,w);wh=Math.max(wh,w);}
      wl-=gc+bl;wh+=gc+bl;const off0=Gr.setback+30,deep=Math.ceil((R*.5+300)/bw);
      for(const side of f.pt2?[f.pt,f.pt2]:[f.pt]){
        for(let k=0;k<=deep;k++){const pts=[];for(let w=wl;w<=wh;w+=30)pts.push(side(w,off0+k*bw));addLine(pts,k===0?0:k===1&&C.hierarchy>30?1:2,r.id,{warp:.5});}
        for(let w=w0-Math.ceil((w0-wl)/bl)*bl;w<=wh;w+=bl*(.85+.3*rnd())){const pts=[];for(let o=-20;o<=off0+deep*bw;o+=30)pts.push(side(w,o));addLine(pts,2,r.id,{warp:.5});}
      }
    }
    // Organic and curvilinear streets grow as walkers: they follow the contour as conformity asks, wander as
    // curvature asks, branch about every block length, and stop where they meet a street (a junction), leave the
    // region, or (suburban) run out as a cul-de-sac.
    function walkers(r,suburban){
      const s=sources[r.owner],inR=(x,z)=>!wet(x,z)&&regionOf[cellAt(x,z)]===r.id,urban=(x,z)=>!wet(x,z)&&order[cellAt(x,z)]>=0;
      const cells=r.cells.slice().sort((p,q)=>Math.hypot(cx(p)-cx(s.c),cz(p)-cz(s.c))-Math.hypot(cx(q)-cx(s.c),cz(q)-cz(s.c)));
      const queue=[],step=12,budget=r.cells.length*gc*gc/(suburban?bw*.9:bw*.75)*1.2,wn=PW.makeNoise(seed+r.id*7+11);let used=0,next=0;
      const seedAt=(c,cls)=>{const a0=rnd()*6.283,k=cls?2:(suburban?3:4);for(let t=0;t<k;t++)queue.push({x:cx(c),z:cz(c),h:a0+t*6.283/k,cls,len:cls?(3+3*rnd())*bl:R*1.2+400,id:walkerSeq++,parent:-1});};
      seedAt(cells[0],covered[cells[0]]?1:0);
      for(;;){
        if(!queue.length){
          // Seed again wherever the region has no street yet, nearest the centre first.
          while(next<cells.length&&(covered[cells[next]]||!inR(cx(cells[next]),cz(cells[next]))))next++;
          if(next>=cells.length||used>=budget)break;seedAt(cells[next],1);covered[cells[next]]=1;
        }
        queue.sort((p,q)=>p.cls-q.cls);const w=queue.shift();let {x,z,h}=w;const pts=[[x,z]];let since=0,walked=0,joined=false,outside=0,side=rnd()<.5?1:-1;
        const ph=rnd()*100;
        // A branch starting on a street already covered by others is not needed.
        if(w.parent>=0&&near(x+Math.cos(h)*bw*.6,z+Math.sin(h)*bw*.6,w.id,bw*.35,w.parent))continue;
        while(walked<w.len){
          // Heading: wander, and turn toward the contour on a slope.
          const e=25,gx=ground(x+e,z)-ground(x-e,z),gz=ground(x,z+e)-ground(x,z-e),gs=Math.hypot(gx,gz)/(2*e);
          h+=(suburban?.05:.09)*(.3+curv)*wn(walked/(suburban?260:140)+ph,w.id*.37)*2.2;
          if(gs>.015&&conf>0){let c=Math.atan2(gz,gx)+Math.PI/2;let d=((c-h)%(Math.PI)+1.5*Math.PI)%Math.PI-Math.PI/2;h+=d*Math.min(.35,conf*gs*4);}
          const nx=x+Math.cos(h)*step,nz=z+Math.sin(h)*step;
          // Out of the region: on into a neighbouring district a little way to meet its streets, else stop.
          if(!inR(nx,nz)){outside+=step;if(!urban(nx,nz)||outside>bw*.7){const q=walked>bl*.3?near(nx,nz,w.id,bw*.6,w.parent):null;if(q){pts.push([q.x+(q.x-x)*.02,q.z+(q.z-z)*.02]);joined=true;}break;}}
          else outside=0;
          if(Math.abs(ground(nx,nz)-ground(x,z))/step>maxGrade){h+=side*.5;if(walked>step*40)break;walked+=step*.5;continue;}
          const q=walked>bw*.6?near(nx,nz,w.id,bw*.42,walked<bw*1.5?w.parent:-1):null;
          if(q){pts.push([q.x+(q.x-nx)*.05,q.z+(q.z-nz)*.05]);joined=true;break;}
          pts.push([nx,nz]);x=nx;z=nz;walked+=step;since+=step;
          // Branch about every block length, one side or both.
          if(since>bl*(.8+.4*rnd())&&walked<w.len-bl*.5&&outside===0){since=0;
            for(const sd of [1,-1])if(rnd()<(suburban?.55:.7))queue.push({x,z,h:h+sd*(Math.PI/2+(rnd()-.5)*(suburban?.5:.9)),parent:w.id,cls:Math.min(2,w.cls+1),len:w.cls===0?R*.8+300:(suburban?2+3*rnd():1.5+4*rnd())*bl,id:walkerSeq++});
          }
        }
        if(pts.length>1){used+=walked;const dead=!joined&&suburban&&rnd()<.3+.7*C.culdesac/100;
          addLine(pts,w.cls,r.id,{nowarp:true,name:nameSeq++,dead,walker:w.id,keepAll:true});}
      }
    }
    let walkerSeq=0;
    // Laid-out patterns first, so the walkers of organic and suburban districts can join their streets.
    regionList.sort((p,q)=>(['organic','suburban'].includes(p.pattern)?1:0)-(['organic','suburban'].includes(q.pattern)?1:0));
    for(const r of regionList){
      if(r.cells.length<3)continue;
      ({grid:()=>grid(r,false),irregular:()=>grid(r,true),radial:()=>radial(r,false),concentric:()=>radial(r,true),linear:()=>linear(r),organic:()=>walkers(r,false),suburban:()=>walkers(r,true)})[r.pattern]();
    }
    // Roads between the centres and out to the map's edge, over the easiest ground, outside the built area.
    function path(c0,c1){
      const cost=new Float64Array(GG).fill(Infinity),prev=new Int32Array(GG).fill(-1),heap=new Heap();cost[c0]=0;heap.push(c0,0);
      while(heap.size){const [c,d]=heap.pop();if(c===c1)break;if(d>cost[c])continue;const i=c%G,j=(c/G)|0;
        for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){if(!di&&!dj)continue;const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=G||jj>=G)continue;const q=jj*G+ii;
          const w=Gr.water[q]?8:1+40*Gr.slope[q]*Gr.slope[q]+(order[q]>=0?.4:0),nd=d+gc*(di&&dj?1.4142:1)*w;if(nd<cost[q]){cost[q]=nd;prev[q]=c;heap.push(q,nd);}}}
      if(prev[c1]<0&&c1!==c0)return null;const out=[];for(let c=c1;c>=0;c=prev[c])out.push([cx(c),cz(c)]);return smooth(simplify(out.reverse(),gc*1.2));
    }
    const links=[];
    for(let i=1;i<sources.length;i++)if(sources[i].kind==='satellite'||sources[i].kind==='district')links.push([sources[0].c,sources[i].c]);
    { const m=sources[0].c,edgeC=(x,z)=>cellAt(Math.max(-span/2+gc,Math.min(span/2-gc,x)),Math.max(-span/2+gc,Math.min(span/2-gc,z)));
      // An island: a road round the coast wherever the town is not, tied to the town at both ends, and one over the middle to it.
      if(L.isle){const N=180,ring=Array.from({length:N},(_,i)=>{const a=i/N*2*Math.PI,q=L.isle(a)-Math.max(70,.09*L.Rk),x=q*Math.cos(a),z=q*Math.sin(a),c=cellAt(x,z);return {x,z,c,free:order[c]<0&&!Gr.water[c]};}),first=ring.findIndex(q=>!q.free);
        if(first>=0){let run=[];const lay=()=>{if(run.length>7){const go=(q,to)=>{const p=path(m,q.c);if(p&&p.length>1){p[p.length-1]=[q.x,q.z];addLine(p,to,-2,{nowarp:true,name:'hw'+nameSeq++});}};
            addLine(smooth(run.filter((q,i)=>i%2===0||i===run.length-1).map(q=>[q.x,q.z])),1,-2,{nowarp:true,name:'hw'+nameSeq++});go(run[0],1);go(run[run.length-1],1);if(run.length>40)go(run[Math.floor(run.length/2)],1);}run=[];};
          for(let i=1;i<=N;i++){const q=ring[(first+i)%N];if(q.free)run.push(q);else lay();}lay();}}
      const far=span;if(!L.isle)for(const [du,dw] of [[-1,0],[0,1],[0,-1]]){const [x,z]=L.at(du*far,dw*far);const e=edgeC(x,z);if(!Gr.water[e])links.push([m,e]);} }
    for(const [a,b] of links){const p=path(a,b);if(p&&p.length>1)addLine(p,0,-2,{nowarp:true,name:'hw'+nameSeq++});}
    return {segs,bridges,regionList,bl,bw};
  }
  function crosses(a,b,c,d){const o=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));return o(a,b,c)!==o(a,b,d)&&o(c,d,a)!==o(c,d,b);}
  function proj(a,b,x,z){const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));const px=a[0]+t*dx,pz=a[1]+t*dz;return {x:px,z:pz,t,d:Math.hypot(x-px,z-pz)};}
  function simplify(pts,tol){if(pts.length<3)return pts;let best=0,at=0;const a=pts[0],b=pts.at(-1);for(let i=1;i<pts.length-1;i++){const d=proj(a,b,...pts[i]).d;if(d>best){best=d;at=i;}}
    return best>tol?[...simplify(pts.slice(0,at+1),tol).slice(0,-1),...simplify(pts.slice(at),tol)]:[a,b];}
  function smooth(pts){for(let r=0;r<2;r++){if(pts.length<3)break;const o=[pts[0]];for(let i=0;i<pts.length-1;i++){const [a,b]=[pts[i],pts[i+1]];o.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);}o.push(pts.at(-1));pts=o;}return pts;}
  /* ------------------------------------------------------------------ the road graph
   * Segments are cut where they cross, ends a few metres from a street join it, points closer than the tolerance are
   * one junction. Then short stubs go, dead ends stay as cul-de-sacs as often as asked (else go back to the junction),
   * some local links go as the connectivity asks, and the network is the largest connected piece, with nearby
   * pieces joined to it by a short link. */
  function graph2(C,L,S,seed){
    const rnd=random(seed*41+3),{segs,bridges}=S,tol=3,HB=48;
    const all=[...segs.filter(s=>Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1])>.5),...bridges.map(b=>({...b,bridge:true}))];
    const hash=new Map(),hk=(i,j)=>i*100003+j;
    all.forEach((s,id)=>{s.cuts=[0,1];const i0=Math.floor(Math.min(s.a[0],s.b[0])/HB),i1=Math.floor(Math.max(s.a[0],s.b[0])/HB),j0=Math.floor(Math.min(s.a[1],s.b[1])/HB),j1=Math.floor(Math.max(s.a[1],s.b[1])/HB);
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const k=hk(i,j);if(!hash.has(k))hash.set(k,[]);hash.get(k).push(id);}});
    const seen=new Int32Array(all.length).fill(-1);
    for(let id=0;id<all.length;id++){
      const s=all[id],i0=Math.floor((Math.min(s.a[0],s.b[0])-tol)/HB),i1=Math.floor((Math.max(s.a[0],s.b[0])+tol)/HB),j0=Math.floor((Math.min(s.a[1],s.b[1])-tol)/HB),j1=Math.floor((Math.max(s.a[1],s.b[1])+tol)/HB);
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++)for(const q of hash.get(hk(i,j))||[]){
        if(q<=id||seen[q]===id)continue;seen[q]=id;const t=all[q];if(s.bridge&&t.bridge)continue;
        const rx=s.b[0]-s.a[0],rz=s.b[1]-s.a[1],qx=t.b[0]-t.a[0],qz=t.b[1]-t.a[1],den=rx*qz-rz*qx;
        if(Math.abs(den)>1e-9){const ax=t.a[0]-s.a[0],az=t.a[1]-s.a[1],u=(ax*qz-az*qx)/den,v=(ax*rz-az*rx)/den;
          if(u>1e-6&&u<1-1e-6&&v>1e-6&&v<1-1e-6){if(s.bridge||t.bridge){(s.bridge?t:s).drop=true;continue;}s.cuts.push(u);t.cuts.push(v);continue;}}
        // An end near the other segment's middle: a T junction.
        for(const [A,B,P] of [[s,t,s.a],[s,t,s.b],[t,s,t.a],[t,s,t.b]]){if(B.bridge)continue;const p=proj(B.a,B.b,...P);if(p.d<tol&&p.t>.01&&p.t<.99)B.cuts.push(p.t);}
      }
    }
    // Nodes: points merged within the tolerance.
    const nodes=[],nh=new Map(),NB=tol*2;
    function nodeAt(x,z){const i=Math.floor(x/NB),j=Math.floor(z/NB);let best=-1,bd=tol;
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const k of nh.get(hk(i+a,j+b))||[]){const d=Math.hypot(nodes[k].x-x,nodes[k].z-z);if(d<bd){bd=d;best=k;}}
      if(best>=0)return best;nodes.push({x,z,e:[]});const k=hk(i,j);if(!nh.has(k))nh.set(k,[]);nh.get(k).push(nodes.length-1);return nodes.length-1;}
    // Bridge ends first, so they keep their exact places.
    const order=[...all.filter(s=>s.bridge),...all.filter(s=>!s.bridge)];
    const edges=[],ek=new Map();
    for(const s of order){
      if(s.drop)continue;const cuts=[...new Set(s.cuts)].sort((a,b)=>a-b);let prev=null;
      for(const t of cuts){const k=nodeAt(s.a[0]+(s.b[0]-s.a[0])*t,s.a[1]+(s.b[1]-s.a[1])*t);
        if(prev!==null&&prev!==k){const key=Math.min(prev,k)+'/'+Math.max(prev,k);if(!ek.has(key)){const e={a:prev,b:k,cls:s.cls,name:s.name,bridge:!!s.bridge,dead:s.dead,on:true};ek.set(key,e);edges.push(e);nodes[prev].e.push(e);nodes[k].e.push(e);}else if(s.cls<ek.get(key).cls)ek.get(key).cls=s.cls;}
        prev=k;}
    }
    const other=(e,k)=>e.a===k?e.b:e.a,deg=k=>nodes[k].e.reduce((s,e)=>s+(e.on?1:0),0),len=e=>Math.hypot(nodes[e.a].x-nodes[e.b].x,nodes[e.a].z-nodes[e.b].z);
    // Connectivity: some local links between junctions go.
    for(const e of edges)if(e.on&&!e.bridge&&e.cls===2&&rnd()<(1-C.connect/100)*.3&&deg(e.a)>=3&&deg(e.b)>=3)e.on=false;
    // Dead ends: walk each back to its junction; keep it as a cul-de-sac or take it away.
    const keepDead=C.culdesac/100,bl=S.bl;
    for(let pass=0;pass<3;pass++)for(let k=0;k<nodes.length;k++){
      if(deg(k)!==1)continue;const chain=[];let at=k,from=null,total=0,dead=false;
      for(;;){const e=nodes[at].e.find(e=>e.on&&e!==from);if(!e)break;chain.push(e);total+=len(e);dead=dead||e.dead;if(e.bridge){chain.length=0;break;}from=e;at=other(e,at);if(deg(at)!==2)break;}
      if(!chain.length)continue;
      const keep=total>Math.max(30,.35*bl)&&total<4*bl&&(dead||rnd()<keepDead*(pass?0:1));
      if(!keep)for(const e of chain)e.on=false;else for(const e of chain)e.keep=true;
    }
    // A bridge whose end is left alone goes with it.
    for(const e of edges)if(e.on&&e.bridge&&(deg(e.a)<2||deg(e.b)<2))e.on=false;
    // Components; join the larger pieces to the main one, else drop them.
    function components(){const comp=new Int32Array(nodes.length).fill(-1),sizes=[];
      for(let k=0;k<nodes.length;k++){if(comp[k]>=0||!deg(k))continue;const id=sizes.length;let total=0;const st=[k];comp[k]=id;while(st.length){const a=st.pop();for(const e of nodes[a].e){if(!e.on)continue;total+=len(e)/2;const b=other(e,a);if(comp[b]<0){comp[b]=id;st.push(b);}}}sizes.push(total);}
      return {comp,sizes};}
    let {comp,sizes}=components(),main=sizes.indexOf(Math.max(...sizes,0));
    const wet=(x,z)=>{const k=L.n*Math.round((z+L.span/2)/L.cell)+Math.round((x+L.span/2)/L.cell);return L.sea[k]||L.lake[k]||L.H[k]<=.4;};
    const mainNodes=[];for(let k=0;k<nodes.length;k++)if(comp[k]===main)mainNodes.push(k);
    const MB=200,mh=new Map();for(const k of mainNodes){const key=hk(Math.floor(nodes[k].x/MB),Math.floor(nodes[k].z/MB));if(!mh.has(key))mh.set(key,[]);mh.get(key).push(k);}
    for(let c=0;c<sizes.length;c++){
      if(c===main||sizes[c]<60)continue;let best=null;
      for(let k=0;k<nodes.length;k++){if(comp[k]!==c)continue;const i=Math.floor(nodes[k].x/MB),j=Math.floor(nodes[k].z/MB);
        for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const m of mh.get(hk(i+a,j+b))||[]){const d=Math.hypot(nodes[k].x-nodes[m].x,nodes[k].z-nodes[m].z);if(d<Math.max(1.6*bl,140)&&(!best||d<best.d))best={k,m,d};}}
      if(!best)continue;const A=nodes[best.k],B=nodes[best.m];let dry=true;for(let t=0;t<=1;t+=4/best.d)if(wet(A.x+(B.x-A.x)*t,A.z+(B.z-A.z)*t)){dry=false;break;}
      if(!dry)continue;const e={a:best.k,b:best.m,cls:1,name:'link'+c,on:true};edges.push(e);A.e.push(e);B.e.push(e);
    }
    ({comp,sizes}=components());main=sizes.indexOf(Math.max(...sizes,0));
    for(const e of edges)if(e.on&&comp[e.a]!==main)e.on=false;
    return {nodes,edges:edges.filter(e=>e.on),other,len};
  }

  /* ------------------------------------------------------------------ roads, names and places
   * The graph becomes roads: runs between junctions of one street, a bridge always a road of its own (two points,
   * straight). Widths by class: arterial, collector, local. */
  const NAMES={
    maritime:['Water','Harbour','Barrington','Hollis','Lower Water','Spring Garden','Agricola','Gottingen','Brunswick','Morris','Inglis','South Park','Robie','Quinpool','Young','Cunard','Almon','Russell','Kempt','Windsor','Oxford','Bayers','Chebucto','Dutch Village','Herring Cove','Purcell','Fairview','Joseph Howe','Lady Hammond','Bedford','Kearney','Lacewood','Crichton','Portland','Pleasant','Victoria','Dartmouth','Wyse','Prince Albert','Ochterloney','King','Queen','Pine','Birch','Spruce','Tamarack','Juniper','Alder','Fundy','Minas','Cobequid','Shubie','Sackville','Cole Harbour','Eastern Passage','Mill Cove','Lighthouse','Schooner','Lunenburg','Fisherman'],
    newengland:['Main','Elm','Maple','Church','School','Mill','Pleasant','Highland','Union','Summer','Winter','Chestnut','Oak','Prospect','Pearl','Court','Federal','Academy','Orchard','Meadow','River','Bridge','Depot','Spring','Green','Washington','Central','Locust','Linden','Walnut','Westwood','Gaspereau','Acadia','Highland','Seminary','Earnscliffe','Gaspereau','Main','Front','Willow'],
    european:['Market','Castle','Abbey','Cathedral','Guild','Bakers','Weavers','Tanners','Chapel','Bridge','Mill','Priory','Old Town','Gate','Wall','Tower','Fountain','Linden','Rose','Lily','Kings','Queens','Princes','Bishop','Canal','Quay','Ferry','Corn','Hay','Wool','Salt','Brewers','Cloth','Silver','Goldsmiths','Lamb','Swan','Crown','Anchor','Bell'],
    contemporary:['Commerce','Enterprise','Gateway','Parkway','Heritage','Lakeview','Ridgeview','Sunrise','Sunset','Meadowlark','Willowbrook','Stonegate','Brookside','Fox Run','Deer Path','Aspen','Cedar','Hawthorn','Magnolia','Sycamore','Prairie','Summit','Horizon','Pinnacle','Legacy','Vista','Crestwood','Fairway','Harvest','Liberty','Pioneer','Silverbirch','Timberline','Westbrook','Eastgate','Northfield','Southgate','Riverbend','Millstone','Kingsway'],
    nordic:['Hamn','Strand','Kyrk','Torg','Skol','Kvarn','Bro','Berg','Dal','Skog','Sjö','Ek','Björk','Gran','Lind','Al','Rönn','Ask','Fiskar','Sill','Norr','Söder','Väster','Öster','Kungs','Drottning','Prins','Mästar','Smed','Bryggar','Torp','Gård','Hag','Vik','Näs','Holm','Udde','Fyr','Varv','Lots'],
    mediterranean:['Marina','Porto','Faro','Chiesa','Mercato','Fontana','Olivo','Limone','Vigna','Cipresso','Mulino','Castello','Torre','Mare','Sole','Luna','Stella','Rosa','Garibaldi','Roma','Venezia','Genova','Napoli','Duomo','Piazza','Pescatori','Scogliera','Ginestra','Mirto','Alloro','Fico','Mandorlo','Arancio','Salina','Belvedere','Panorama','Collina','Valle','Ponte','Porta'],
    industrial:['Dock','Foundry','Forge','Pier','Coke Oven','Steel','Rail','Station','Furnace','Yard','Mill','Wharf','Collier','Mine','Shipyard','Ballast','Freight','Crane','Anvil','Quarry','Esplanade','Charlotte','George','Townsend','Prince','Victoria','Whitney','Ashby','Pitt','Dorchester','Bentinck','Falmouth','Argyle','Kings','Reserve','Grand Lake','Lingan','Glace Bay','Westmount','Coxheath'],
    metro:['Central','Grand','Union','Liberty','Lakeshore','Commerce','Financial','Market','Bay','Front','King','Queen','University','College','Dundas','Spadina','Bathurst','Yonge','Bloor','Eglinton','Lawrence','Sheppard','Finch','Steeles','Jarvis','Church','Sherbourne','Parliament','Broadview','Pape','Danforth','Gerrard','Richmond','Adelaide','Wellington','Simcoe','York','Avenue','Harbourfront','Exhibition']};
  const SUFFIX={0:['Road','Avenue','Boulevard','Way'],1:['Street','Avenue','Road'],2:['Street','Street','Lane','Place','Row'],suburban:['Drive','Crescent','Close','Court','Way']};
  function roads2(C,G2,seed){
    const {nodes,edges,other,len}=G2,rnd=random(seed*53+1),pool=NAMES[C.style]||NAMES.maritime,names=new Map(),used=new Map();
    const half=cls=>cls===0?(C.hierarchy>70?7.2:6):cls===1?4.5:3.4;
    function nameFor(id,cls,suburban){if(names.has(id))return names.get(id);let base;
      for(let t=0;t<8;t++){base=pool[Math.floor(rnd()*pool.length)];if(!used.has(base))break;}
      const k=(used.get(base)||0)+1;used.set(base,k);const sfx=suburban&&cls===2?SUFFIX.suburban:SUFFIX[cls];
      const nm=base+' '+sfx[Math.floor(rnd()*sfx.length)]+(k>1?' '+['','','II','III','IV','V','VI','VII'][Math.min(7,k)]:'');names.set(id,nm);return nm;}
    const roads=[],done=new Set(),deg=k=>nodes[k].e.filter(e=>e.on).length;
    const at=k=>[Math.round(nodes[k].x*100)/100,Math.round(nodes[k].z*100)/100];
    for(const e of edges)if(e.bridge){done.add(e);roads.push({city:true,line:[at(e.a),at(e.b)],half:half(Math.min(1,e.cls)),paved:true,name:nameFor(e.name,e.cls)+' Bridge',bridge:true});}
    for(const e0 of edges){
      if(done.has(e0))continue;done.add(e0);
      // Grow both ways through plain junctions (two links, same street).
      const ext=(from,e)=>{const line=[];let at0=from,cur=e;for(;;){const k=other(cur,at0);if(deg(k)!==2)break;const nx=nodes[k].e.find(q=>q.on&&q!==cur);if(!nx||done.has(nx)||nx.bridge||nx.name!==e0.name)break;done.add(nx);line.push(nx);at0=k;cur=nx;}return line;};
      const fw=ext(e0.a,e0),bw=ext(e0.b,e0);
      // Rebuild the node sequence.
      let seq=[e0.a,e0.b];
      for(const e of fw)seq.push(other(e,seq.at(-1)));
      for(const e of bw)seq.unshift(other(e,seq[0]));
      const cls=Math.min(e0.cls,...fw.map(e=>e.cls),...bw.map(e=>e.cls)),suburban=C.pattern==='suburban'||C.pattern==='historic';
      roads.push({city:true,line:simplify(seq.map(at),.5),half:half(cls),paved:true,name:nameFor(e0.name,cls,suburban),bridge:false,cls});
    }
    return roads;
  }
  /* ------------------------------------------------------------------ buildings
   * Lots along each street's frontage, both sides: their width, depth, set-back and height from the district, the
   * period the ground was built in, the density settings and the style; a building is kept when it stands on dry,
   * gentle ground in its district, clear of every street and of its neighbours. A large city's lots widen into
   * larger buildings so the whole stays within what a browser draws (about twelve thousand). */
  const PALETTE={
    maritime:['#c7d0cb','#b7644c','#e4d4ad','#71929b','#b6b2a6','#e9e2d6','#3e5f7a','#c9a43b','#8c3b35','#f1ede2'],
    newengland:['#f1efe8','#e2ded3','#c9c3b4','#8d3b32','#5d6b70','#efe6cf','#a9a497'],
    european:['#d9c6a5','#c99a6e','#b5694a','#e8dcc2','#a8a294','#cfb07a','#9b5b45'],
    contemporary:['#c9c5bd','#8f8a82','#d8d2c4','#6f7378','#b49a7c','#e2dfd8'],
    nordic:['#a83a2c','#e2c044','#efe9dc','#2f4858','#7a8b6f','#c5672f','#f2efe6'],
    mediterranean:['#f2ead9','#e7c9a0','#d98e5a','#f6f1e7','#c46a4a','#e9d8b4'],
    industrial:['#8a999b','#a25344','#7b6f63','#b3b8b5','#5e6a6e','#9c8b74'],
    metro:['#9faeb6','#b7c4cc','#6d7f8b','#d4d8da','#43525c','#c3b9aa']};
  const TOWER={maritime:['#9faeb6','#b7b1a6','#a27461','#cad2d3'],metro:['#7f97a6','#a9bcc7','#58697a','#c9d3d8','#3f4c57'],contemporary:['#93a3ab','#b9c1c3','#6f7c84','#d6d3cb']};
  /* The facade family a building is dressed in (osm.js buildMesh and the facade shaders): 0 plain, 1 classical (cornice,
   * string course, corner quoins, tall windows with lintels), 2 Victorian commercial (cornice, arched upper windows),
   * 3 Art Deco (piers between the bays, set-back tiers), 4 modern (ribbon windows and floor bands), 5 Mediterranean
   * (shutters, a deep cornice, a plinth), 6 Nordic (plain render, framed windows), 7 industrial (brick piers, large
   * many-paned windows). By the city's style, the period built in and the district. */
  const FACADES=['plain','classical','victorian','deco','modern','mediterranean','nordic','industrial'];
  function facadeOf(style,per,d,tower,height){
    // per: 0 before 1800, 1 1800–1900, 2 1900–1945, 3 1945–1980, 4 1980–2010, 5 since 2010
    const home=d===D_.residential,main=d===D_.centre||d===D_.market;
    if(d===D_.industrial||d===D_.port)return per>=3?4:7;
    if(tower)return per<=2||height>60&&style==='metro'&&per===3?3:4;
    if(per>=3)return home&&per===3?6:4;
    if(style==='mediterranean')return 5;
    if(style==='nordic')return per===2&&main?3:6;
    if(style==='industrial')return 7;
    if(per===2)return main&&(style==='metro'||style==='contemporary')?3:home?1:2;
    if(style==='european'||d===D_.civic||per===0)return 1;
    return main?2:1;
  }
  function build2(C,L,Gr,Z,roads,seed){
    const {span,H,sea,lake,n,cell,R}=L,{cellAt,period,order}=Gr,{zones,Rd,cd}=Z,rnd=random(C.arch*7+seed),lotR=random(seed*61+9);
    const fine=(x,z)=>Math.min(n-1,Math.max(0,Math.round((z+span/2)/cell)))*n+Math.min(n-1,Math.max(0,Math.round((x+span/2)/cell)));
    const ground=(x,z)=>{const i=Math.min(n-1.001,Math.max(0,(x+span/2)/cell)),j=Math.min(n-1.001,Math.max(0,(z+span/2)/cell)),k=Math.floor(i)+n*Math.floor(j),a=i%1,b=j%1;return (H[k]*(1-a)+H[k+1]*a)*(1-b)+(H[k+n]*(1-a)+H[k+n+1]*a)*b;};
    // Street segments, hashed, for clearance.
    const RB=40,rh=new Map(),hk=(i,j)=>i*100003+j,segs=[];
    for(const r of roads)for(let i=1;i<r.line.length;i++){const a=r.line[i-1],b=r.line[i],s={a,b,half:r.half,bridge:r.bridge};segs.push(s);
      const i0=Math.floor((Math.min(a[0],b[0])-12)/RB),i1=Math.floor((Math.max(a[0],b[0])+12)/RB),j0=Math.floor((Math.min(a[1],b[1])-12)/RB),j1=Math.floor((Math.max(a[1],b[1])+12)/RB);
      for(let x=i0;x<=i1;x++)for(let z=j0;z<=j1;z++){const k=hk(x,z);if(!rh.has(k))rh.set(k,[]);rh.get(k).push(s);}}
    const clear=(x,z,m)=>{for(const s of rh.get(hk(Math.floor(x/RB),Math.floor(z/RB)))||[])if(proj(s.a,s.b,x,z).d<s.half+m)return false;return true;};
    // A footprint is clear when no street centreline comes within its half width and the margin of any wall.
    const clearOf=(P,m)=>{const xs=P.map(p=>p[0]),zs=P.map(p=>p[1]),seen=new Set();
      for(let i=Math.floor(Math.min(...xs)/RB);i<=Math.floor(Math.max(...xs)/RB);i++)for(let j=Math.floor(Math.min(...zs)/RB);j<=Math.floor(Math.max(...zs)/RB);j++)
        for(const s of rh.get(hk(i,j))||[]){if(seen.has(s))continue;seen.add(s);if(polySegDist(P,s.a,s.b)<s.half+m)return false;}
      return true;};
    const bh=new Map(),BB=30,placed=[];
    const overlaps=(P)=>{const xs=P.map(p=>p[0]),zs=P.map(p=>p[1]),i0=Math.floor(Math.min(...xs)/BB),i1=Math.floor(Math.max(...xs)/BB),j0=Math.floor(Math.min(...zs)/BB),j1=Math.floor(Math.max(...zs)/BB);
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++)for(const q of bh.get(hk(i,j))||[])if(satOverlap(P,q))return true;return false;};
    const addHash=P=>{const xs=P.map(p=>p[0]),zs=P.map(p=>p[1]);for(let i=Math.floor(Math.min(...xs)/BB);i<=Math.floor(Math.max(...xs)/BB);i++)for(let j=Math.floor(Math.min(...zs)/BB);j<=Math.floor(Math.max(...zs)/BB);j++){const k=hk(i,j);if(!bh.has(k))bh.set(k,[]);bh.get(k).push(P);}};
    const dens=100/C.density,resid=C.resid/100,style=C.style;
    // The lot a district and period ask for: [lot width, building width, depth, set-back, height].
    function lot(d,per,f){
      const r=lotR;
      switch(d){
        case D_.centre:{const tall=C.height*Math.pow(Math.max(0,1-f),1.6)*(.35+.65*Math.pow(r(),.7));return [18+14*r(),0,16+16*r(),1.2,Math.max(10,Math.min(C.height,9+tall))];}
        case D_.market:return [14+10*r(),0,13+8*r(),1.5,7+3.2*Math.floor(1+r()*Math.min(4,1+C.height/30))];
        case D_.port:return [38+24*r(),0,22+14*r(),4,7+4*r()];
        case D_.industrial:return [46+34*r(),0,26+20*r(),6,8+6*r()];
        case D_.civic:return [36+24*r(),0,22+14*r(),6,11+9*r()];
        default:{
          // Homes: terraces and close-set houses before 1900, wider lots to 1945, suburban lots after, then
          // townhouse rows and low apartments; residential density shrinks lots and adds storeys.
          const apt=per>=3&&r()<resid*(per===5?.55:.22);
          if(apt)return [30+16*r(),26+10*r(),13+5*r(),5,10+3*Math.floor(r()*(2+resid*4))];
          if(per<=1){const terr=style==='maritime'||style==='european'||style==='nordic'||style==='mediterranean';return [terr?7.5+3*r():10+4*r(),terr?-.5:8+3*r(),10+4*r(),1.5+2.5*r(),6+3*r()+(resid>.5?3:0)];}
          if(per===2)return [13+5*r()-resid*3,8+4*r(),9+4*r(),4+3*r(),6+3*r()];
          return [(24+8*r())*(1.2-resid*.5),11+5*r(),9+4*r(),7+4*r(),4.5+3*r()];
        }
      }
    }
    // Budget: the frontage over the lots it would take.
    let frontage=0;for(const s of segs)if(!s.bridge)frontage+=2*Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);
    const budget=12000,scale=Math.max(1,Math.sqrt(frontage/(18*dens)/budget));
    const buildings=[],parcels=[],pal=PALETTE[style]||PALETTE.maritime,tow=TOWER[style]||TOWER.contemporary;
    // Massing draws on each lot's own stream (the city's seed and the lot), and decides by the lot's height before the
    // architecture seed varies it: a city's lots, colours and heights stay as they were before it, and a new
    // architecture seed restyles the same plans.
    // The building's footprint and tiers (1.92): an L or U plan on a deep lot, a cut corner in the centre, a podium and
    // a tower set back above it, a top floor set back from the street. Local plan: s along the street, t away from it
    // (t = -d/2 is the street face). Upper tiers are parts (OSM's building:part): minHeight, inside the footprint.
    function massing(b,{d,per,tower,ux,uz,nx,nz,ht,apt},r,more){
      const w=b.w/2,dd=b.depth/2,cx=b.x,cz=b.z,at=([s,t])=>[Math.round((cx+ux*s+nx*t)*100)/100,Math.round((cz+uz*s+nz*t)*100)/100];
      const ring=L=>{const q=L.map(at);q.push(q[0].slice());return [q];};
      b.facade=facadeOf(style,per,d,tower,ht);
      const civic=d===D_.civic,centre=d===D_.centre||d===D_.market,deep=b.depth>=17&&b.w>=20;
      let plan=null,notch=null;
      if((apt||civic||centre&&!tower)&&deep&&r()<(civic?.6:apt?.5:.3)){
        // The notch of a U starts behind the lot's centre, so the centre stays inside the building.
        const a=Math.max(7,Math.min(b.w*.3,11)),t0=Math.max(1,-dd+Math.max(7,Math.min(b.depth*.45,12)));
        if(b.w-2*a>=6&&r()<(style==='european'||style==='mediterranean'||civic?.65:.35))
          plan=[[-w,-dd],[w,-dd],[w,dd],[w-a,dd],[w-a,t0],[-w+a,t0],[-w+a,dd],[-w,dd]],b.form='U',notch={a,t0};
        else{const sd=r()<.5?1:-1,s0=sd*(w-Math.max(7,b.w*.45));plan=sd>0?[[-w,-dd],[w,-dd],[w,t0],[s0,t0],[s0,dd],[-w,dd]]:[[-w,-dd],[w,-dd],[w,dd],[s0,dd],[s0,t0],[-w,t0]];b.form='L';}
      }else if(centre&&!tower&&b.w>=14&&r()<.28){
        const c=Math.min(4,b.w*.2),sd=r()<.5?1:-1;
        plan=sd>0?[[-w,-dd],[w-c,-dd],[w,-dd+c],[w,dd],[-w,dd]]:[[-w+c,-dd],[w,-dd],[w,dd],[-w,dd],[-w,-dd+c]];b.form='chamfer';
      }
      if(plan)b.rings=ring(plan);
      const out=[b],part=(k,inS,inT,back,lo,hi)=>{const s0=-w+inS,s1=w-inS,t0=-dd+inT,t1=dd-back;if(s1-s0<6||t1-t0<6)return;
        const [px,pz]=at([(s0+s1)/2,(t0+t1)/2]);
        out.push({...b,id:b.id+'-'+k,x:px,z:pz,w:s1-s0,depth:t1-t0,rings:ring([[s0,t0],[s1,t0],[s1,t1],[s0,t1]]),minHeight:Math.round(lo*10)/10,height:Math.round(hi*10)/10,form:'tier',part:true});};
      if(tower){
        // A podium to the street wall, the tower set back above it; the tallest step back again near the top.
        const pod=Math.min(b.height*.4,9+3.5*Math.floor(r()*3)),H0=b.height;b.height=Math.round(pod*10)/10;
        const inS=Math.max(2,b.w*(.12+.1*r())),inT=Math.max(3,b.depth*(.15+.1*r()));
        if(ht>50&&r()<.6){const k=.72+.12*r();part(1,inS,inT,inS*.6,pod-1.2,H0*k);part(2,inS*1.7,inT*1.6,inS*1.2,H0*k-1.2,H0);}
        else part(1,inS,inT,inS*.6,pod-1.2,H0);
      }else if(!plan&&(centre||apt)&&ht>=14&&per>=3&&r()<.45){
        // A top floor set back from the street.
        const top=3.2,H0=b.height;b.height=Math.round((H0-top)*10)/10;part(1,.8,2.4,.8,H0-top-1.2,H0);
      }
      /* MORE SHAPE (4.8, buildgen.js): rounded and cut corners, pavilions, terraces, a court, a tower's shaft and crown, a
       * house's ell. Drawn from a stream of its own (`more`), after everything above and inside the lot it was given, so the
       * lots, the colours and the draws above are as they were; with massing at 0 nothing is asked. */
      if(BG&&more&&C.massing>0){
        const district=civic?'civic':d===D_.centre?'centre':d===D_.market?'market':d===D_.residential?'residential':'works';
        out.push(...BG.articulate({b,parts:out.slice(1),plan,notch,w:b.w,depth:b.depth},{district,family:b.facade,tower,home:d===D_.residential&&!apt,apt,per,style,ht,
          at,world:ring,local:([x,z])=>[(x-cx)*ux+(z-cz)*uz,(x-cx)*nx+(z-cz)*nz]},more,C.massing/100));
      }
      return out;
    }
    // Core first: streets by how early their ground was built.
    const list=roads.filter(r=>!r.bridge).map(r=>{const m=r.line[Math.floor(r.line.length/2)];return {r,o:order[cellAt(m[0],m[1])]};}).sort((a,b)=>(a.o<0?1e9:a.o)-(b.o<0?1e9:b.o));
    for(const {r} of list){
      // Lots by arc length along the whole street, junction to junction; each faces the chord across its frontage.
      if(parcels.length>=budget)break;
      const arc=[0];for(let i=1;i<r.line.length;i++)arc.push(arc[i-1]+Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]));
      const Lt=arc.at(-1);if(Lt<20)continue;
      const at=t=>{let i=1;while(i<arc.length-1&&arc[i]<t)i++;const a=r.line[i-1],b=r.line[i],f=(t-arc[i-1])/Math.max(1e-6,arc[i]-arc[i-1]);return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];};
      for(const side of [1,-1]){
        let t=8+lotR()*4;
        while(t<Lt-8&&parcels.length<budget){
            const [px,pz]=at(t),q=at(Math.min(Lt,t+10)),l0=Math.hypot(q[0]-px,q[1]-pz)||1,nx0=-(q[1]-pz)/l0*side,nz0=(q[0]-px)/l0*side;
            const c=cellAt(px+nx0*(r.half+10),pz+nz0*(r.half+10)),d=zones[c];
            if(!d||d===D_.park||d===D_.vacant){t+=10;continue;}
            const per=Math.max(0,period[c]),f=Math.min(1,cd[c]/Rd);
            let [lw,bw,dp,sb,ht]=lot(d,per,f);const big=d===D_.residential||d===D_.market;
            lw*=dens*(big?scale:Math.sqrt(scale));bw=bw<0?lw+bw:bw>0?Math.min(lw-2,bw*(big?Math.min(scale,2.4):1)):lw-1.2;dp*=big?Math.min(Math.sqrt(scale),1.7):1;
            if(t+lw>Lt-8)break;
            const p1=at(t+lw),cl=Math.hypot(p1[0]-px,p1[1]-pz)||1,ux=(p1[0]-px)/cl,uz=(p1[1]-pz)/cl,nx=-uz*side,nz=ux*side,[mx,mz]=at(t+lw/2);
            // Set back from the street where it bows out toward the lot.
            const bow=Math.max(0,((mx-(px+p1[0])/2)*nx+(mz-(pz+p1[1])/2)*nz));
            const off=r.half+2.2+sb+dp/2+bow,cx0=(px+p1[0])/2+nx*off,cz0=(pz+p1[1])/2+nz*off;
            const P=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([p,q])=>[cx0+ux*p*bw/2+nx*q*dp/2,cz0+uz*p*bw/2+nz*q*dp/2]);
            t+=lw;
            let ok=true,lo=Infinity,hi=-Infinity;
            for(const [x,z] of [...P,[cx0,cz0]]){const k=fine(x,z),h=Math.min(H[k],ground(x,z)),z2=zones[cellAt(x,z)];if(sea[k]||lake[k]||h<1.2||!z2||z2===D_.park||z2===D_.vacant){ok=false;break;}lo=Math.min(lo,h);hi=Math.max(hi,h);}
            if(!ok||hi-lo>(bw*dp>600?3.2:2.2))continue;
            if(!clearOf(P,1.2))continue;
            if(overlaps(P))continue;
            P.push(P[0].slice());addHash(P);
            const id=parcels.length,district=DISTRICTS[d],tower=d===D_.centre&&ht>28;
            const colour=tower?tow[Math.floor(rnd()*tow.length)]:pal[Math.floor(rnd()*pal.length)];
            const height=Math.round((ht*(.9+.2*rnd()))*10)/10;
            parcels.push({id:'p'+id,street:r.name,district,period:PERIODS[per].id});
            const b={id:'city-'+id,parcel:'p'+id,x:cx0,z:cz0,w:bw,depth:dp,angle:Math.atan2(uz,ux),rings:[P.map(([x,z])=>[Math.round(x*100)/100,Math.round(z*100)/100])],height,colour,district:d===D_.industrial?'port':district==='centre'&&!tower&&ht<14?'market':district,period:PERIODS[per].id,source:'City',front:[Math.round(-nx*1e4)/1e4,Math.round(-nz*1e4)/1e4]}; // (4.10) front: the way its door looks, to the street
            buildings.push(...massing(b,{d,per,tower,ux,uz,nx,nz,ht,apt:d===D_.residential&&bw>=22&&ht>=10},random(seed*131+id*7919+7),random(seed*977+id*104729+13)));
          }
        }
    }
    return {buildings,parcels};
  }
  /** The distance from a segment to a convex polygon (0 if they meet). */
  function polySegDist(P,a,b){
    const inside=(x,z)=>{let s=0;for(let i=0;i<P.length;i++){const [x0,z0]=P[i],[x1,z1]=P[(i+1)%P.length],c=Math.sign((x1-x0)*(z-z0)-(z1-z0)*(x-x0));if(c){if(s&&c!==s)return false;s=c;}}return true;};
    if(inside(...a)||inside(...b))return 0;let d=Infinity;
    for(let i=0;i<P.length;i++){const p=P[i],q=P[(i+1)%P.length];if(crosses(p,q,a,b))return 0;d=Math.min(d,proj(a,b,...p).d,proj(p,q,...a).d,proj(p,q,...b).d);}
    return d;
  }
  function satOverlap(A,B){
    for(const P of [A,B])for(let i=0;i<4;i++){const [x0,z0]=P[i],[x1,z1]=P[(i+1)%4],ax=z0-z1,az=x1-x0;let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
      for(let k=0;k<4;k++){const p=A[k][0]*ax+A[k][1]*az;a0=Math.min(a0,p);a1=Math.max(a1,p);const q=B[k][0]*ax+B[k][1]*az;b0=Math.min(b0,q);b1=Math.max(b1,q);}
      const m=Math.hypot(ax,az)*.3;if(a1<b0+m||b1<a0+m)return false;}
    return true;
  }
  /* ------------------------------------------------------------------ urban activity: the fixed part
   * What stays put: street lamps along the sidewalks, cars parked at the kerb and in surface lots, and transit routes
   * (bus or tram) between the city's places with their stops. The moving part (cityactivity.js) runs in Travel. None of
   * it changes the streets or buildings, and it has its own random numbers, so the city stays as it is. */
  const roadCls=r=>r.cls??(r.half>=6?0:r.half>=4.4?1:2);
  function activity2(C,L,Gr,Z,roads,buildings,centres,seed){
    const rnd=random(seed*97+13),{span,H,sea,lake,n,cell}=L,{cellAt}=Gr,{zones,Rd,cd}=Z;
    const fine=(x,z)=>Math.min(n-1,Math.max(0,Math.round((z+span/2)/cell)))*n+Math.min(n-1,Math.max(0,Math.round((x+span/2)/cell)));
    const dry=(x,z)=>{const k=fine(x,z);return !sea[k]&&!lake[k]&&H[k]>1;};
    const RB=40,rh=new Map(),hk=(i,j)=>i*100003+j;
    for(const r of roads)for(let i=1;i<r.line.length;i++){const a=r.line[i-1],b=r.line[i],q={a,b,half:r.half};
      for(let x=Math.floor((Math.min(a[0],b[0])-14)/RB);x<=Math.floor((Math.max(a[0],b[0])+14)/RB);x++)for(let z=Math.floor((Math.min(a[1],b[1])-14)/RB);z<=Math.floor((Math.max(a[1],b[1])+14)/RB);z++){const k=hk(x,z);if(!rh.has(k))rh.set(k,[]);rh.get(k).push(q);}}
    const roadGap=(x,z)=>{let best=Infinity;for(const q of rh.get(hk(Math.floor(x/RB),Math.floor(z/RB)))||[])best=Math.min(best,proj(q.a,q.b,x,z).d-q.half);return best;};
    const BB=30,bh=new Map();
    // Each building in every bin its footprint (and 2 m about it) can reach, so one bin answers for a point.
    for(const b of buildings){const r=Math.hypot(b.w,b.depth)/2+2;for(let i=Math.floor((b.x-r)/BB);i<=Math.floor((b.x+r)/BB);i++)for(let j=Math.floor((b.z-r)/BB);j<=Math.floor((b.z+r)/BB);j++){const k=hk(i,j);if(!bh.has(k))bh.set(k,[]);bh.get(k).push(b);}}
    // Within m of a footprint: the turned rectangle itself, not the circle about it (a city block's circle reaches over the sidewalk).
    const nearBuilding=(x,z,m)=>{for(const b of bh.get(hk(Math.floor(x/BB),Math.floor(z/BB)))||[]){
      const dx=x-b.x,dz=z-b.z,ux=Math.cos(b.angle||0),uz=Math.sin(b.angle||0);if(Math.abs(dx*ux+dz*uz)<b.w/2+m&&Math.abs(dz*ux-dx*uz)<b.depth/2+m)return true;}return false;};
    const along=(r,f)=>{const L0=[0];for(let i=1;i<r.line.length;i++)L0.push(L0[i-1]+Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]));
      for(let t=f.start;t<L0.at(-1)-f.end;t+=f.step()){let i=1;while(i<L0.length-1&&L0[i]<t)i++;const a=r.line[i-1],b=r.line[i],l=Math.max(1e-6,L0[i]-L0[i-1]),u=(t-L0[i-1])/l,dx=(b[0]-a[0])/l,dz=(b[1]-a[1])/l;f.at(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,dx,dz);}};
    // Street lamps: on the sidewalk, facing the street (the heading), staggered on wide streets, closer together as the lighting setting rises.
    const lamps=[],light=C.lighting/100;
    if(light>0)for(const r of roads){if(r.bridge)continue;const cls=roadCls(r);let side=1;
      along(r,{start:7,end:7,step:()=>(cls===0?30:cls===1?36:44)*(1.6-.7*light),at(x,z,dx,dz){
        if(cls<2)side=-side;const o=r.half+1.1,px=x-dz*o*side,pz=z+dx*o*side;
        if(lamps.length<180000&&dry(px,pz)&&!nearBuilding(px,pz,.6)&&roadGap(px,pz)>.6)lamps.push(Math.round(px*10)/10,Math.round(pz*10)/10,Math.round(Math.atan2(-dx*side,dz*side)*1000)/1000);}});}
    // Kerbside parking: both sides of collectors and arterials, one side (half on the verge) of local streets.
    const parked=[],park=C.parking/100,zoneW=[0,.6,1,1,.7,.5,.8,.1,.15];
    if(park>0)for(const r of roads){if(r.bridge)continue;const cls=roadCls(r);
      for(const side of cls<2?[1,-1]:[1])along(r,{start:12,end:12,step:()=>6.4,at(x,z,dx,dz){
        const o=cls<2?r.half-1.15:r.half+.15,px=x-dz*o*side,pz=z+dx*o*side,w=zoneW[zones[cellAt(px,pz)]]||0;
        if(rnd()<park*w*.85&&dry(px,pz)&&!nearBuilding(px,pz,1.2))parked.push(Math.round(px*10)/10,Math.round(pz*10)/10,Math.round(Math.atan2(dz,dx)*1000)/1000,Math.floor(rnd()*8));}});}
    // At most 24000 at the kerb, thinned evenly over the whole city rather than cut off street by street.
    if(parked.length>96000){const keep=96000/parked.length,kept=[];for(let i=0;i<parked.length;i+=4)if(rnd()<keep)kept.push(parked[i],parked[i+1],parked[i+2],parked[i+3]);parked.length=0;parked.push(...kept.slice(0,96000));}
    // Surface lots on vacant ground near the centres: rows of stalls, as full as the parking setting.
    const lots=[];
    if(park>0){const G=Gr.G,gc=Gr.gc;
      for(let c=0;c<G*G&&lots.length<400;c++){
        if(zones[c]!==D_.vacant||cd[c]>Rd*2.6||rnd()>park*.7)continue;
        const x0=Gr.cx(c)-gc/2+3,z0=Gr.cz(c)-gc/2+3,side=gc-6;if(side<14)continue;
        const lot={x:x0+side/2,z:z0+side/2,side,cars:0};
        for(let z=z0+3;z<z0+side-2;z+=6)for(let x=x0+1.5;x<x0+side-1;x+=2.7){
          if(roadGap(x,z)<2.2||!dry(x,z)||nearBuilding(x,z,1.5))continue;
          if(rnd()<.35+.6*park&&parked.length<120000){parked.push(Math.round(x*10)/10,Math.round(z*10)/10,Math.round(((Math.floor((z-z0)/6)%2?1:-1)*Math.PI/2)*1000)/1000,Math.floor(rnd()*8));lot.cars++;}}
        if(lot.cars)lots.push(lot);
      }}
    // Transit: routes between the places, the shortest way with a preference for the main roads; stops every 300–450 m.
    const routes=[],tr=C.transit/100;
    if(tr>0&&centres.length>1){
      const key=q=>q[0]+'/'+q[1],adj=new Map(),add=(a,b,r,i)=>{if(!adj.has(a))adj.set(a,[]);adj.get(a).push({to:b,r,rev:i});};
      for(const r of roads){const a=key(r.line[0]),b=key(r.line.at(-1));add(a,b,r,false);add(b,a,r,true);}
      const lengthOf=r=>{let l=0;for(let i=1;i<r.line.length;i++)l+=Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]);return l;};
      function shortest(from,to){const dist=new Map([[from,0]]),prev=new Map(),heap=new Heap(),ids=new Map(),names=[];
        const id=k=>{if(!ids.has(k)){ids.set(k,names.length);names.push(k);}return ids.get(k);};heap.push(id(from),0);
        while(heap.size){const [i,d]=heap.pop();const k=names[i];if(d>dist.get(k))continue;if(k===to)break;
          for(const e of adj.get(k)||[]){const w=lengthOf(e.r)*[1,1.25,1.9][roadCls(e.r)],nd=d+w;if(nd<(dist.get(e.to)??Infinity)){dist.set(e.to,nd);prev.set(e.to,{k,e});heap.push(id(e.to),nd);}}}
        if(!prev.has(to))return null;const legs=[];for(let k=to;k!==from;k=prev.get(k).k)legs.unshift(prev.get(k).e);return legs;}
      const count=Math.max(1,Math.min(8,Math.round(tr*(1+1.6*Math.log10(Math.max(1,C.pop/2000))))));
      const tram=['european','metro','nordic','mediterranean'].includes(C.style)&&tr>.5,colours=['#c8342b','#2a6fb3','#e2a21b','#2f8f53','#7a4fa3','#d2652a','#1f8c8c','#b5337a'];
      for(let t=0;t<count*3&&routes.length<count;t++){
        const a=Math.floor(rnd()*centres.length);let b=Math.floor(rnd()*centres.length);if(a===b)b=(b+1)%centres.length;
        const legs=shortest(key([centres[a].x,centres[a].z]),key([centres[b].x,centres[b].z]));if(!legs)continue;
        const line=[],half=[];
        for(const e of legs){const pts=e.rev?e.r.line.slice().reverse():e.r.line;for(const [i,q] of pts.entries())if(!(line.length&&i===0)){line.push(q);half.push(e.r.half);}}
        let len=0;for(let i=1;i<line.length;i++)len+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);
        if(len<500||routes.some(r=>Math.abs(r.length-len)<1))continue;
        const stops=[];for(let s=120;s<len-80;s+=300+150*rnd())stops.push(Math.round(s));stops.push(Math.round(len-15));
        const kind=tram&&routes.length%2===0?'tram':'bus';
        routes.push({name:(kind==='tram'?'Tram ':'Bus ')+(routes.length+1)+' · '+centres[a].name+' – '+centres[b].name,kind,colour:colours[routes.length%colours.length],line,half,length:Math.round(len),stops});
      }
    }
    return {pedestrians:C.pedestrians,traffic:C.traffic,transit:C.transit,parking:C.parking,commerce:C.commerce,lighting:C.lighting,rhythm:C.rhythm,
      lamps:new Float32Array(lamps),parked:new Float32Array(parked),lots,routes};
  }
  /* ------------------------------------------------------------------ City Creator 2.0
   * terrain → suitability → placement → growth by period → land use → streets → road graph → lots and buildings →
   * cover (lawns, parks, street trees' verges, the agricultural fringe). The result has the same fields as an island,
   * so Studio, Travel and Flight read it as they read Atlantic Harbour. */
  function generate2(p,o,names){
    const C=normalize2(o.city),seed=(p.seed|0)*1009+o.townSeed;
    const L=land2(C,o,seed,names),Gr=grow2(C,L,seed),Z=zone2(C,L,Gr,seed);
    const S=streets2(C,L,Gr,Z,seed),G2=graph2(C,L,S,seed),roads=roads2(C,G2,seed);
    const {buildings,parcels}=build2(C,L,Gr,Z,roads,seed);
    const {n,span,cell,N,H,sea,lake,biome,codes}=L,{G,gc,cellAt,order}=Gr,{zones}=Z;
    // Cover: lawns in town, parks, vacant ground, yard canopy; fields around the town as far as the fringe reaches.
    const nT=PW.makeNoise(seed+606),fringe=C.agri/100*(.55*L.R+700),fr=new Float64Array(G*G).fill(Infinity);
    { const heap=new Heap();for(let c=0;c<G*G;c++)if(order[c]>=0){fr[c]=0;heap.push(c,0);}
      while(heap.size){const [c,d]=heap.pop();if(d>fr[c]||d>fringe)continue;const i=c%G,j=(c/G)|0;for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=G||jj>=G)continue;const q=jj*G+ii,nd=d+gc;if(nd<fr[q]){fr[q]=nd;heap.push(q,nd);}}}}
    const crops=C.style==='mediterranean'?['vineyard','orchard','grain','hayfield','fallow','vineyard']:C.setting==='valley'?['orchard','hayfield','rowcrop','corn','grain','pasture','plowed','vineyard']:['hayfield','pasture','rowcrop','corn','grain','plowed','fallow','hayfield'];
    const keep=new Set(['saltmarsh','mudflat','sandbeach','gravelbeach','cobblebeach','marsh','bog','fen','krummholz','outcrop']);
    const canopyT=1-C.canopy/50;
    for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
      if(!biome[k])continue;const x=i*cell-span/2,z=j*cell-span/2,c=cellAt(x,z),d=zones[c],b=names[biome[k]];
      if(d){
        if(keep.has(b)&&d!==D_.park)continue;
        const v=nT(x/60,z/60);
        biome[k]=codes[d===D_.park?(v>canopyT-.25?'hardwood':v>-.2?'meadow':'wildflower'):d===D_.vacant?(v>.2?'regen':v>-.25?'fallow':'meadow'):d===D_.residential&&v>canopyT?'hardwood':'meadow'];
        continue;
      }
      if(fr[c]>0&&fr[c]<=fringe&&!keep.has(b)&&Gr.slope[c]<.14&&!['floodplain'].includes(b)||(fr[c]<=fringe&&b==='floodplain'&&C.setting==='valley')){
        const fu=Math.floor((L.U(x,z)+70*nT(x/700,z/700)+5e4)/190),fw=Math.floor((L.W(x,z)+5e4)/260),hsh=(Math.imul(fu,73856093)^Math.imul(fw,19349663)^Math.imul(seed,83492791))>>>0;
        if(hsh%100<88-20*fr[c]/fringe)biome[k]=codes[crops[hsh%crops.length]];
      }
    }
    // Urban mask (0–255, softened) for Studio and Travel: where streets and lawns, not wild ground, are drawn.
    const mask=new Uint8Array(G*G);
    for(let c=0;c<G*G;c++){if(order[c]<0)continue;const i=c%G,j=(c/G)|0;for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const ii=i+a,jj=j+b;if(ii>=0&&jj>=0&&ii<G&&jj<G){const q=jj*G+ii;mask[q]=Math.max(mask[q],a||b?150:255);}}}
    // Places: each centre, the waterfront, a park and a civic site, at road junctions (so a route can end there).
    // Junctions: the ends of the roads (a route can only end where the road graph has a node).
    const nodes=[];{const seen=new Set();for(const r of roads)for(const q of [r.line[0],r.line.at(-1)]){const k=q.join('/');if(!seen.has(k)){seen.add(k);nodes.push({x:q[0],z:q[1]});}}}
    const nearestNode=(x,z)=>{let best=null,bd=Infinity;for(const nd of nodes){const d=(nd.x-x)**2+(nd.z-z)**2;if(d<bd){bd=d;best=nd;}}return best;};
    const centres=[],placeNames={main:'Downtown',district:['Northside','Southside','Westend','Eastside'],satellite:['Upper Town','Mill Village','Cove','Hillcrest']};
    const add=(name,x,z)=>{const nd=nearestNode(x,z);if(nd&&!centres.some(c=>Math.hypot(c.x-nd.x,c.z-nd.z)<60))centres.push({name,x:nd.x,z:nd.z});};
    let si=0,sd=0;for(const s of Gr.sources)add(s.kind==='main'?placeNames.main:s.kind==='district'?placeNames.district[sd++%4]:placeNames.satellite[si++%4],Gr.cx(s.c),Gr.cz(s.c));
    for(const [d,name] of [[D_.port,'Waterfront'],[D_.park,'Park'],[D_.civic,'Civic Centre'],[D_.industrial,'Works'],[D_.market,'Market Street']]){
      let best=-1,bd=Infinity;for(let c=0;c<G*G;c++)if(zones[c]===d){const v=Z.cd[c];if(v<bd){bd=v;best=c;}}if(best>=0)add(name,Gr.cx(best),Gr.cz(best));
    }
    if(!centres.length&&nodes.length)add('Downtown',nodes[0].x,nodes[0].z);
    // The tour: from the first place, always to the nearest one not yet seen, and home.
    const tour=[0],left=new Set(centres.map((_,i)=>i).slice(1));
    while(left.size){const a=centres[tour.at(-1)];let best=-1,bd=Infinity;for(const i of left){const d=Math.hypot(centres[i].x-a.x,centres[i].z-a.z);if(d<bd){bd=d;best=i;}}tour.push(best);left.delete(best);}
    if(centres.length>1)tour.push(0);
    const activity=activity2(C,L,Gr,Z,roads,buildings,centres,seed);
    if(Rural&&C.agri>0&&C.farms>0)farms2(C,L,Gr,{roads,buildings,fr,fringe,names,seed});
    const share={};let land=0,top=0;for(let k=0;k<N;k++)if(biome[k]){share[names[biome[k]]]=(share[names[biome[k]]]||0)+1;land++;top=Math.max(top,H[k]);}
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;for(let c=0;c<G*G;c++)if(order[c]>=0){x0=Math.min(x0,Gr.cx(c));x1=Math.max(x1,Gr.cx(c));z0=Math.min(z0,Gr.cz(c));z1=Math.max(z1,Gr.cz(c));}
    const pad=gc+40,bounds=[x0-pad,z0-pad,x1+pad,z1+pad];
    const lakeArea=new Float32Array(N);for(let k=0;k<N;k++)if(lake[k])lakeArea[k]=1e9;
    return {n,span,cell,H,sea,biome,exposure:L.exposure,share,natural:share,top,area:land*cell*cell/1e6,
      lake,lakeArea,streams:[],flow:new Float32Array(N),next:new Int32Array(N).fill(-1),threshold:Infinity,roads,buildings,centres,
      city:{v:2,blocks:[],parcels,settings:C,activity,name:PRESETS[C.preset]?.name||'Custom city',G,gc,mask,zones,districts:DISTRICTS,bounds,tour,
        stats:{population:C.pop,extent:Math.round(L.area*100)/100,setting:SETTING_LABEL[C.setting],pattern:PATTERN_LABEL[C.pattern],
          streets:Math.round(roads.reduce((s,r)=>s+r.line.reduce((a,q,i)=>i?a+Math.hypot(q[0]-r.line[i-1][0],q[1]-r.line[i-1][1]):0,0),0)/100)/10,
          bridges:roads.filter(r=>r.bridge).length,buildings:buildings.filter(b=>!b.part).length}}};
  }
  /* FARMSTEADS (4.15): in the farmland about a city, a house with its barns (ruralgen.js) among the fields, in the manner of the
   * city's style, looking to the nearest street's end or bend and, when that is near, with a lane to it. They are set down last, after
   * the streets' own buildings and what goes by them, so the town itself is as it was. */
  const FARM_STYLE={maritime:['timber','stone','thatch'],newengland:['timber','stone'],european:['thatch','tudor','stone'],contemporary:['stone','timber','tudor'],nordic:['timber','croft'],mediterranean:['stone','thatch'],industrial:['stone','tudor'],metro:['stone','timber','tudor']};
  function farms2(C,L,Gr,{roads,buildings,fr,fringe,names,seed}){
    const {n,span,cell,H,sea,lake,biome}=L,{cellAt}=Gr,rnd=random(seed*53+4150),field=new Set(['hayfield','pasture','rowcrop','corn','grain','plowed','fallow','orchard','vineyard']);
    const node=(x,z)=>{const i=Math.round((x+span/2)/cell),j=Math.round((z+span/2)/cell);return i<1||j<1||i>n-2||j>n-2?-1:j*n+i;};
    const good=(x,z)=>{const k=node(x,z);return k>=0&&!sea[k]&&!lake[k]&&H[k]>2&&field.has(names[biome[k]]);},dry=(x,z)=>{const k=node(x,z);return k>=0&&!sea[k]&&!lake[k]&&H[k]>1;};
    const segs=[];for(const r of roads)for(let i=1;i<r.line.length;i++)segs.push([r.line[i-1],r.line[i],r.half]);
    const gap=(x,z,far)=>{let d=Infinity;for(const [a,b,h] of segs){if(Math.min(a[0],b[0])-x>far||x-Math.max(a[0],b[0])>far||Math.min(a[1],b[1])-z>far||z-Math.max(a[1],b[1])>far)continue;d=Math.min(d,proj(a,b,x,z).d-h);}return d;};
    const S=340,M=Math.ceil(span/S),styles=FARM_STYLE[C.style]||FARM_STYLE.maritime,taken=[],spots=[];
    for(let j=0;j<M;j++)for(let i=0;i<M;i++){const x=-span/2+(i+.2+.6*rnd())*S,z=-span/2+(j+.2+.6*rnd())*S,q=rnd(),s=1+Math.floor(rnd()*1e6),d=fr[cellAt(x,z)];if(q<C.farms/75&&d>70&&d<=fringe&&good(x,z))spots.push([x,z,s,d]);}
    spots.sort((a,b)=>a[3]-b[3]);let id=0;const lanes=[];
    for(const [x,z,s] of spots.slice(0,Math.round(C.farms*1.5))){
      // The nearest vertex of a street: a lane can join it there.
      let to=null,td=Infinity;for(const r of roads){if(r.bridge)continue;for(const q of r.line){const d=Math.hypot(q[0]-x,q[1]-z);if(d<td){td=d;to=q;}}}
      if(!to)break;const face=[(to[0]-x)/td,(to[1]-z)/td],u=-face[1],v=face[0],r=random(s),style=styles[Math.floor(r()*styles.length)],tag='farm-'+id;
      const place=(q,fall)=>{if(!q||gap(q.buildings[0].x,q.buildings[0].z,q.r+30)<q.r+4||taken.some(h=>Math.hypot(h[0]-q.buildings[0].x,h[1]-q.buildings[0].z)<(h[2]+q.r)*.82+2))return false;
        for(const b of q.buildings){let lo=Infinity,hi=-Infinity;for(const p of b.rings[0]){if(!good(...p))return false;const h=H[node(...p)];lo=Math.min(lo,h);hi=Math.max(hi,h);}if(hi-lo>fall)return false;}
        for(const b of q.buildings){taken.push([b.x,b.z,q.r]);buildings.push({...b,parcel:tag,source:'City',district:'farm',farm:true});}return true;};
      const h=Rural.house(style,'core',s,x,z,face,tag);if(!place(h,1.8))continue;id++;
      const sd=r()<.5?1:-1;for(const [a,t,turn,chance] of [[sd*(h.half[0]+12),6,sd,.9],[-sd*h.half[0]*.5,h.half[1]+15,0,.45]]){if(r()>chance)continue;place(Rural.house(style,'yard',s+7+turn,x+u*a-face[0]*t,z+v*a-face[1]*t,turn?[-u*turn,-v*turn]:face,tag+(turn?'b':'c'),{width:12+4*r()}),2);}
      if(td<320){const a=[x+face[0]*(h.half[1]+3.4),z+face[1]*(h.half[1]+3.4)],l=Math.hypot(to[0]-a[0],to[1]-a[1]);let ok=l>6;for(let t=0;t<l&&ok;t+=8)ok=dry(a[0]+face[0]*t,a[1]+face[1]*t);
        // Not through a wall or along a street: the lane meets the first street it comes to.
        for(let t=0;t<l-13&&ok;t+=4)ok=gap(a[0]+face[0]*t,a[1]+face[1]*t,12)>1.9;if(ok&&!buildings.some(b=>!b.farm&&Math.abs(b.x-x)<380&&Math.abs(b.z-z)<380&&polySegDist(b.rings[0],a,to)<2.5))lanes.push({line:[to.slice(),a],half:1.7,paved:false,name:'Farm lane',kind:'driveway',farm:tag});}
    }
    roads.push(...lanes);
  }
  /** How urban a point is, 0 to 1: the City 2.0 mask, softened; Atlantic Harbour's town box. */
  function urbanAt(g,x,z){
    const c=g.city;if(!c)return 0;
    if(c.v!==2)return Math.abs(x)<640&&Math.abs(z)<565?1:0;
    const G=c.G,gc=c.gc,u=Math.min(G-1.001,Math.max(0,(x+g.span/2)/gc-.5)),v=Math.min(G-1.001,Math.max(0,(z+g.span/2)/gc-.5)),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,m=c.mask;
    return ((m[j*G+i]*(1-a)+m[j*G+i+1]*a)*(1-b)+(m[(j+1)*G+i]*(1-a)+m[(j+1)*G+i+1]*a)*b)/255;
  }
  /** A city: City Creator 2.0 when its settings say so (`v: 2`), else Atlantic Harbour as it was. */
  const generate=(p,o,names)=>o.city&&o.city.v===2?generate2(p,o,names):generate1(p,o,names);
  return {VIBES,vibe,vibeOf,generate,generate2,normalize2,encode2,decode2,preset,extentOf,urbanAt,PRESETS,PRESET_IDS,FIELDS,SETTINGS,SETTING_LABEL,PATTERNS,PATTERN_LABEL,CENTRES,CENTRE_LABEL,STYLES,MANNERS,MANNER_LABEL,STYLE_LABEL,PERIODS,DISTRICTS,FACADES};
});
