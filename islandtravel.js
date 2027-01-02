/* Continuous island travel. East is +x, north is -z. The camera and tile
 * sampler share one island-space surface, independent of Studio extent. */
(function(root, factory) {
  if(typeof module==='object' && module.exports) module.exports=factory(require('./island'),require('./procworld'),require('./controls'),require('./islandrock'),require('./roadnet'),require('./roaddetail'),require('./streetmarks'));
  else root.IslandTravel=factory(root.OzoneIsland,root.OzoneProcWorld,root.OzoneControls,root.OzoneIslandRock,root.OzoneRoadNet,root.OzoneRoadDetail,root.OzoneStreetMarks);
})(typeof self==='object'?self:this,function(I,PW,NAV,RK,RN,DT,SM){
  'use strict';
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const bin=(x,z)=>Math.floor(x/64)+65536*Math.floor(z/64);
  function bins(){
    const map=new Map();
    return {
      add(item,x0,z0,x1,z1){
        for(let i=Math.floor(x0/64);i<=Math.floor(x1/64);i++)
          for(let j=Math.floor(z0/64);j<=Math.floor(z1/64);j++){
            const id=i+65536*j;
            if(!map.has(id))map.set(id,[]);
            map.get(id).push(item);
          }
      },
      get:(x,z)=>map.get(bin(x,z)),clear(){map.clear();}
    };
  }
  function nearWall(ring,x,z,radius){
    let inside=false;
    for(let i=1;i<ring.length;i++){
      const [a,b]=ring[i-1],[u,v]=ring[i],dx=u-a,dz=v-b;
      const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1);
      if((x-a-t*dx)**2+(z-b-t*dz)**2<=radius*radius)return true;
      if((b>z)!==(v>z)&&x<a+dx*(z-b)/dz)inside=!inside;
    }
    return inside;
  }
  /** WALL CONTACT (2.0): a circle (x, z, radius) against a footprint ring: how far it is in (m) and the way out of the
   *  wall (nx, nz, a unit vector from the wall toward the centre), or null if it is clear. */
  function wallContact(ring,x,z,radius){
    let inside=false,best=Infinity,bx=0,bz=0;
    for(let i=1;i<ring.length;i++){
      const [a,b]=ring[i-1],[u,v]=ring[i],dx=u-a,dz=v-b;
      const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1),px=a+t*dx,pz=b+t*dz,d2=(x-px)**2+(z-pz)**2;
      if(d2<best){best=d2;bx=px;bz=pz;}
      if((b>z)!==(v>z)&&x<a+dx*(z-b)/dz)inside=!inside;
    }
    const d=Math.sqrt(best);
    if(!inside&&d>radius)return null;
    let nx=(x-bx)/(d||1),nz=(z-bz)/(d||1);
    if(inside){nx=-nx;nz=-nz;}
    if(!d){nx=1;nz=0;}
    return {nx,nz,depth:inside?radius+d:radius-d};
  }
  // CURB AND GUTTER (2.0): a city street's sidewalk stands a kerb above the road, a concrete gutter at its foot.
  const KERB=.15,WALK=2.28,WALK_BACK=2.65,GUTTER=.45;
  /* (4.10) Behind the walk the ground comes up to it: a bank that runs out into the lawn or the forecourt by BANK, no step. */
  const BANK=3.5,BANK_MID=2.8,bankAt=e=>{const t=(BANK-e)/(BANK-WALK);return KERB*t*t;};
  const kerbLift=e=>e<0||e>=BANK?0:e<WALK?KERB:bankAt(e);
  /* WHAT GROWS (2.1, drawn by naturekit.js). The kinds of tree and shrub, as [species, stage, form, tall] of the plants'
   * engine (veg/trees.js; tall: pictured in the distance), and which of them stand where. A stand's conifers and its
   * broadleaves are picked separately, so a tree's crown (broad) and its height stay what the lattice drew. */
  const PLANTS=[
    ['rspruce'],['bspruce'],['bfir'],['hemlock'],['wpine'],['jpine'],['tamarack'],['smaple'],['rmaple'],['ybirch'],['wbirch'],
    ['smaple','juvenile'],['bfir','juvenile'],['ybirch','juvenile','open'],['bspruce','juvenile','stunted'],['alder'],
    ['witherod','mature','',false],['hobblebush','mature','',false],['rhodora','mature','',false],['laurel','mature','',false],
    // (3.1) More of the Acadian forest; then what cities plant, and what grows round a warm one. [species, stage, form, tall, the least and most
    // height one stands here at, how many models of it]: veg/species-world.js, veg/species-city.js.
    ...`american_beech 0 26 2|white_ash 0 26 2|northern_red_oak 0 25 2|quaking_aspen 0 20 2|rpine 0 27 2|northern_white_cedar 0 14 2
norway_maple 7 15 2|small_leaved_lime 8 17 2|oriental_plane 9 20 2|ginkgo 7 14 2|honey_locust 8 15 2|pin_oak 8 16 1|lombardy 11 19 1|japanese_zelkova 8 15 1
weeping_willow 7 12 1|cherry_blossom 4.5 7.5 2|japanese_maple 3 5 1|blue_spruce 7 15 1|scots_pine 9 17 2|empress_tree 7 13 1|eastern_redbud 4.5 7.5 1
italian_cypress 7 16 2|italian_stone_pine 9 17 2|aleppo_pine 8 16 2|mediterranean_olive 4 7 2|holm_oak 6 12 2|carob 5 9 1|southern_live_oak 8 14 2|mangrove 3 8 2
jacaranda 7 12 2|royal_poinciana 6 9.5 2|golden_trumpet 5 8 1|rain_tree 10 17 2
coconut_palm 7 14 3|canary_island_date_palm 6 12 2|california_fan_palm 9 17 2|cuban_royal_palm 11 21 2|date_palm 8 15 1|pygmy_date_palm 2.2 3.6 1`.split(/[|\n]/).map(s=>{const [k,lo,hi,n]=s.split(' ');return [k,'','',true,[+lo,+hi],+n];})
  ];
  const plantAt=Object.fromEntries(PLANTS.map(([species,stage,form],i)=>[species+(stage==='juvenile'?form?'-'+form:'-young':''),i]));
  const mixOf=list=>Object.entries(list).map(([k,w])=>[w,plantAt[k]]);
  const CONIFERS={
    sprucefir:{rspruce:5,bfir:2.5,bspruce:1.5},mixedwood:{rspruce:4,bfir:2,hemlock:1.2,wpine:1},hemlock:{hemlock:6,rspruce:1},
    pine:{wpine:6,rspruce:1},redpine:{rpine:5,wpine:1.2,jpine:.8},jackpine:{jpine:6,bspruce:1},swamp:{bspruce:3,tamarack:2,northern_white_cedar:1.3},
    krummholz:{'bspruce-stunted':3,'bfir-young':1},burnt:{bspruce:2,tamarack:1},floodplain:{hemlock:1,rspruce:1,northern_white_cedar:1.4}
  };
  const BROADLEAVES={
    mixedwood:{smaple:3,rmaple:2,ybirch:1.5,wbirch:1.2,american_beech:.9,quaking_aspen:.8,northern_red_oak:.7},hardwood:{smaple:4,rmaple:1.6,ybirch:1.8,american_beech:2.2,white_ash:1,northern_red_oak:.9},birch:{wbirch:4,ybirch:1,quaking_aspen:2},
    floodplain:{rmaple:3,ybirch:.7,white_ash:1.3},orchard:{'ybirch-open':1}
  };
  // Between them: saplings, shrubs and the scattered bushes of open wet and acid ground. [share of the 6 m lattice, height, spread, which]
  const wood={'bfir-young':2,'smaple-young':1.4,hobblebush:1.2,witherod:.8};
  const UNDER={
    sprucefir:[.2,1.6,.9,{'bfir-young':4,hobblebush:.6,witherod:.5}],mixedwood:[.3,1.7,.9,wood],hardwood:[.3,1.7,.9,{'smaple-young':3,hobblebush:2,'bfir-young':.6}],
    hemlock:[.1,1.5,.8,{hobblebush:2,'bfir-young':1}],birch:[.3,1.7,.9,wood],pine:[.16,1.3,.8,{'bfir-young':1,witherod:1,laurel:2}],
    redpine:[.12,1,.6,{laurel:2,witherod:1}],jackpine:[.2,.8,.5,{laurel:3,rhodora:2}],swamp:[.4,1.9,.8,{alder:3,witherod:2}],
    floodplain:[.25,2.4,.8,{alder:3,witherod:1}],thicket:[.75,2.4,.9,{alder:4,witherod:1.5}],regen:[.55,2.6,1.2,{'bfir-young':2,'smaple-young':2,alder:.5}],
    krummholz:[.3,.7,.5,{rhodora:2,laurel:2}],bog:[.2,.95,.8,{'bspruce-stunted':1.4,rhodora:2,laurel:2}],barren:[.14,.75,.6,{rhodora:2,laurel:2,'bspruce-stunted':.4}],
    blueberry:[.05,.8,.6,{rhodora:2,laurel:1}],fen:[.05,1.3,.7,{alder:2,witherod:1}],marsh:[.03,1.4,.7,{alder:1}],sedgemeadow:[.03,1.5,.7,{alder:1}],
    fallow:[.05,1.4,.8,{alder:1,witherod:1}],burnt:[.25,1.3,.7,{'bfir-young':1,rhodora:1}]
  };
  /* WHAT A CITY PLANTS (3.1). By its climate, which is read from its style (climateOf): along its streets in runs of one kind, down
   * town (the centre, the market, the port), in its parks and in its yards. Palms stand in every one: a cool city buys them for its
   * waterfront, and wraps them for the winter. `wild`: what the woods round a warm city are, kind for kind, in place of the Acadian. */
  const CITY_TREES={
    cool:{street:{smaple:2,rmaple:2,wbirch:1,norway_maple:2,small_leaved_lime:2,honey_locust:2,ginkgo:1.5,pin_oak:1.5,cherry_blossom:1.6},
      town:{honey_locust:2,ginkgo:2,small_leaved_lime:1.5,oriental_plane:1.5,cherry_blossom:1.5,canary_island_date_palm:1.6,california_fan_palm:1.4},
      park:{smaple:2,rmaple:1.5,oriental_plane:1.5,weeping_willow:1.6,cherry_blossom:2,japanese_maple:1,blue_spruce:1.4,scots_pine:1.4,northern_red_oak:1.5,american_beech:1,ginkgo:.7,rspruce:.6,hemlock:.6},
      yard:{rmaple:2,wbirch:1.5,cherry_blossom:1.6,japanese_maple:1.5,blue_spruce:1,small_leaved_lime:1,eastern_redbud:1}},
    mild:{street:{oriental_plane:3,small_leaved_lime:2.4,japanese_zelkova:2,ginkgo:1.6,honey_locust:1.6,lombardy:1,cherry_blossom:1.6,california_fan_palm:1.2},
      town:{oriental_plane:2.4,ginkgo:1.6,honey_locust:1.5,japanese_zelkova:1.4,california_fan_palm:2,canary_island_date_palm:2,cuban_royal_palm:1},
      park:{oriental_plane:2,weeping_willow:2,cherry_blossom:2,japanese_maple:1.2,scots_pine:1.4,blue_spruce:.8,empress_tree:1.2,holm_oak:1,lombardy:1,eastern_redbud:1,canary_island_date_palm:1},
      yard:{cherry_blossom:1.6,eastern_redbud:1.5,japanese_maple:1.2,empress_tree:1,small_leaved_lime:1,canary_island_date_palm:.7,pygmy_date_palm:1}},
    warm:{street:{california_fan_palm:2.4,canary_island_date_palm:2,oriental_plane:1.6,jacaranda:2,holm_oak:1.4,italian_cypress:.8,italian_stone_pine:1},
      town:{canary_island_date_palm:2.4,california_fan_palm:2.2,date_palm:2,cuban_royal_palm:1.2,jacaranda:1.4,mediterranean_olive:1.2},
      park:{italian_stone_pine:2.2,mediterranean_olive:1.5,italian_cypress:1.6,holm_oak:1.6,carob:1.2,jacaranda:1.6,golden_trumpet:1,date_palm:1.3,canary_island_date_palm:1.2,pygmy_date_palm:.6},
      yard:{mediterranean_olive:2,italian_cypress:1.4,jacaranda:1,golden_trumpet:1,canary_island_date_palm:1,pygmy_date_palm:1.6,carob:1},
      wild:{rspruce:'italian_stone_pine',bspruce:'aleppo_pine',bfir:'italian_cypress',hemlock:'aleppo_pine',wpine:'italian_stone_pine',jpine:'aleppo_pine',rpine:'aleppo_pine',tamarack:'italian_cypress',northern_white_cedar:'italian_cypress','bspruce-stunted':'laurel','bfir-young':'mediterranean_olive','smaple-young':'mediterranean_olive',
        smaple:'holm_oak',rmaple:'carob',ybirch:'mediterranean_olive',wbirch:'holm_oak',american_beech:'southern_live_oak',white_ash:'holm_oak',northern_red_oak:'southern_live_oak',quaking_aspen:'aleppo_pine','ybirch-open':'mediterranean_olive'}},
    tropic:{street:{cuban_royal_palm:2.6,coconut_palm:2.2,royal_poinciana:2,california_fan_palm:1,rain_tree:1.4,golden_trumpet:1.4,jacaranda:1.2,southern_live_oak:.8},
      town:{cuban_royal_palm:2.8,coconut_palm:2,canary_island_date_palm:1.2,royal_poinciana:1.4,pygmy_date_palm:1,golden_trumpet:1},
      park:{rain_tree:2,royal_poinciana:2,coconut_palm:2.4,cuban_royal_palm:1.2,southern_live_oak:1.4,golden_trumpet:1.3,jacaranda:1.2,pygmy_date_palm:1},
      yard:{coconut_palm:2,royal_poinciana:1.2,golden_trumpet:1.2,pygmy_date_palm:1.8,jacaranda:.8,cuban_royal_palm:.8},
      wild:{rspruce:'southern_live_oak',bspruce:'mangrove',bfir:'coconut_palm',hemlock:'southern_live_oak',wpine:'coconut_palm',jpine:'coconut_palm',rpine:'coconut_palm',tamarack:'mangrove',northern_white_cedar:'mangrove','bspruce-stunted':'laurel','bfir-young':'pygmy_date_palm','smaple-young':'pygmy_date_palm',
        smaple:'southern_live_oak',rmaple:'rain_tree',ybirch:'coconut_palm',wbirch:'coconut_palm',american_beech:'rain_tree',white_ash:'southern_live_oak',northern_red_oak:'royal_poinciana',quaking_aspen:'coconut_palm','ybirch-open':'golden_trumpet'}}
  };
  /** A city's climate, for its trees: '' where there is none to speak of (no city, or Atlantic Harbour as it was). */
  function climateOf(g){
    if(!g.city||g.city.v!==2)return '';
    const S=g.city.settings||{},own=S.climate;if(CITY_TREES[own])return own;
    const r=(Math.imul((S.arch||1)|0,2654435761)>>>8)%3,sea=S.setting==='island'||S.setting==='coastal';
    if(S.style==='mediterranean')return S.setting==='island'||r===0?'tropic':'warm';
    if(S.style==='metro'||S.style==='contemporary')return sea&&r!==1?'tropic':r===0?'tropic':r===1?'mild':'warm';
    if(S.style==='european')return r===0?'warm':'mild';
    return S.style==='industrial'?'mild':'cool';
  }
  for(const T of [CONIFERS,BROADLEAVES])for(const k in T)T[k]=mixOf(T[k]);
  for(const C of Object.values(CITY_TREES))for(const k in C)C[k]=k==='wild'?new Map(Object.entries(C[k]).map(([a,b])=>[plantAt[a],plantAt[b]])):mixOf(C[k]);
  for(const k in UNDER)UNDER[k]=[...UNDER[k].slice(0,3),mixOf(UNDER[k][3])];
  function pick(list,r){
    let w=0;for(const q of list)w+=q[0];
    w*=r;for(const q of list)if((w-=q[0])<=0)return q[1];
    return list[0][1];
  }
  // Low growth: [model (naturekit.js COVER_MAT), plants a square metre, height, spread]. Ferns stand in their own colonies (fernSites).
  const COVER_KINDS=['fern','forb','heath','sedge','shrub'];
  const floor=[['forb',.08,.35,.4],['heath',.035,.4,.4],['sedge',.03,.35,.4]],open=[['forb',.12,.45,.4],['sedge',.04,.5,.4]],acid=[['heath',.24,.26,.5],['sedge',.1,.3,.4]],wet=[['sedge',.3,.75,.5],['forb',.05,.45,.4]];
  const LOW={
    sprucefir:floor,mixedwood:floor,hardwood:floor,hemlock:floor,birch:floor,pine:floor,redpine:floor,jackpine:floor,swamp:[...floor,['sedge',.12,.5,.5]],
    floodplain:[['forb',.16,.5,.4],['sedge',.08,.6,.4]],meadow:open,wildflower:[['forb',.4,.5,.5]],pasture:[['forb',.06,.3,.4]],fallow:[['forb',.3,.5,.5]],regen:[['forb',.16,.5,.5],['heath',.06,.4,.4]],
    bog:acid,barren:acid,blueberry:[['heath',.5,.28,.4]],krummholz:acid,tundra:acid,lichen:[['heath',.06,.18,.4]],thicket:[['forb',.12,.45,.4],['sedge',.06,.5,.4]],
    marsh:wet,fen:wet,saltmarsh:wet,sedgemeadow:wet,burnt:[['forb',.14,.5,.5],['heath',.1,.3,.4]],drygrass:[['forb',.05,.4,.4]],desertscrub:[['shrub',.06,.9,.4],['heath',.03,.4,.4]],hayfield:[['forb',.06,.45,.4]]
  };
  const russet=new Set(['bog','barren','blueberry','krummholz','tundra','lichen']);
  // The grass each kind of ground carries: [grass.js kind (0 lawn, 1 meadow, 2 sedge, 3 hair-grass, 4 dune), how thick, how dry].
  const TURF={
    meadow:[1,.95,0],wildflower:[1,.8,.1],pasture:[0,1,.05],hayfield:[1,1,.1],grain:[1,.95,.85],fallow:[1,.6,.3],regen:[1,.5,.25],drygrass:[1,.7,.7],
    orchard:[0,.9,0],vineyard:[3,.35,.2],rowcrop:[0,.15,0],corn:[0,.12,0],marsh:[2,.9,.1],fen:[2,.8,.2],sedgemeadow:[2,.95,.15],saltmarsh:[2,.9,.3],floodplain:[1,.6,0],swamp:[2,.35,0],
    bog:[3,.4,.35],barren:[3,.35,.4],blueberry:[3,.25,.3],krummholz:[3,.3,.2],thicket:[3,.35,0],tundra:[2,.3,.4],lichen:[3,.1,.5],
    sprucefir:[3,.2,0],mixedwood:[3,.26,0],hardwood:[3,.28,0],hemlock:[3,.12,0],birch:[3,.36,0],pine:[3,.22,.2],redpine:[3,.2,.2],jackpine:[3,.28,.3],burnt:[3,.4,.5],
    dune:[4,.4,0],desertscrub:[3,.15,.6],reg:[3,.03,.7]
  };
  /** opts.boulders: how many big boulders, as a share of the usual (0 none, 1 as made, 2 twice). */
  function surface(g,p,opts={}){
    const {key,swell}=I.sampler(g);
    const world=I.windowFor(g,{...p,size:g.span,island:{...p.island,auto:false,x:0,z:0}});
    const roads=bins(),homes=bins(),streams=bins(),crossings=bins(),bridges=[],turns=bins();let rounded=false;
    // Soften regional raster boundaries without moving water or the drainage model.
    const offset=PW.makeNoise(p.seed+419);
    // RUIN (2.13, games/deadfall/): a town nobody has kept for years. wild(x, z), 0 to 1, is how far the ground has taken a street
    // back there: grass comes in from the verges, over the kerbs and, in places, across the carriageway.
    const ruin=clamp(opts.ruin||0,0,1),wild=(x,z)=>ruin?ruin*clamp(.42+.9*offset(x*.017+31,z*.017-17)+.4*offset(x*.09-5,z*.09+11),0,1):0;
    function cover(x,z,k){
      if(!g.biome[k])return 0;
      const scale=g.cell*.82;
      return g.biome[key(x+scale*offset(x/61,z/63),z+scale*offset(z/79,x/51))]||g.biome[k];
    }
    function segment(index,[x,z],[u,v],half,paved,city=false){
      const dx=u-x,dz=v-z,pad=half+6;
      index.add({x,z,dx,dz,len2:dx*dx+dz*dz||1,half,paved,city},
        Math.min(x,u)-pad,Math.min(z,v)-pad,Math.max(x,u)+pad,Math.max(z,v)+pad);
    }
    // A home's bin reaches past its walls: 22 m, or half a large footprint's diagonal and a little more.
    // The works in their fences, the pylons, and the heavy things on the street (cityworks.js) are as solid as the houses.
    const WK=typeof OzoneCityWorks!=='undefined'?OzoneCityWorks:null,works=bins(),plan=WK&&WK.plan(g);
    function build(){
      homes.clear();works.clear();
      for(const b of g.buildings){const r=Math.max(22,Math.hypot(b.w||0,b.depth||0)/2+4);homes.add(b,b.x-r,b.z-r,b.x+r,b.z+r);}
      if(plan)for(const b of plan.blocks){const r=Math.hypot(b.w,b.depth)/2+4;(b.w>6.5&&b.works!=='container'?[homes,works]:[homes]).forEach(q=>q.add(b,b.x-r,b.z-r,b.x+r,b.z+r));}
    }
    build();
    const pt=k=>[k%g.n*g.cell-g.span/2,Math.floor(k/g.n)*g.cell-g.span/2];
    for(const k of g.hydro?[]:g.streams){
      const [x,z]=pt(k),[u,v]=pt(g.next[k]),half=.55+1.1*Math.sqrt(g.flow[k]/1e6),dx=u-x,dz=v-z,pad=half+8;
      // Its bed and banks are a recipe of the Water Lab's (islandrock.js).
      streams.add({x,z,dx,dz,len2:dx*dx+dz*dz||1,half,paved:false,city:false,section:RK&&dx*dx+dz*dz>1?RK.section(half*2,g.H[k]<.6):null},Math.min(x,u)-pad,Math.min(z,v)-pad,Math.max(x,u)+pad,Math.max(z,v)+pad);
    }
    // (4.7) A city's streams (cityhydro.js): reaches with a level of their own, pools and riffles, from the ground as it is drawn here. A stretch in a pipe is not there at all.
    const HY=typeof OzoneCityHydro!=='undefined'?OzoneCityHydro:typeof module==='object'&&typeof require==='function'?require('./cityhydro'):null;
    if(g.hydro&&HY){
      // (4.7.2) how far to a street's edge, so that a stream is cut down to go under it (cityhydro.js profile)
      const near=new Map(),C=64,put=(k,s)=>{let L=near.get(k);if(!L)near.set(k,L=[]);L.push(s);};
      for(const road of g.roads){if(road.bridge||road.rail)continue;for(let i=1;i<road.line.length;i++){const a=road.line[i-1],b=road.line[i],s=[a[0],a[1],b[0]-a[0],b[1]-a[1],road.half||3],p=HY.APPROACH+s[4];
        for(let cx=Math.floor((Math.min(a[0],b[0])-p)/C);cx<=Math.floor((Math.max(a[0],b[0])+p)/C);cx++)for(let cz=Math.floor((Math.min(a[1],b[1])-p)/C);cz<=Math.floor((Math.max(a[1],b[1])+p)/C);cz++)put(cx+'/'+cz,s);}}
      const gapTo=(x,z)=>{let d=99;for(const s of near.get(Math.floor(x/C)+'/'+Math.floor(z/C))||[]){const t=clamp(((x-s[0])*s[2]+(z-s[1])*s[3])/(s[2]*s[2]+s[3]*s[3]||1),0,1);d=Math.min(d,Math.hypot(x-s[0]-s[2]*t,z-s[1]-s[3]*t)-s[4]);}return d;};
      HY.profile(g.hydro,world.height,gapTo);
      for(const R of g.hydro.reaches)for(let i=1;i<R.x.length;i++){if(!(R.open[i-1]>0||R.open[i]>0))continue;
        const x=R.x[i-1],z=R.z[i-1],u=R.x[i],v=R.z[i],dx=u-x,dz=v-z,half=(R.half[i-1]+R.half[i])/2,pad=half+8,l=Math.hypot(dx,dz)||1;
        streams.add({x,z,dx,dz,len2:dx*dx+dz*dz||1,half,paved:false,city:false,section:RK?RK.section(half*2,R.lev[i]<.6):null,ux:dx/l,uz:dz/l,
          lev:[R.lev[i-1],R.lev[i]],fill:[R.fill[i-1],R.fill[i]],open:[R.open[i-1],R.open[i]],riffle:[R.riffle[i-1],R.riffle[i]],speed:[R.speed[i-1],R.speed[i]]},Math.min(x,u)-pad,Math.min(z,v)-pad,Math.max(x,u)+pad,Math.max(z,v)+pad);}}
    function pave(){ // the roads as they are now (again once one has been laid again: relay)
    roads.clear();crossings.clear();bridges.length=0;turns.clear();rounded=false;
    if(g.city?.detail&&DT)for(const c of g.city.detail.corners){const b=DT.reach(c);turns.add({c,x0:b[0],z0:b[1],x1:b[2],z1:b[3]},...b);rounded=true;}
    if(g.city?.detail&&DT)for(const c of g.city.detail.bays||[]){const b=DT.bayReach(c);turns.add({c,x0:b[0],z0:b[1],x1:b[2],z1:b[3]},...b);rounded=true;}
    for(const road of g.roads){
      for(let i=1;i<road.line.length;i++)segment(roads,road.line[i-1],road.line[i],road.half,road.paved,!!(g.city&&road.city&&!road.bridge));
      if(road.bridge&&road.city){
        // A city bridge is one straight span between its two ends (Atlantic Harbour's all run south).
        const [[x0,z0],[x1,z1]]=road.line,length=Math.hypot(x1-x0,z1-z0),ux=(x1-x0)/length,uz=(z1-z0)/length;
        const x=(x0+x1)/2,z=(z0+z1)/2,margin=length/2;
        const bridge={x,z,ux,uz,margin,halfSpan:margin-5,width:road.half,paved:true,city:true};
        crossings.add(bridge,Math.min(x0,x1)-road.half*Math.abs(uz),Math.min(z0,z1)-road.half*Math.abs(ux),Math.max(x0,x1)+road.half*Math.abs(uz),Math.max(z0,z1)+road.half*Math.abs(ux));
        bridges.push(bridge);
        continue;
      }
      if(road.name==='Driveway'||g.city)continue;
      // A regional grid node on a straight road is not a physical break.
      // Extend the search across those nodes so a deck can straddle one.
      const points=[];
      for(const point of road.line){
        if(points.length>=2){
          const [a,b]=points.slice(-2),dx=b[0]-a[0],dz=b[1]-a[1];
          const ex=point[0]-b[0],ez=point[1]-b[1];
          if(Math.abs(dx*ez-dz*ex)<1e-6&&dx*ex+dz*ez>0)points.pop();
        }
        points.push(point);
      }
      for(let i=1;i<points.length;i++)addCrossings(road,points[i-1],points[i]);
    }
    }
    pave();
    function addCrossings(road,start,end){
      const [x,z]=start,dx=end[0]-x,dz=end[1]-z,length=Math.hypot(dx,dz);
      if(length<10)return;
      const ux=dx/length,uz=dz/length;
      const candidates=new Set();
      for(let along=0;along<=length+32;along+=32){
        const d=Math.min(along,length);
        for(const stream of streams.get(x+d*ux,z+d*uz)||[])candidates.add(stream);
      }
      for(const stream of candidates){
        const cross=ux*stream.dz-uz*stream.dx;
        const sine=Math.abs(cross)/Math.sqrt(stream.len2);
        if(sine<.35)continue;
        const sx=stream.x-x,sz=stream.z-z;
        const along=(sx*stream.dz-sz*stream.dx)/cross;
        const t=(sx*uz-sz*ux)/cross;
        if(t<0||t>1||along<=0||along>=length)continue;
        const halfSpan=(stream.half+1.3+road.half*Math.sqrt(1-sine*sine))/sine;
        const margin=halfSpan+4;
        if(along<margin||length-along<margin)continue;
        const cx=x+along*ux,cz=z+along*uz;
        if(world.height(cx,cz)<1||g.lake[key(cx,cz)]||crossings.get(cx,cz)?.some(b=>Math.hypot(b.x-cx,b.z-cz)<b.margin+margin))continue;
        const bridge={x:cx,z:cz,ux,uz,halfSpan,margin,width:road.half,paved:road.paved};
        const pad=margin+road.half+2;
        crossings.add(bridge,cx-pad,cz-pad,cx+pad,cz+pad);
        bridges.push(bridge);
      }
    }
    function deckHeight(bridge,along,side){
      const {x,z,ux,uz,halfSpan,margin}=bridge;
      if(bridge.city){
        const t=clamp(.5+.5*along/margin,0,1);
        return (1-t)*world.height(x-margin*ux-side*uz,z-margin*uz+side*ux)+t*world.height(x+margin*ux-side*uz,z+margin*uz+side*ux)+4*t*(1-t)*1.4;
      }
      const blend=clamp((margin-Math.abs(along))/(margin-halfSpan),0,1);
      return world.height(x+along*ux-side*uz,z+along*uz+side*ux)+1.1*blend*blend*(3-2*blend);
    }
    function deckAt(x,z){
      for(const b of crossings.get(x,z)||[]){
        const dx=x-b.x,dz=z-b.z,along=dx*b.ux+dz*b.uz,side=dz*b.ux-dx*b.uz;
        if(Math.abs(along)<b.margin&&Math.abs(side)<=b.width)return deckHeight(b,along,side);
      }
      // (4.7) The pads, quays, piers and benches of the big works (infra.js) are floors too.
      if(plan&&plan.infra)return plan.infra.deck(x,z);
      return -Infinity;
    }
    function edge(index,x,z,out){
      let best=6,items=index.get(x,z);
      if(items)for(const s of items){
        const a=x-s.x,b=z-s.z,t=clamp((a*s.dx+b*s.dz)/s.len2,0,1);
        const d=Math.sqrt((a-s.dx*t)**2+(b-s.dz*t)**2)-s.half;
        if(d<best){best=d;if(out){out.paved=s.paved;out.kerbed=s.city;}}
      }
      // Where two kerbs meet on a curve (roaddetail.js), the road reaches to it: for the wheels, and for what is drawn.
      if(rounded&&index===roads&&best>-3&&(items=turns.get(x,z)))for(const q of items){if(x<q.x0||x>q.x1||z<q.z0||z>q.z1)continue;const d=q.c.bay?DT.bay(q.c,x,z):best>-1?DT.corner(q.c,x,z):Infinity;if(d<best){best=d;if(out){out.paved=1;out.kerbed=true;}}}
      return best;
    }
    function blocked(x,z,radius,over){ // over (4.7): for one on foot, how far they are above the ground: what is ridden (ride) is no wall to them, nor what is lower than they have jumped
      return !!homes.get(x,z)?.some(b=>!b.off&&!(over!==undefined&&(b.ride||b.height<=1.35&&over>b.height-.1))&&nearWall(b.rings[0],x,z,radius));
    }
    /* (4.7) WHAT IS RIDDEN UP AND OVER (skate.js; cityworks.js gives its block a `ride`): a kicker, a quarter pipe, a half pipe, a skate park.
     * ramp(x, z) → the top of one here (or −Infinity): the floor of whoever is on foot, as a car's roof is. rampHit: its side, to one who
     * comes at it from outside and lower than a step below its top there; from on it, nothing of it is in the way. */
    const rideBase=b=>b.base??(b.base=sample(b.ride.ox,b.ride.oz).y);
    function ramp(x,z){
      let top=-Infinity;for(const b of homes.get(x,z)||[])if(b.ride&&!b.off){const h=b.ride.top(x,z);if(h>=0&&rideBase(b)+h>top)top=rideBase(b)+h;}
      return top;
    }
    function rampHit(x,z,radius,feet,fromX,fromZ){
      let hit=null;
      for(const b of homes.get(x,z)||[]){
        if(!b.ride||b.off||b.ride.top(fromX,fromZ)>=0)continue;const c=wallContact(b.rings[0],x,z,radius);if(!c||hit&&c.depth<=hit.depth)continue;
        const d=radius-c.depth+.08,h=b.ride.top(x-c.nx*d,z-c.nz*d);if(h>=0&&rideBase(b)+h>feet+.55)hit=c;
      }
      return hit;
    }
    /** The deepest wall a circle is in: {nx, nz, depth, building} or null. What a vehicle can knock over (cityworks.js: loose)
     *  is no wall to it: islandflight.js collide() deals with that. */
    function wallHit(x,z,radius){
      let hit=null;
      for(const b of homes.get(x,z)||[]){if(b.loose)continue;const c=wallContact(b.rings[0],x,z,radius);if(c&&(!hit||c.depth>hit.depth)){c.building=b;hit=c;}}
      return hit;
    }
    /** The deepest thing a walker's circle touches, what is loose (furniture) too: {nx, nz, depth, small} or null; small: a post, a stem, what one steps round. */
    function touch(x,z,radius,from,over){ // from: the feet of one who jumps, who is over a boulder lower than that; over: how far they are above the ground (4.6), and so over a rail, a bench, a fence or a barrier lower than that
      let hit=null;const take=(c,small)=>{if(c&&(!hit||c.depth>hit.depth)){hit=c;c.small=small;}};
      for(const b of homes.get(x,z)||[])if(!b.off&&!b.ride&&!(over!==undefined&&b.height<=1.35&&over>b.height-.1))take(wallContact(b.rings[0],x,z,radius),Math.max(b.w||9,b.depth||9)<1.6);
      const t=trunkHit(x,z,radius-.05);if(t){const d=Math.hypot(x-t.x,z-t.z)||1;take({nx:(x-t.x)/d,nz:(z-t.z)/d,depth:radius-.05-d},true);}
      if(rock&&!(from!==undefined&&rock.boulderTop(x,z,radius-.12)<from+.05))take(rock.boulderHit(x,z,radius-.12),true);
      return hit;
    }
    /* THE CUT OF A STREAM (2.5, islandrock.js dig): its bed below the land, its water in it, its banks to the lab's recipe.
     * Beside a road there is none (the stream goes under in a pipe), but under a bridge the bank runs on. */
    const openAt=(x,z,road,deck)=>{
      if(g.hydro)return deck>-Infinity?1:clamp((road-WALK_BACK-.4)/1.3,0,1); // (4.7) in town too, and under a street and its sidewalks in a culvert
      if(g.city&&I.urbanAt(g,x,z)>.2)return 0;
      if(deck>-Infinity)return 1;
      for(const b of crossings.get(x,z)||[]){const dx=x-b.x,dz=z-b.z;if(Math.abs(dx*b.ux+dz*b.uz)<b.halfSpan+3&&Math.abs(dz*b.ux-dx*b.uz)<b.width+4)return 1;}
      return clamp((road-.3)/2.7,0,1);
    };
    /** The height of the land with its streams cut into it. */
    function land(x,z){
      const h=world.height(x,z);if(!rock||h<=.05||!streams.get(x,z)||g.lake[key(x,z)]||!rock.bank(x,z))return h;
      const c=rock.dig(x,z,h,openAt(x,z,edge(roads,x,z),deckAt(x,z)));return c?c.ground:h;
    }
    function sample(x,z,o={}){ // o.res: the spacing of what is being made of it (m), where that is coarse
      const k=key(x,z);let h=world.height(x,z,o.res);
      o.biome=cover(x,z,k);const bare=!!g.coast?.live;if(bare&&!o.biome)o.biome=g.coast.bed[k]; // (4.15) under a live sea (coastsea.js) the ground is drawn as it is, without water
      o.paved=false;o.kerbed=false;
      o.road=edge(roads,x,z,o);
      if(g.hydro&&HY&&o.road>3.5){const c=HY.calm(g.hydro,x,z);if(c<.35)h+=.11*(1-c/.35)*Math.min(1,(o.road-3.5)/3)*(offset(x/3.7,z/3.7)+.5*offset(x/1.3+9,z/1.3));} // (4.7) a pond's shore is not drawn with a ruler from one point of the grid to the next
      o.river=edge(streams,x,z);
      o.water=bare&&!g.lake[k]?Math.min(h-.3,-.3):Math.max(0,g.lake[k]);
      // Lower the visible stream surface slightly below the adjacent bank.
      o.deck=deckAt(x,z);
      const stream=o.river<0&&h>0&&(o.road>.1||o.deck>-Infinity)&&!g.hydro; // (4.7) a city's stream is drawn where it is cut, and nowhere else
      o.marine=!stream&&!bare&&!g.lake[k]&&h<.6?swell(x,z):0;
      o.lake=!!g.lake[k]&&!(g.hydro&&g.lake[k]<h-.02); // (4.7) a pond's level is kept a cell beyond its water: dry ground there is no lake
      o.flow=null;
      const cut=rock&&!o.lake&&h>.05&&o.river<7.5?rock.dig(x,z,h,openAt(x,z,o.road,o.deck)):null;
      o.cut=!!cut;
      if(cut){
        // The water's own surface: in the bed never less than 12 cm deep, on the bank where the ground is below it.
        if(cut.flow&&!o.lake)o.water=0; // (4.7) by a pond the stream's own level counts, not the pond's a cell away
        const top=cut.r<=0?Math.min(h-.18,Math.max(cut.level,cut.ground+.12)):cut.level;
        h=cut.ground;o.water=Math.max(o.water,top>h?top:0);o.ground=h;o.depth=Math.max(top,o.water)-h;
        if(cut.flow){o.flow=cut.flow;o.flowT=cut.t;}
        o.renderY=Math.max(h,top,o.water);o.y=Math.max(h,o.water>top?o.water:h,o.deck);
      }else{
        o.ground=h;
        // How far above water, by a stream: reckoned from its bank, so that the edge drawn between two points lies true.
        o.depth=stream?Math.max(o.water-h,.12):rock&&!g.hydro&&!o.lake&&o.water<h&&o.river<9?Math.max(o.water-h,-.25-.3*o.river):o.water-h;
        o.renderY=stream?Math.max(h-.18,o.water):Math.max(h,o.water);
        o.y=Math.max(stream?h-.3:h,o.water,o.deck);
      }
      // The sidewalk's kerb: what the wheels and the feet stand on (the slab drawn is islandflight.js's kerb chunks).
      o.kerb=o.kerbed&&o.deck===-Infinity&&o.water<=h?kerbLift(o.road):0;
      o.y+=o.kerb;
      o.wadeDepth=o.deck>=o.y?0:o.depth;
      if(bare&&S.tide&&!o.lake&&o.res===undefined&&!o.cut&&o.deck<o.y){ // what stands over it now: waded in, and out of one's depth swum in, the feet hanging
        const t=S.tide.top(x,z,h);o.wadeDepth=t?S.tide.still(x,z)-h:-.3;if(t)o.y=Math.max(o.y,t.y-(S.tide.swims?NAV.EYE-.34:0));
      }
      // The freeway (3.1, freeway.js): only for one who says how high they are (o.from: what they stand on): it goes over whoever does not.
      o.free=null;
      if(o.from!==undefined&&g.freeway){const q=g.freeway.deck(x,z,o.from);if(q&&q.y>o.y-1){o.free=q.part;o.deck=o.y=q.y;o.kerb=0;o.kerbed=false;o.paved=true;o.road=-3;o.wadeDepth=0;}}
      return o;
    }
    /* STREETS UP CLOSE (2.0): for a city, the sidewalk slab a kerb above the road with its kerb face and the slope at its
     * back, and the paint on the road (centre lines, lane lines, zebra crossings and stop lines at junctions, manhole
     * covers), for one square chunk of the plan. The kerb is cut where the sidewalk runs into another street. Slab vertices
     * are in the terrain layout (STRIDE: drawn as ground, its edge distance so the ground shader paves it); paint in the
     * prop layout (PROP_STRIDE). Nothing for a world without a city. */
    // With its detail (roaddetail.js) a city's streets are the links of its network: from junction to junction, each with the rule of both.
    const linksOf=()=>{const D=g.city.detail,out=[];for(const l of D.N.links){if(l.kind!=='street'&&l.kind!=='harbour'||l.level)continue;let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;for(const [x,z] of l.line){x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z);}
      out.push({r:{line:l.line},link:l,cum:l.cum,len:l.len,half:l.half,cls:l.cls,box:[x0-l.half-4,z0-l.half-4,x1+l.half+4,z1+l.half+4],a:l.from,b:l.to,arms:[D.arm(l.id,0),D.arm(l.id,1)],beat:D.phase(l)});}return out;};
    const streetsOf=()=>g.city&&g.city.detail?linksOf():g.city?g.roads.filter(r=>r.city&&!r.bridge&&r.line.length>1).map(r=>{
      const cum=[0];for(let i=1;i<r.line.length;i++)cum.push(cum[i-1]+Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]));
      let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;for(const [x,z] of r.line){x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z);}
      return {r,cum,len:cum.at(-1),half:r.half,cls:r.cls??(r.half>=6?0:r.half>=4.4?1:2),box:[x0-r.half-4,z0-r.half-4,x1+r.half+4,z1+r.half+4],a:r.line[0].join('/'),b:r.line.at(-1).join('/')};
    }):[],streetRoads=streetsOf(),degree=new Map(),count=()=>{degree.clear();for(const q of streetRoads)for(const k of [q.a,q.b])degree.set(k,(degree.get(k)||0)+1);};count();
    /** A road has been laid again, and what stood by it moved (roadworks.js): the ground, the walls, the kerbs and the paint are to be asked anew. */
    function relay(){pave();build();streetRoads.splice(0,streetRoads.length,...streetsOf());count();crossingMemo.clear();lattice.clear();}
    function along(q,s){
      s=clamp(s,0,q.len);let i=1;while(i<q.cum.length-1&&q.cum[i]<s)i++;
      const a=q.r.line[i-1],b=q.r.line[i],l=Math.max(1e-6,q.cum[i]-q.cum[i-1]),u=(s-q.cum[i-1])/l;
      return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,(b[0]-a[0])/l,(b[1]-a[1])/l];
    }
    // Where a street's own sidewalk begins, coming in from a junction at its start (end=false) or its end: the crossing.
    const crossingMemo=new Map();
    function crossingAt(q,end){
      if(q.link){const a=q.arms[+end];return a&&a.line!=null?a.cross:null;}
      const id=streetRoads.indexOf(q)*2+(end?1:0);if(crossingMemo.has(id))return crossingMemo.get(id);
      let at=null;
      if((degree.get(end?q.b:q.a)||0)>=3)for(let d=0;d<Math.min(40,q.len/2-3);d+=.5){
        const [x,z,dx,dz]=along(q,end?q.len-d:d),o=q.half+1.2;
        if(edge(roads,x-dz*o,z+dx*o)>.85&&edge(roads,x+dz*o,z-dx*o)>.85){at=d;break;}
      }
      crossingMemo.set(id,at);return at;
    }
    const a0={};
    // What lies on a street (streetmarks.js), worked out once for each.
    let marked=new WeakMap();const marksOf=q=>{let L=marked.get(q);if(!L){L=SM.of(g.city.detail,q.link,{seed:g.city.detail.seed,height:(x,z)=>world.height(x,z)});marked.set(q,L);}return L;};
    /** What lies on a street of the city, by its link: for whoever splashes through it. */
    const marksOn=link=>{const q=streetRoads.find(q=>q.link===link);return q&&SM?marksOf(q):[];};
    function streetChunk(ci,cj,size){
      const X0=ci*size,Z0=cj*size,X1=X0+size,Z1=Z0+size,slab=[],paint=[],marks=[],pits=[];
      // (4.10) The last three say what the walk is made of, for the ground shader (streetmarks.js WALK): metres along the street, how wide the grass
      // strip by the kerb is, and −10 less its finish (less .5 where what lies behind it is paved too). e is metres from the kerb.
      const vert=(x,y,z,e,s=0,v=0,f=-10)=>{sample(x,z,a0);const c=PW.BIOMES[I.names[a0.biome]]?.[0]||[169,157,124];slab.push(x,y,z,c[0]/255,c[1]/255,c[2]/255,-1,e,1,0,0,0,0,0,0,0,-1,0,s,v,f);};
      const quad=(A,B,C,D)=>{for(const v of [A,B,C,A,C,D])vert(...v);};
      const tint={white:[.93,.93,.9],yellow:[.95,.76,.2],cover:[.22,.22,.23],patch:[.145,.145,.15],damp:[.1,.105,.11],grit:[.37,.33,.27],blue:[.1,.27,.56],soil:[.17,.125,.085],mulch:[.27,.17,.1],stone:[.6,.585,.55],stoneSide:[.43,.42,.4]};
      const dab=(P,col)=>{for(const k of [0,1,2,0,2,3])paint.push(P[k][0],P[k][1],P[k][2],...tint[col],0,1,0,0,0,0,0);};
      // A painted rectangle along the street: from s0 to s1 along it, from o0 to o1 across it (right +).
      const stripe=(q,s0,s1,o0,o1,col)=>{
        const [x0,z0,dx,dz]=along(q,s0),[x1,z1]=along(q,s1),P=[[x0,z0,o0],[x1,z1,o0],[x1,z1,o1],[x0,z0,o1]].map(([x,z,o])=>{const px=x-dz*o,pz=z+dx*o;return [px,sample(px,pz,a0).renderY+.035,pz];});
        dab(P,col);
      };
      /** (4.10) The grass of the strip between kerb and walk, standing: a few dozen blades to the metre, thinner where it is trodden. */
      const tuft=(P,C,v)=>{const n=44,l=(a,b,t)=>a+(b-a)*t;sample(C[1][0],C[1][2],a0);const c=PW.BIOMES[I.names[a0.biome]]?.[0]||[120,140,70];
        for(let i=0;i<n;i++){const k=Math.round(C[0][0]*50+i*13),m=Math.round(C[0][2]*50+i*7),u=mix(k,m,91),w=mix(k,m,92),e=.24+(v-.3)*w,f=e/WALK,h=.045+.075*mix(k,m,93),a=mix(k,m,94)*6.283,
          x=l(l(P[1][0],P[2][0],f),l(C[1][0],C[2][0],f),u),y=l(l(P[1][1],P[2][1],f),l(C[1][1],C[2][1],f),u),z=l(l(P[1][2],P[2][2],f),l(C[1][2],C[2][2],f),u),t=.55+.5*mix(k,m,95),col=[c[0]/255*t*.86,c[1]/255*t,c[2]/255*t*.7],r=.011;
          for(const [dx,dy,dz] of [[Math.cos(a)*r,-.01,Math.sin(a)*r],[-Math.cos(a)*r,-.01,-Math.sin(a)*r],[Math.sin(a)*h*.4,h,-Math.cos(a)*h*.4]])pits.push(x+dx,y+dy,z+dz,...col,0,1,0,0,0,0,0);}};
      for(const q of streetRoads){
        if(q.box[2]<X0||q.box[0]>X1||q.box[3]<Z0||q.box[1]>Z1)continue;
        const inChunk=(x,z)=>x>=X0&&x<X1&&z>=Z0&&z<Z1;
        // The kerb, both sides, in 1.25 m steps.
        const step=1.25,n=Math.max(1,Math.ceil(q.len/step));
        for(const side of [1,-1]){
          let prev=null;const way=finishOf(q,side);
          // Where the kerb stands back for a parking bay (3.5), it turns at the bay's own corners.
          const lay=q.link&&g.city.detail.baysOf?g.city.detail.baysOf(q.link.id,side):[],S=Array.from({length:n+1},(_,k)=>Math.min(q.len,k*step));
          if(lay.length){for(const b of lay)S.push(b.s0,b.s0+DT.BAY.slant,b.s1-DT.BAY.slant,b.s1);S.sort((a,b)=>a-b);}
          const strip=way.verge?vergeOf(q,side,S,lay):null;
          for(const [k,s] of S.entries()){
            const [x,z,dx,dz]=along(q,s),nx=-dz*side,nz=dx*side,back=lay.length?g.city.detail.bayOf(q.link.id,side,s):0,part=back||lay.some(b=>s>b.s0-3&&s<b.s1+3);
            const at=e=>[x+nx*(q.half+back+e),z+nz*(q.half+back+e)];
            const [kx,kz]=at(0),[wx,wz]=at(WALK),far=edge(roads,...at(BANK))>BANK-.5,E3=far?BANK:WALK_BACK,E2=far?BANK_MID:(WALK+WALK_BACK)/2,[mx,mz]=at(E2),[bx,bz]=at(E3);
            // Cut where the sidewalk would stand in another street (a junction) or the kerb line is not this street's edge.
            const ok=kx>=X0-2&&kx<X1+2&&kz>=Z0-2&&kz<Z1+2&&edge(roads,wx,wz)>(part?WALK*.6:WALK-.3)&&edge(roads,kx,kz)>-.25&&deckAt(kx,kz)===-Infinity;
            if(!ok){prev=null;continue;}
            const g0=sample(kx-nx*.05,kz-nz*.05,a0).renderY,g1=sample(wx,wz,a0).renderY,gm=sample(mx,mz,a0).renderY,g2=sample(bx,bz,a0).renderY;
            const f=-10-way.kind-(hardscape(...at(5))?.5:0),v=strip?strip[k]:0,cur=[[kx,g0,kz,0,s,v,f],[kx,g0+KERB,kz,0,s,v,f],[wx,g1+KERB,wz,WALK,s,v,f],[mx,gm+(far?bankAt(E2):KERB/2)+.012,mz,E2,s,v,f],[bx,g2+.012,bz,E3,s,v,f]];
            if(prev&&inChunk(prev[0][0],prev[0][2])){ // each length belongs to the square it begins in, so none is missing where two squares meet
              const P=prev.map(q=>[...q.slice(0,6),f]);if(v>.3&&P[0][5]>.3)tuft(P,cur,v);
              for(let h=0;h<4;h++)if(side>0)quad(P[h],P[h+1],cur[h+1],cur[h]);else quad(P[h],cur[h],cur[h+1],P[h+1]);
            }
            prev=cur;
          }
        }
        // Paint: only on the stretch between the crossings, in this chunk.
        const sa=crossingAt(q,false),sb=crossingAt(q,true),from=(sa??0)+(sa!=null?3.6:0),to=q.len-((sb??0)+(sb!=null?3.6:0));
        const mid=s=>{const [x,z]=along(q,s);return inChunk(x,z);};
        if(q.link){detailed(q,sa,sb,mid,stripe,dab,inChunk);if(SM)for(const m of marksOf(q)){const [x,z]=along(q,m.s);if(inChunk(x,z))SM.mesh(m,s=>along(q,s),(x,z)=>sample(x,z,a0).renderY,v=>marks.push(...v));}continue;}
        if(q.cls<2&&to>from)for(let s=from;s<to;s+=q.cls===0?2:9){
          if(!mid(s))continue;
          if(q.cls===0)for(const o of [-.13,.13])stripe(q,s,Math.min(to,s+2),o-.06,o+.06,'yellow');
          else stripe(q,s,Math.min(to,s+3),-.06,.06,'yellow');
        }
        if(q.half>=6&&to>from)for(let s=from;s<to;s+=9){if(!mid(s))continue;for(const o of [-q.half/2,q.half/2])stripe(q,s,Math.min(to,s+3),o-.06,o+.06,'white');}
        // Manhole covers now and then, in the lane.
        for(let s=from+11;s<to;s+=37+((Math.abs(q.box[0]*7+q.box[1]*3)|0)%17)){if(!mid(s))continue;const o=q.half*.3;stripe(q,s,s+.7,o-.35,o+.35,'cover');}
        // At each crossing: the zebra across the street, and the stop line on the side coming in.
        for(const [d,end] of [[sa,false],[sb,true]]){
          if(d==null)continue;const s0=end?q.len-d-3:d,sx=end?q.len-d:d+3;
          if(!mid(s0+1.5))continue;
          for(let o=-q.half+.4;o<q.half-.3;o+=1)stripe(q,s0,s0+3,o,o+.5,'white');
          // Coming in: at the end, the right-hand half (+); at the start, the left-hand (−) half, driven the other way.
          if(end)stripe(q,s0-.9,s0-.5,0,q.half-.2,'white');else stripe(q,sx+.5,sx+.9,-q.half+.2,0,'white');
        }
      }
      if(g.city.detail)for(const c of g.city.detail.corners)round(c);
      /** The kerb and the walk round a corner, on the curve the ground itself has there. */
      function round(c){
        const m=DT.arc(c,.5);if(m[0]<X0||m[0]>=X1||m[1]<Z0||m[1]>=Z1)return;let prev=null,s=0,was=null;
        const o=DT.arc(c,.5,5),f=-10-walkKind(district(...o),(Math.round(m[0]*3)*31+Math.round(m[1]*3))>>>0)-(hardscape(...o)?.5:0);
        for(let k=0;k<=9;k++){
          const at=e=>DT.arc(c,k/9,e),[kx,kz]=at(0),[wx,wz]=at(WALK),[ux,uz]=at(WALK/2),far=edge(roads,...at(BANK))>BANK-.5,E3=far?BANK:WALK_BACK,E2=far?BANK_MID:(WALK+WALK_BACK)/2,[mx,mz]=at(E2),[bx,bz]=at(E3),[gx,gz]=at(-.05);if(was)s+=Math.hypot(ux-was[0],uz-was[1]);was=[ux,uz];
          const g0=sample(gx,gz,a0).renderY,g1=sample(wx,wz,a0).renderY,gm=sample(mx,mz,a0).renderY,g2=sample(bx,bz,a0).renderY,cur=[[kx,g0,kz,0,s,0,f],[kx,g0+KERB,kz,0,s,0,f],[wx,g1+KERB,wz,WALK,s,0,f],[mx,gm+(far?bankAt(E2):KERB/2)+.012,mz,E2,s,0,f],[bx,g2+.012,bz,E3,s,0,f]];
          if(prev)for(let h=0;h<4;h++)quad(prev[h],prev[h+1],cur[h+1],cur[h]);prev=cur;
        }
      }
      // (4.7.2) TREE PITS. A tree that stands in paving stands in a bed of its own: open soil with a stone kerb round it,
      // round on a sidewalk, square in the middle of town. No tree grows straight out of the concrete.
      for(let i=Math.floor(X0/6)-1;i<=Math.floor(X1/6);i++)for(let j=Math.floor(Z0/6)-1;j<=Math.floor(Z1/6);j++){
        const t=tree(i,j);if(!t||t.shrub||!(t.x>=X0&&t.x<X1&&t.z>=Z0&&t.z<Z1)||!pitAt(t))continue;
        const sq=/centre|market|civic/.test(district(t.x,t.z)),n=sq?4:10,r=sq?1.25:1.05,w=.16,up=.07,spin=sq?Math.PI/4+Math.round(mix(i,j,71)*3)*.26:mix(i,j,71),y=sample(t.x,t.z,a0).renderY+.03+(a0.kerb||0);
        const at=(k,rad,h)=>{const an=spin+k/n*Math.PI*2,px=t.x+Math.sin(an)*rad,pz=t.z+Math.cos(an)*rad;return [px,sample(px,pz,a0).renderY+.03+(a0.kerb||0)+h,pz];},soil=mix(i,j,72)<.3?'mulch':'soil';
        const road=paint.length;for(let k=0;k<n;k++){dab([[t.x,y+.025,t.z],at(k,r,.012),at(k+1,r,.012),[t.x,y+.025,t.z]],soil);
          dab([at(k,r,up),at(k+1,r,up),at(k+1,r+w,up),at(k,r+w,up)],'stone');dab([at(k,r+w,up),at(k+1,r+w,up),at(k+1,r+w,-.03),at(k,r+w,-.03)],'stoneSide');dab([at(k,r,.012),at(k+1,r,.012),at(k+1,r,up),at(k,r,up)],'stoneSide');}
        for(let k=road;k<paint.length;k++)pits.push(paint[k]);paint.length=road; // kept apart from the paint of the road: drawn with it
      }
      return {slab:new Float32Array(slab),paint:new Float32Array(paint),marks:new Float32Array(marks),pits:new Float32Array(pits)};
    }
    /** The paint of a street by the rules of its junctions (roaddetail.js): its lines up to where it is crossed, in one beat from street to street; the zebra;
     *  a bar where one stops, teeth where one gives way, nothing where one has the way; arrows on the wide ones; and the marks of its age. */
    function detailed(q,sa,sb,mid,stripe,dab,inChunk){
      const D=g.city.detail,[A,B]=q.arms,[b0,way]=q.beat,open=a=>!a?0:a.line!=null?a.line+.6:a.tight?a.cross+.5:0,start=open(A),to=q.len-open(B);
      for(const p of D.paint(q.link)){if(SM&&(p.kind==='patch'||p.kind==='damp'))continue;const n=Math.max(1,Math.ceil((p.s1-p.s0)/2));if(mid((p.s0+p.s1)/2))for(let k=0;k<n;k++)stripe(q,p.s0+(p.s1-p.s0)*k/n,p.s0+(p.s1-p.s0)*(k+1)/n,p.o0,p.o1,p.kind);}
      if(q.link.surface!=='paved'||q.half<3.2)return;
      // from: how far in the beat's row a place is; a dash is drawn where the row's count says, cut off at the ends of this street.
      const dashes=(put)=>{const u0=way>0?b0+start:b0-to,u1=way>0?b0+to:b0-start;for(let k=Math.floor(u0/9)*9;k<u1;k+=9){const a=Math.max(k,u0),b=Math.min(k+3,u1);if(b-a<.25)continue;const s0=way>0?a-b0:b0-b,s1=way>0?b-b0:b0-a;if(mid(s0))put(s0,s1);}};
      if(to>start){
        if(q.cls===0)for(let s=start;s<to;s+=2){if(mid(s))for(const o of [-.13,.13])stripe(q,s,Math.min(to,s+2),o-.06,o+.06,'yellow');}
        else if(q.cls===1)dashes((s0,s1)=>stripe(q,s0,s1,-.06,.06,'yellow'));
        if(q.half>=6)dashes((s0,s1)=>{for(const o of [-q.half/2,q.half/2])stripe(q,s0,s1,o-.06,o+.06,'white');});
        for(let k=0,s=start+11;s<to-1;k++,s+=37+Math.floor(DT.draw(1,q.link.id,'cover',0,k)*17))if(mid(s))stripe(q,s,s+.7,q.half*.3-.35,q.half*.3+.35,'cover');
      }
      for(const [a,end] of [[A,0],[B,1]]){
        if(!a||a.line==null)continue;
        const S=(s0,s1,o0,o1,col)=>end?stripe(q,q.len-s1,q.len-s0,o0,o1,col):stripe(q,s0,s1,-o1,-o0,col),here=s=>mid(end?q.len-s:s),L=a.line; // from the junction outward; o to the right of one who drives in
        if(a.zebra&&here(a.cross+2))for(let o=-q.half+.4;o<q.half-.3;o+=1)S(a.cross+.6,a.cross+3.6,o,o+.5,'white');
        if(!a.in||!here(L))continue;
        if(a.control==='stop')S(L-.2,L+.2,.12,q.half-.2,'white');
        else if(a.control==='yield')for(let o=.3;o<q.half-.4;o+=.75){const P=[[L-.25,o],[L-.25,o+.5],[L+.35,o+.25],[L+.35,o+.25]].map(([s,n])=>{const [x,z,dx,dz]=DT.from(q.link,end,s),px=x+dz*n,pz=z-dx*n;return [px,sample(px,pz,a0).renderY+.035,pz];});dab(P,'white');}
        // An arrow in each lane of a wide street, for the ways that are open from it.
        if(q.half>=6&&a.turns.length>1&&q.len>L+22&&here(L+9)){
          const can=new Set(a.turns.map(t=>t.turn)),lanes=[[q.half*.25,can.has('left')?'left':'on',can.has('on')],[q.half*.74,can.has('right')?'right':'on',can.has('on')]];
          for(const [o,turn,on] of lanes){
            const V=(s,n)=>{const [x,z,dx,dz]=DT.from(q.link,end,L+7+s),px=x+dz*(o+n),pz=z-dx*(o+n);return [px,sample(px,pz,a0).renderY+.036,pz];},T=(a,b,c)=>dab([V(...a),V(...b),V(...c),V(...c)],'white'),Q=(s0,s1,n0,n1)=>dab([V(s0,n0),V(s0,n1),V(s1,n1),V(s1,n0)],'white');
            Q(1.1,3.6,-.09,.09);if(on||turn==='on')T([0,0],[1.2,-.36],[1.2,.36]);
            if(turn!=='on'){const d=turn==='left'?-1:1;Q(1.7,1.9,Math.min(0,.62*d),Math.max(0,.62*d));T([1.8,1.05*d],[1.45,.58*d],[2.15,.58*d]);}
          }
        }
      }
    }
    // Fixed lattice and independent hashes keep the same tree in every tile.
    const mix=(i,j,s)=>{
      let k=Math.imul(i,1597334677)^Math.imul(j,3812015801)^Math.imul(p.seed+s,2246822519);
      k=Math.imul(k^(k>>>16),0x7feb352d);k=Math.imul(k^(k>>>15),0x846ca68b);
      return ((k^(k>>>16))>>>0)/4294967296;
    };
    // The City Creator 2.0 district at a point ('' outside the grown city).
    const district=(x,z)=>{const C=g.city;if(!C||!C.zones)return '';const G=C.G,gc=C.gc;
      return C.districts[C.zones[clamp(Math.floor((z+g.span/2)/gc),0,G-1)*G+clamp(Math.floor((x+g.span/2)/gc),0,G-1)]]||'';};
    // BROKEN TREES (2.0): a tree a vehicle snapped is gone from the lattice (islandflight.js draws it falling).
    const broken=new Set(),brokenKey=(i,j)=>i+','+j;
    /* THE ISLAND'S ROCK (2.5): the water's edges and the boulders (islandrock.js). */
    const WET=new Set(['marsh','fen','saltmarsh','sedgemeadow','swamp','bog','floodplain','mudflat','thicket']);
    const rock=RK?RK.make({
      seed:p.seed|0,streams,sample,offset,names:I.names,amount:opts.boulders??1,height:world.height,blocked,top:Math.max(20,g.top||0),
      urban:(x,z)=>!!g.city&&I.urbanAt(g,x,z)>.12,rock:b=>materials[b]?.[2]||0,wetland:name=>WET.has(name)?1:0,
      home:(x,z)=>!!homes.get(x,z)?.some(h=>!h.works&&(x-h.x)**2+(z-h.z)**2<20**2),
      // The water a point is in or beside, as the Water Lab and boulders.js ask of it.
      water(x,z,s){
        const own=g.lake[key(x,z)];
        const slope=()=>world.waters.coastSlope(x,z);
        if(own){const d=own-s.ground,area=g.lakeArea[key(x,z)];return d>0?{water:2,depth:d,area}:{water:0,depth:0,shore:-d,beside:2,area};}
        if(s.ground<0)return {water:1,depth:-s.ground,slope:slope()};
        if(s.ground<5&&(world.height(x+11,z)<0||world.height(x-11,z)<0||world.height(x,z+11)<0||world.height(x,z-11)<0))return {water:0,depth:0,shore:s.ground,seaShore:true,slope:slope()};
        for(const [dx,dz] of [[9,0],[-9,0],[0,9],[0,-9]]){const k=key(x+dx,z+dz),L=g.lake[k];if(L&&s.ground-L<4)return {water:0,depth:0,shore:Math.max(0,s.ground-L),beside:2,area:g.lakeArea[k]};}
        return null;
      }}):null;
    function tree(i,j){
      if(broken.size&&broken.has(brokenKey(i,j)))return null;
      return standing(i,j);
    }
    // (3.1) What the city plants, and what grows wild round it.
    const planting=CITY_TREES[climateOf(g)]||null,wildly=planting?.wild,local=k=>wildly?.get(k)??k;
    // Without a climate, a street tree's or a park's kind follows its model, as the city planted it; a wild one's its stand.
    const PLANTED={0:plantAt.rspruce,1:plantAt.smaple,2:plantAt.hemlock,3:plantAt.wbirch,5:plantAt.rmaple,7:plantAt.witherod};
    /** The kind (PLANTS) of a tree of the lattice. */
    function plantOf(t){return t.plant===undefined?natural(t)??PLANTED[t.model]:t.plant;}
    /** Which kinds grow here at all (indexes of PLANTS), for naturekit.js: no other is grown. */
    const plants=new Set(planting?[plantAt.witherod]:Object.values(PLANTED));
    for(const T of [CONIFERS,BROADLEAVES])for(const k in T)for(const q of T[k])plants.add(local(q[1]));
    for(const k in UNDER)for(const q of UNDER[k][3])plants.add(local(q[1]));
    if(planting)for(const k of ['street','town','park','yard'])for(const q of planting[k])plants.add(q[1]);
    const urban=(x,z)=>!!g.city&&(g.city.v===2?I.urbanAt(g,x,z)>.5:Math.abs(x)<640&&Math.abs(z)<565);
    // Paved ground between the buildings: islandflight.js urbanOverlay's.
    const paved2=new Set(['centre','market','port','industrial','civic']),paved1=(g.city?.blocks||[]).filter(b=>b.district!=='park'&&b.district!=='residential'),lots=g.city?.activity?.lots||[];
    const hardscape=(x,z)=>!!g.city&&(paved2.has(district(x,z))||paved1.some(b=>x>b.west-5&&x<b.east+5&&z>b.north-5&&z<b.south+5)||lots.some(l=>Math.abs(x-l.x)<l.side/2&&Math.abs(z-l.z)<l.side/2));
    /** (4.7.2) Whether a tree stands in paving, and so in a pit of its own (streetChunk): in a paved district, or in the sidewalk. (4.10) One in the lawn behind the walk stands in grass. */
    const pitAt=t=>!!g.city&&(hardscape(t.x,t.z)||!!t.street&&edge(roads,t.x,t.z)<WALK+.2);
    /* (4.10) WHAT A SIDEWALK IS MADE OF, by the quarter it runs through and its street: 0 poured concrete in panels, 1 concrete with a brick band along
     * the kerb, 2 brick, 3 stone flags in courses, 4 asphalt between concrete edges. One side of one street is all of one finish. */
    const WALKS={centre:[3,3,1,2],market:[1,2,1,3],civic:[3,3,0],port:[4,4,0,2],industrial:[4,0,4],residential:[0,0,0,0,0,0,2],park:[0,0,2]};
    const walkKind=(d,h)=>{const L=WALKS[d]||[0];return L[h%L.length];};
    const walkMemo=new WeakMap();
    function finishOf(q,side){
      let m=walkMemo.get(q);if(!m)walkMemo.set(q,m={});if(m[side])return m[side];
      const n={};for(const u of [.2,.5,.8]){const [x,z,dx,dz]=along(q,u*q.len),d=district(x-dz*side*(q.half+7),z+dx*side*(q.half+7));n[d]=(n[d]||0)+1;}
      const d=Object.keys(n).sort((a,b)=>n[b]-n[a])[0],h=((Math.round(q.box[0])*73856093)^(Math.round(q.box[3])*19349663))>>>7;
      return m[side]={kind:walkKind(d,h),district:d,verge:/residential|park|civic|vacant/.test(d)&&(h+(side>0?0:3))%8<6};
    }
    /** How wide the grass strip between kerb and walk is at each step along one side of a street: none by a parking bay, near a junction, or where a building
     *  stands close behind; and it comes to an end over a step, not in a stub. */
    const VERGE=1.0;
    function vergeOf(q,side,S,lay){
      const sa=crossingAt(q,false),sb=crossingAt(q,true),ok=S.map(s=>{
        if(s<(sa??0)+5||s>q.len-(sb??0)-5||lay.some(b=>s>b.s0-2.5&&s<b.s1+2.5))return 0;
        const [x,z,dx,dz]=along(q,s),at=e=>[x-dz*side*(q.half+e),z+dx*side*(q.half+e)];
        return edge(roads,...at(WALK))>WALK-.3&&!blocked(...at(WALK+.7),.5)&&!hardscape(...at(5))?1:0;});
      for(let i=0;i<ok.length;){if(!ok[i]){i++;continue;}let j=i;while(j<ok.length&&ok[j])j++;if(j-i<6)for(let k=i;k<j;k++)ok[k]=0;i=j;}
      return ok.map((v,i)=>v&&ok[i-1]&&ok[i+1]?VERGE:0);
    }
    /** A sapling or a shrub between the trees, or null: a lattice of its own, half a cell off the trees'. */
    function sapling(i,j){
      const x=(i+.6+.8*mix(i,j,32))*6,z=(j+.6+.8*mix(i,j,33))*6,b=I.names[cover(x,z,key(x,z))],U=UNDER[b];
      if(!U||g.freeway&&g.freeway.strip(x,z,3.2)||mix(i,j,34)>U[0]*(1+.5*offset(x/31,z/31))||edge(roads,x,z)<1.6||edge(streams,x,z)<.9||blocked(x,z,2)||urban(x,z))return null;
      const y=land(x,z);
      if(y<=Math.max(0,g.lake[key(x,z)])+.12||soaked(x,z)||floored(x,z))return null;
      const plant=local(pick(U[3],mix(i,j,35))),low=PLANTS[plant][3]===false;
      return {x,y,z,h:Math.max(.35,Math.min(low?1.9:9,U[1]*(1+U[2]*(mix(i,j,36)*1.6-.6)))),plant,tone:mix(i,j,37)};
    }
    /** How a tree is drawn: [turn, tint, kind, a draw 0..1]. */
    const look=t=>[t.tone*6.2831853,.84+.3*mix(t.i,t.j,38),plantOf(t),mix(t.i,t.j,39)];
    /** What stands in a 96 m block (16 × 16 of the lattice), for naturekit.js: x, y, z, height, turn, tint, kind, a draw. */
    /** On the floor of something a game has laid there (games/pigeoncity/world.js settle: a camp with a floor, so many metres): nothing grows through it. */
    const floored=(x,z)=>!!plan&&!!plan.infra&&plan.infra.cleared(x,z)>1||!!plan&&plan.camps.some(q=>q.floor&&Math.abs(q.x-x)<q.floor&&Math.hypot(q.x-x,q.z-z)<q.floor)||!!g.freeway&&!!g.freeway.near(x,z)&&g.freeway.low(x,z,world.height(x,z));
    /** No tree grows out of a boulder: those of a square are asked for before its trees are. */
    function clearTrees(x,z,side){rock?.clear(x,z,side,standing,t=>broken.add(brokenKey(t.i,t.j)));}
    function standBlock(bi,bj){
      clearTrees(bi*96,bj*96,96);
      const out=[];
      for(let i=bi*16;i<bi*16+16;i++)for(let j=bj*16;j<bj*16+16;j++){
        const t=tree(i,j),u=sapling(i,j);
        if(t)out.push(t.x,t.y-.12,t.z,t.h,...look(t));
        if(u)out.push(u.x,u.y-.06,u.z,u.h,u.tone*6.2831853,.84+.3*mix(i,j,40),u.plant,mix(i,j,41));
      }
      return new Float32Array(out);
    }
    /** What grows low in an 8 m block, the same way; the kind an index into COVER_KINDS, its fraction half its dryness. */
    function coverBlock(bi,bj){
      const out=[],a={},ferns=fernSites(grassBlock(bi,bj));
      ferns.forEach((s,k)=>{for(let q=0;q<s.length;q+=6)out.push(s[q],s[q+1],s[q+2],s[q+3],s[q+5]*6.2831853,.86+.28*s[q+5],0,(k+.1+.8*s[q+5])/2/57.3);});
      for(let u=0;u<4;u++)for(let v=0;v<4;v++){
        const X=bi*8+u*2,Z=bj*8+v*2,name=I.names[cover(X+1,Z+1,key(X+1,Z+1))],list=LOW[name];
        if(!list||urban(X+1,Z+1))continue;
        list.forEach(([kind,density,height,spread],c)=>{
          const at=n=>mix(bi*8+u*2,bj*8+v*2,50+c*20+n);
          for(let n=Math.floor(density*4+at(0));n>0;n--){
            const x=X+2*at(n*7+1),z=Z+2*at(n*7+2);
            sample(x,z,a);
            if(a.depth>-.06||a.river<.3||a.road<.5||blocked(x,z,.4)||floored(x,z)||pooled(x,z,kind==='heath'?.05:-.35))continue;
            const dry=russet.has(name)?kind==='sedge'?.4+.4*at(n*7+3):kind==='heath'&&at(n*7+3)<.5?1.35+.5*at(n*7+4):0:name==='drygrass'||name==='desertscrub'?.6:0;
            out.push(x,a.ground-.04,z,height*(1-spread/2+spread*at(n*7+5)),6.2831853*at(n*7+6),.8+.4*at(n*7+4),COVER_KINDS.indexOf(kind)+dry/2,at(n*7+7));
          }
        });
      }
      return new Float32Array(out);
    }
    /** The grass at a place, into o: kind (-1 none), den, dry, y, clear (metres left to a road, a stream or the water; under 0, too near) and wall (a building is close). */
    const turfAt={};
    function turf(x,z,o){
      const a=sample(x,z,turfAt),name=I.names[a.biome],town=urban(x,z);
      o.y=a.ground-.02;
      const w=wild(x,z),edge=a.kerbed||town?2.5:.75;
      o.clear=Math.min(a.road-(edge-(edge+3.6)*w*w),a.river-.35,(-a.depth-.05)*6);
      if(g.freeway&&g.freeway.low(x,z,a.ground))o.clear=-1;
      const T=town&&name==='meadow'?hardscape(x,z)&&w<.5?null:district(x,z)==='vacant'?TURF.meadow:TURF.pasture:TURF[name];
      o.kind=-1;o.den=0;
      if(!T||a.depth>.4||a.road<-1.5-3*w||floored(x,z))return o;
      o.kind=T[0];o.dry=T[2];o.wall=blocked(x,z,3.5);
      o.den=T[1]*clamp(.85+.45*offset(x*.045,z*.045)+.22*offset(x*.21+7,z*.21),.25,1.25);
      if(pooled(x,z,-.3))o.den=0;
      return o;
    }
    /** What a wheel leaves its print in at (x, z) (tiretracks.js): the biome, or 'gravel road'; '' on pavement, a deck, a sidewalk,
     *  a paved yard or in water, where it leaves none. */
    function imprint(x,z){
      const a=sample(x,z,printAt);
      if(a.deck>-Infinity||a.depth>.03)return '';
      if(a.road<.1)return a.paved?'':'gravel road';
      if(a.kerbed&&a.road<2.7)return '';
      const name=I.names[a.biome]||'';
      if(name==='meadow'&&urban(x,z)&&hardscape(x,z))return '';
      return a.depth>-.12&&!/beach|dune/.test(name)?'marsh':name; // the wet edge of a pond or a stream is mud
    }
    const printAt={};
    /** The height of the ground as the nearest tiles draw it (32 m across, N cells): what lies on it is laid on their triangles. */
    const lattice=new Map(),CELL=32/N;
    function drawnY(x,z){
      const fx=x/CELL,fz=z/CELL,i=Math.floor(fx),j=Math.floor(fz),u=fx-i,v=fz-j;
      const at=(p,q)=>{const k=p*131072+q;let y=lattice.get(k);if(y===undefined){if(lattice.size>6000)lattice.clear();y=sample(p*CELL,q*CELL,printAt).renderY;lattice.set(k,y);}return y;};
      const b=at(i+1,j),c=at(i,j+1);
      if(u+v<=1){const a=at(i,j);return a+(b-a)*u+(c-a)*v;}
      const d=at(i+1,j+1);return d+(c-d)*(1-u)+(b-d)*(1-v);
    }
    function breakTree(t){broken.add(brokenKey(t.i,t.j));}
    /** In the water of a stream, which wanders from the line it was drawn on (islandrock.js). */
    const wetAt={},soaked=(x,z)=>!!rock&&edge(streams,x,z)<7.5&&sample(x,z,wetAt).depth>-.05;
    /** The kind of a wild tree: undefined where its stand has none of its own. */
    function natural(t){const list=t.stand&&(t.broad?BROADLEAVES:CONIFERS)[t.stand];return list?local(pick(list,mix(t.i,t.j,31))):undefined;}
    /** A run of one kind along the streets: whichever of a scatter of points, about 110 m apart, is the nearest; now and then another between. */
    function runOf(x,z,list,i,j){
      const S=110,a=Math.floor(x/S),b=Math.floor(z/S);let best=1e9,r=0;
      for(let u=a-1;u<=a+1;u++)for(let v=b-1;v<=b+1;v++){const d=(x-(u+mix(u,v,61))*S)**2+(z-(v+mix(u,v,62))*S)**2;if(d<best){best=d;r=mix(u,v,63);}}
      return pick(list,mix(i,j,64)<.12?mix(i,j,65):r);
    }
    /** A tree of a kind, no smaller and no taller than such a one stands. */
    function sized(t,plant){
      const R=PLANTS[plant][4];t.plant=plant;
      if(R)t.h=t.stand?Math.min(t.h,R[1]):R[0]+(R[1]-R[0])*mix(t.i,t.j,5);
      return t;
    }
    const choose=pick,wildTree=t=>{const p=natural(t);return p===undefined?t:sized(t,p);};
    function standing(i,j){
      let x=(i+.12+.76*mix(i,j,1))*6,z=(j+.12+.76*mix(i,j,2))*6;
      if(g.freeway&&g.freeway.strip(x,z,3.6))return null;
      if(g.hydro&&(edge(streams,x,z)<1.5||g.lake[key(x,z)]>world.height(x,z)-.15))return null; // (4.7) no tree of a city stands in its stream or its pond
      if(plan&&(works.get(x,z)?.some(b=>nearWall(b.rings[0],x,z,4))||plan.camps.some(q=>Math.hypot(q.x-x,q.z-z)<q.r)))return null;
      if(plan&&plan.infra&&plan.infra.cleared(x,z))return null;
      let b=I.names[cover(x,z,key(x,z))];
      // Street trees occupy the boulevard beyond the sidewalk. Test
      // each footprint, including warehouses with wide frontages.
      if(g.city&&b==='meadow'&&(g.city.v===2?I.urbanAt(g,x,z)>.5:Math.abs(x)<640&&Math.abs(z)<565)){
        const verge=edge(roads,x,z);
        if(verge>2.9&&verge<5.6&&mix(i,j,3)<.66&&!blocked(x,z,3.4)){
          // CITY TREES (2.0): street trees of three kinds (sugar maple, red maple, birch), in runs of a kind.
          const kind=offset(x/140+7,z/140)*.5+.5+(mix(i,j,8)-.5)*.3;
          const t={i,j,x,z,y:land(x,z),h:6+5*mix(i,j,5),broad:true,model:kind<.45?1:kind<.8?5:3,tone:mix(i,j,6),street:true};
          return planting?sized(t,runOf(x,z,/centre|market|port/.test(district(x,z))?planting.town:planting.street,i,j)):t;
        }
        // Parks: groves of mixed trees, conifers among them; yards: a tree here and there and shrubs by the houses;
        // civic grounds: a few trees. (City Creator 2.0's districts.)
        if(g.city.v===2&&verge>5.6){
          const d=district(x,z),r=mix(i,j,7),y=land(x,z),pick=mix(i,j,9);
          if(d==='park'&&r<.36+.28*offset(x/60,z/60)&&!blocked(x,z,5))
            return sized({i,j,x,z,y,h:8+9*mix(i,j,5),broad:pick>.25,model:pick<.15?0:pick<.25?2:pick<.6?1:pick<.85?5:3,tone:mix(i,j,6)},choose(planting.park,mix(i,j,66)));
          if(d==='residential'||d==='civic'){
            if(r<(d==='civic'?.1:.14)&&!blocked(x,z,5))return sized({i,j,x,z,y,h:6+6*mix(i,j,5),broad:pick>.12,model:pick<.12?0:pick<.55?5:pick<.8?1:3,tone:mix(i,j,6)},choose(planting[d==='civic'?'park':'yard'],mix(i,j,66)));
            if(d==='residential'&&r>.55&&r<.85&&blocked(x,z,5)&&!blocked(x,z,1.7))return {i,j,x,z,y,h:1.1+1.1*mix(i,j,5),broad:true,model:7,tone:mix(i,j,6),shrub:true};
          }
        }
      }
      // An orchard's trees stand on the lattice itself: rows 6 m apart, each tree a little under 5 m.
      if(b==='orchard'||I.names[cover((i+.5)*6,(j+.5)*6,key((i+.5)*6,(j+.5)*6))]==='orchard'){x=(i+.5)*6;z=(j+.5)*6;b=I.names[cover(x,z,key(x,z))];
        if(b!=='orchard'||mix(i,j,3)>.94||edge(roads,x,z)<2.6||edge(streams,x,z)<1.3)return null;if(homes.get(x,z)?.some(h=>!h.works&&(x-h.x)**2+(z-h.z)**2<18**2))return null;
        const y=land(x,z);if(y<=Math.max(0,g.lake[key(x,z)])+.15)return null;return {i,j,x,z,y,h:4.2+1.2*mix(i,j,5),broad:true,model:1,tone:mix(i,j,6),stand:b};}
      const def=PW.BIOMES[b];
      const stand=offset(x/86,z/86);
      if(!def?.[1]||mix(i,j,3)>def[2]*(1+.42*stand)||edge(roads,x,z)<2.6||edge(streams,x,z)<1.3)return null;
      if(homes.get(x,z)?.some(h=>!h.works&&(x-h.x)**2+(z-h.z)**2<18**2))return null;
      const y=land(x,z);
      if(y<=Math.max(0,g.lake[key(x,z)])+.15||soaked(x,z)||pooled(x,z,.1))return null;
      const broad=b==='hardwood'||b==='birch'||((b==='mixedwood'||b==='floodplain')&&mix(i,j,4)>.48);
      const model=b==='hemlock'?2:b==='birch'?3:+broad;
      const height=b==='krummholz'?3:b==='swamp'?9:b==='birch'?13:b==='pine'||b==='hemlock'?22:17;
      return wildTree({i,j,x,z,y,h:height*(.63+.52*mix(i,j,5)+.25*stand),broad,model,tone:mix(i,j,6),stand:b});
    }
    function trunk(x,z,r){
      for(let i=Math.floor((x-r)/6);i<=Math.floor((x+r)/6);i++)
        for(let j=Math.floor((z-r)/6);j<=Math.floor((z+r)/6);j++){
          const t=tree(i,j);if(t&&t.h>4&&(x-t.x)**2+(z-t.z)**2<r*r)return true;
        }
      return false;
    }
    /** The nearest solid stem a circle touches (a tree over 4 m), or null. */
    function trunkHit(x,z,r){
      let best=null,bd=Infinity;
      for(let i=Math.floor((x-r)/6);i<=Math.floor((x+r)/6);i++)
        for(let j=Math.floor((z-r)/6);j<=Math.floor((z+r)/6);j++){
          const t=tree(i,j);if(!t||t.h<=4)continue;const d=(x-t.x)**2+(z-t.z)**2;if(d<r*r&&d<bd){bd=d;best=t;}
        }
      return best;
    }
    // Whether a place lies in one of a bog's pools, where nothing is rooted; or below its ridges, where no tree or shrub is.
    const pm=[0,0,0],pooled=(x,z,at=-.4)=>!!world.marks&&world.marks(x,z,1,pm)[2]>.4&&pm[1]<at;
    // A half-metre lattice, streamed in 8 m blocks. Keep the road
    // shoulder, open water, bare substrates and building footprints clear.
    function grassBlock(i,j){
      const points=[],a={};
      for(let u=i*16;u<i*16+16;u++)for(let v=j*16;v<j*16+16;v++){
        const x=(u+mix(u,v,11))*.5,z=(v+mix(u,v,12))*.5;
        sample(x,z,a);
        const [woods,heath,rock,sand]=materials[a.biome];
        if(rock||sand||a.depth>-.06||a.river<.4||a.road<(g.city?2.7:.9)*(1-2.2*wild(x,z)**2)||blocked(x,z,.3)||floored(x,z))continue;
        const patch=offset(x/4,z/4);
        if(mix(u,v,13)>.86-.38*woods+.42*patch||pooled(x,z))continue;
        const wet=['marsh','saltmarsh','fen','floodplain'].includes(I.names[a.biome]);
        const h=(.16+.27*mix(u,v,14))*(1-.3*woods+.24*patch)*(wet?1.55:1);
        points.push(x,a.ground-.035,z,h,wet?2:heath,mix(u,v,15));
      }
      return new Float32Array(points);
    }
    // Small colonies on the forest floor. Use the same half-metre sites
    // already cleared of water, buildings and roads by grassBlock.
    function fernSites(points) {
      const groups=[[],[]];
      for(let k=0;k<points.length;k+=6){
        const x=points[k],z=points[k+2],r=points[k+5];
        if(r>.036||offset(x*.15,z*.15)<.06)continue;
        const id=I.names[g.biome[key(x,z)]];
        const wet=id==='swamp'||id==='floodplain';
        if(!wet&&!['mixedwood','hardwood','birch','hemlock','sprucefir'].includes(id))continue;
        groups[+wet].push(x,points[k+1],z,.28+8.6*r+(wet?.14:0),+wet,r/.036);
      }
      return groups;
    }
    function flightFloor(x,z,base){
      let floor=Math.max(base,(rock?rock.boulderTop(x,z,2):-Infinity)+1.5);
      for(const b of homes.get(x,z)||[]){
        if(nearWall(b.rings[0],x,z,2))floor=Math.max(floor,world.height(b.x,b.z)+(b.height||6)+4);
      }
      for(let i=Math.floor((x-4)/6);i<=Math.floor((x+4)/6);i++){
        for(let j=Math.floor((z-4)/6);j<=Math.floor((z+4)/6);j++){
          const t=tree(i,j);
          if(t&&Math.hypot(t.x-x,t.z-z)<Math.max(1.5,.24*t.h))floor=Math.max(floor,t.y+t.h);
        }
      }
      return floor;
    }
    // Small dry-surface patches. The 8 m block spans exactly six cells of
    // the closest terrain tile. Place each patch on its rendered triangle,
    // including the slope, rather than on the underlying continuous DEM.
    function floorBlock(i,j){
      const groups=[[],[],[],[]],a={},heights=new Float64Array(49),step=32/N;
      for(let u=0;u<=6;u++)for(let v=0;v<=6;v++)
        heights[u+7*v]=sample(i*8+u*step,j*8+v*step,a).renderY;
      for(let u=i*20;u<i*20+20;u++)for(let v=j*20;v<j*20+20;v++){
        const x=(u+mix(u,v,31))*.4,z=(v+mix(u,v,32))*.4;
        sample(x,z,a);
        if(a.depth>-.045||a.river<.18||a.deck!==-Infinity||a.kerb>.1||blocked(x,z,.27)||floored(x,z))continue;
        const [woods,heath,rock,sand]=materials[a.biome],r=mix(u,v,33);
        let kind=0,density=0,scale=1;
        if(a.road<.45){
          const w=wild(x,z);
          if(w<.5&&(a.paved||(a.kerbed&&a.road>-.2)))continue;
          density=a.paved?.5*w:.92;scale=a.road>-.45?1.24:.88;if(a.paved)kind=r<.2*w?3:r<.34*w?1:0;
        }else if(a.road<2.45&&a.kerbed&&wild(x,z)<.4)continue;
        else if(rock||sand||a.river<1.35){
          density=rock?.39:sand?.066:.52;scale=rock?1.42:sand?.63:1.2;
        }else if(woods){
          const broad=['hardwood','birch','floodplain'].includes(I.names[a.biome]);
          kind=mix(u,v,34)<.13?3:broad?1:2;density=.3;
        }else if(heath){kind=3;density=.055;}
        if(r>=density)continue;
        const X=(x-i*8)/step,Z=(z-j*8)/step,b=Math.floor(X)+7*Math.floor(Z);
        const f=X%1,gz=Z%1,upper=f+gz>1,k=upper?b+8:b,dir=upper?-1:1;
        const dx=(heights[k+dir]-heights[k])*dir,dz=(heights[k+7*dir]-heights[k])*dir;
        const y=heights[k]+dx*(upper?f-1:f)+dz*(upper?gz-1:gz);
        if(Math.abs(y-a.ground)>.18||Math.hypot(dx,dz)>step*.72)continue;
        groups[kind].push(x,y,z,scale*(.72+.58*mix(u,v,35)),dx/step,dz/step);
      }
      return groups.map(points=>new Float32Array(points));
    }
    // Embed low stones in the same heightfield as trees.
    function rockBlock(i,j){
      const groups=[[],[],[],[],[]],a={};
      const draw=(u,v)=>{let n=40;return ()=>mix(u,v,n++);};
      rock?.reaches(groups,i*16,j*16,16);
      for(let u=i*8;u<i*8+8;u++)for(let v=j*8;v<j*8+8;v++){
        const x=(u+mix(u,v,21))*2,z=(v+mix(u,v,22))*2;
        sample(x,z,a);
        if(a.depth>(rock?1.3:-.08)||a.road<(g.city?2.7:2)||!rock&&a.river<-.15||blocked(x,z,.8)||floored(x,z))continue;
        if(a.depth>-.08){if(rock&&!rock.bank(x,z)&&I.names[a.biome]!=='wavecut')rock.shore(groups,x,z,a,draw(u,v));continue;}
        if(I.names[a.biome]==='wavecut' && a.ground<5){
          // Parallel beds with individually rotated cobbles lodged in the gaps.
          const strike=.22+.16*offset(x/83,z/83),broken=mix(u,v,24);
          const shelf=broken>.48,shape=shelf?(broken>.76?4:3):0;
          const size=shelf?1.15+2.1*mix(u,v,25):.13+.46*mix(u,v,25);
          if(mix(u,v,23)<.68&&!blocked(x,z,size*.6)&&a.road>size*.6)
            groups[shape].push(x,a.ground-.04,z,size,1,shelf?strike+.04*mix(u,v,26):mix(u,v,26));
          continue;
        }
        const [,heath,stony,sand]=materials[a.biome];
        // By the water the stones are the Water Lab's: a stream's laid along it (below), a shore's here (2.5).
        if(rock){if(rock.bank(x,z))continue;if(rock.shore(groups,x,z,a,draw(u,v)))continue;}
        const bank=a.river<1.5,coast=sand&&a.ground<6;
        const density=stony?.46:bank?.30:coast?.18:heath?.09:.018;
        if(mix(u,v,23)>density)continue;
        const size=.13+(stony?.97:.48)*mix(u,v,24)**2;
        const shape=bank||coast?0:stony?1:2;
        groups[shape].push(x,a.ground-.04,z,size,0,mix(u,v,25));
      }
      return groups.map(points=>new Float32Array(points));
    }
    let place=null,kept=null; // (3.5) the place one has gone into (indoors.js), and what of the street it stands in for
    const INDOORS={sample:(x,z,o)=>place.sample(x,z,o),blocked:(x,z,r)=>place.blocked(x,z,r),wallHit:(x,z,r)=>place.wallHit(x,z,r),touch:(x,z,r)=>place.touch(x,z,r),trunk:()=>false,trunkHit:()=>null,solids:()=>null,flightFloor:null,rock:null};
    const S={get freeway(){return place?null:g.freeway||null;},get inside(){return place;},
      /** Into a place under a roof, or under the ground: from here on that is all there is to stand on and to walk into. null: out again. */
      enter(P){if(kept){Object.assign(S,kept);kept=null;}place=P||null;if(place){kept={};for(const k in INDOORS){kept[k]=S[k];S[k]=INDOORS[k];}}return place;},
      relay,marksOn,streetChunk,pitAt,streets:streetRoads.length,sample,blocked,wallHit,touch,ramp,rampHit,blocksNear:(x,z)=>homes.get(x,z)||[],tree,plants,plantOf,look,sapling,standBlock,coverBlock,turf,trunk,trunkHit,breakTree,broken,imprint,drawnY,grassBlock,fernSites,floorBlock,rockBlock,rock,clearTrees,land,flightFloor,bridges,deckHeight,height:(x,z)=>world.height(x,z),marks:world.marks,limit:g.span/2-2,hydro:g.hydro||null};
    return S;
  }
  /* The way by road from where one is to a place (roadnet.js): from the middle of a road, to the middle of one. A village or a district is a
   * node of the network; anything else counts if a road passes within 60 m of it. The streets and trunk roads are used, not driveways. */
  function roadRoute(roads,x,z,destination){
    if(!RN)return null; // a page without roadnet.js has no way to show
    const N=RN.of({roads}),R=N.route([x,z],{p:[destination.x,destination.z],link:null},{use:'tour',max:1e5});
    if(R.status!=='ok'&&R.status!=='here'||R.end.gap>60)return null;
    return {line:R.metres?R.line:[R.line[0]],length:R.metres,gap:R.start.gap};
  }
  // The walker's eye and pace and the flight speeds are the application's (controls.js), the same on a planet.
  const FLIGHT_SPEEDS=Object.freeze([...NAV.FLIGHT_SPEEDS]),EYE=NAV.EYE;
  const FLIGHT_CLEARANCE=3,FLIGHT_CEILING=12000;
  function controller(surface,x,z){
    const s={x,z,y:0,mode:'fly',yaw:0,pitch:-.42,speed:0,message:''};
    /** What is under the wheels or the feet is what lies at their height: on a freeway, or under it. */
    const stands=()=>s.fall?s.fall.h:s.mode==='drive'?s.y-s.vehicle.eye[1]:s.mode==='walk'?s.y-EYE:s.y;
    // Off the ground by a jump, one is not lifted onto a deck above: only what is about at one's feet is under them.
    const look=(x,z,o={})=>{o.from=surface.freeway||surface.inside?stands()-(s.fall?.hop?.55:0):undefined;return surface.sample(x,z,o);};
    const at=()=>look(s.x,s.z);
    s.vehicle={WB:3.57,half:[1.18,2.95],eye:[0,2.1,0],cam:[1.9,8.6],top:1.08};
    s.altitudeMode='asl';s.speedIndex=1;
    let vx=0,vz=0;
    function altitudeDatum(){
      return s.altitudeMode==='agl'?at().y:0;
    }
    function setAltitude(value){
      if(s.mode!=='fly'||!Number.isFinite(value))return;
      s.altitudeTarget=clamp(value,s.altitudeMode==='agl'?FLIGHT_CLEARANCE:0,FLIGHT_CEILING);
    }
    function nudgeAltitude(delta){
      setAltitude(s.altitudeTarget+delta);
    }
    function toggleAltitudeMode(){
      if(s.mode!=='fly')return;
      s.altitudeMode=s.altitudeMode==='agl'?'asl':'agl';
      setAltitude(s.y-altitudeDatum());
    }
    function cycleSpeed(){
      s.speedIndex=(s.speedIndex+1)%FLIGHT_SPEEDS.length;
    }
    function stopFlight(){
      if(s.mode!=='fly')return;
      s.cruise=false;vx=vz=0;s.speed=0;s.verticalSpeed=0;
      setAltitude(s.y-altitudeDatum());
    }
    function fly(input,dt){
      const axis=key=>clamp(input[key]||0,-1,1);
      const turn=axis('turn'),lift=axis('lift');
      const direct=axis('forward'),side=axis('side');
      if(direct<0||input.brake)s.cruise=false;
      s.yaw+=turn*1.65*dt;
      s.pitch=clamp(s.pitch+axis('pitch')*dt,-1.53,1.42);
      const forward=s.cruise?1:direct;
      const scale=Math.max(1,Math.hypot(forward,side));
      const max=input.fast?NAV.FLIGHT_BOOST:FLIGHT_SPEEDS[s.speedIndex];
      const east=Math.sin(s.yaw),north=Math.cos(s.yaw);
      const targetX=input.brake?0:(forward*east+side*north)*max/scale;
      const targetZ=input.brake?0:(side*east-forward*north)*max/scale;
      const response=1-Math.exp(-(input.brake?15:5)*dt);
      vx+=(targetX-vx)*response;vz+=(targetZ-vz)*response;
      if(!forward&&!side&&Math.hypot(vx,vz)<.04)vx=vz=0;
      const startX=s.x,startZ=s.z;
      const x=clamp(s.x+vx*dt,-surface.limit,surface.limit),z=clamp(s.z+vz*dt,-surface.limit,surface.limit);
      const boundary=x!==s.x+vx*dt||z!==s.z+vz*dt;
      if(x!==s.x+vx*dt)vx=0;
      if(z!==s.z+vz*dt)vz=0;
      s.x=x;s.z=z;s.speed=Math.hypot(vx,vz);
      const floor=at().y;
      const limit=input.fast?55:s.speedIndex===0?9:24;
      if(lift){
        if(!s.lifting)setAltitude(s.y-altitudeDatum());
        nudgeAltitude(lift*limit*dt);
      }else if(s.lifting){
        setAltitude(s.y-altitudeDatum());
      }
      s.lifting=!!lift;
      const planned=clamp(altitudeDatum()+s.altitudeTarget,floor+FLIGHT_CLEARANCE,FLIGHT_CEILING);
      let safe=floor+FLIGHT_CLEARANCE;
      const obstacle=surface.flightFloor?.(x,z,floor)??floor;
      safe=Math.max(safe,obstacle+FLIGHT_CLEARANCE);
      const segments=Math.ceil(Math.hypot(x-startX,z-startZ)/4);
      for(let i=1;i<segments;i++){
        const px=startX+(x-startX)*i/segments,pz=startZ+(z-startZ)*i/segments;
        const ground=look(px,pz).y;
        safe=Math.max(safe,(surface.flightFloor?.(px,pz,ground)??ground)+FLIGHT_CLEARANCE);
      }
      let anticipate=safe;
      // Look beneath the flight path so the floor can raise the camera
      // before a ridge. Leave the selected altitude intact for open terrain.
      for(const time of [.18,.42,.8]){
        const px=clamp(x+vx*time,-surface.limit,surface.limit),pz=clamp(z+vz*time,-surface.limit,surface.limit);
        const ground=look(px,pz).y;
        const top=surface.flightFloor?.(px,pz,ground)??ground;
        anticipate=Math.max(anticipate,top+FLIGHT_CLEARANCE);
      }
      const target=clamp(Math.max(planned,anticipate),safe,FLIGHT_CEILING);
      const rate=clamp((target-s.y)*2.8,-limit,anticipate>planned?Math.max(60,limit):limit);
      const smooth=1-Math.exp(-7*dt);
      const vertical=s.verticalSpeed+(rate-s.verticalSpeed)*smooth;
      const y=clamp(s.y+vertical*dt,safe,FLIGHT_CEILING);
      s.verticalSpeed=dt?(y-s.y)/dt:0;
      s.y=y;
      s.message=boundary?'Ocean boundary':anticipate>altitudeDatum()+s.altitudeTarget+.5?'Clearance assist':'';
    }
    // Optional guided drive along the generated network. Keep arc length
    // in metres. Manual input takes over at the current speed and position.
    let route=null;
    function stopTour(){route=null;s.touring=false;}
    function tour(roads,stops){
      if(s.touring){stopTour();s.speed=0;return;}
      if(stops?.length){
        const trip=[];
        let x=s.x,z=s.z;
        for(const stop of stops){
          const leg=roadRoute(roads,x,z,stop);
          if(!leg){s.message='No road connection';return;}
          trip.push(...leg.line.slice(trip.length?1:0));
          x=stop.x;z=stop.z;
        }
        return startRoute(trip);
      }
      let best=Infinity,line=null;
      for(const r of roads)if(RN&&RN.ACCESS[RN.kindOf(r)].tour){
        for(const reverse of [false,true]){
          const [x,z]=r.line[reverse?r.line.length-1:0];
          const d=Math.hypot(x-s.x,z-s.z);
          if(d<best){best=d;line=reverse?r.line.slice().reverse():r.line;}
        }
      }
      if(line)startRoute(line);
    }
    function inspectRoute(line){
      let [x,z]=line[0],height=look(x,z).y;
      let reason=groundCheck(x,z,true);
      if(reason)return {x,z,reason};
      for(let i=1;i<line.length;i++){
        const [a,b]=line[i-1],[u,v]=line[i],length=Math.hypot(u-a,v-b);
        if(!length)continue;
        const count=Math.ceil(length/.35),step=length/count;
        for(let k=1;k<=count;k++){
          x=a+(u-a)*k/count;z=b+(v-b)*k/count;
          const next=look(x,z).y;
          reason=groundCheck(x,z,true);
          if(reason||Math.abs(next-height)>.7*step+.0001)return {x,z,reason:reason||'Steep slope'};
          height=next;
        }
      }
      return null;
    }
    function startRoute(line){
      if(line.length<2){s.message='Already at destination';return false;}
      const [x,z]=line[0];
      const reason=groundCheck(x,z,true);
      if(reason){s.message='Route blocked · '+reason;return false;}
      s.x=x;s.z=z;mode('drive');
      const distances=[0];
      for(let j=1;j<line.length;j++){
        const [a,b]=line[j-1],[u,v]=line[j];
        distances.push(distances[j-1]+Math.hypot(u-a,v-b));
      }
      const length=distances[distances.length-1];
      function point(distance){
        let a=0,b=line.length-1;
        while(b-a>1){const m=(a+b)>>1;if(distances[m]<distance)a=m;else b=m;}
        const t=clamp((distance-distances[a])/(distances[b]-distances[a]||1),0,1);
        return [line[a][0]*(1-t)+t*line[b][0],line[a][1]*(1-t)+t*line[b][1]];
      }
      route={point,length,progress:0};s.touring=true;s.remaining=length;
      s.yaw=Math.atan2(line[1][0]-x,z-line[1][1]);
      return true;
    }
    function follow(dt){
      // Check heading changes ahead to brake before tight bends.
      const [a,b]=route.point(route.progress+10),[u2,v2]=route.point(route.progress+28);
      const bend=Math.abs(Math.atan2((a-s.x)*(v2-b)-(b-s.z)*(u2-a),
        (a-s.x)*(u2-a)+(b-s.z)*(v2-b)));
      const target=Math.min(18*s.vehicle.top/1.08,Math.sqrt(60/Math.max(.01,bend)),Math.sqrt(10*(route.length-route.progress)));
      s.speed+=clamp(target-s.speed,-6*dt,4*dt);
      let move=Math.min(route.length-route.progress,s.speed*dt);
      while(move>0){
        const step=Math.min(.35,move),[x,z]=route.point(route.progress+step);
        const reason=groundCheck(x,z,true);
        if(reason||Math.abs(look(x,z).y-at().y)>.7*step+.0001){
          s.message=reason||'Steep slope';s.speed=0;stopTour();return s;
        }
        s.x=x;s.z=z;route.progress+=step;move-=step;
        s.y=at().y+s.vehicle.eye[1];roll(step);
      }
      const [u,v]=route.point(route.progress+Math.max(8,s.speed*.85));
      const delta=Math.atan2(u-s.x,s.z-v)-s.yaw;
      const turn=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*6);
      s.yaw+=turn;
      // The front wheels at the angle that turn takes (the bicycle model run backwards).
      steerTo(dt>0?Math.atan(turn/dt*s.vehicle.WB/Math.max(1,Math.abs(s.speed))):0,dt);
      s.remaining=route.length-route.progress;
      if(s.remaining<.04){s.message='Route complete';s.speed=0;stopTour();}
      return s;
    }
    // The rig's state (drawn by islandflight.js as planetdrive.js's rig): the front wheels' angle (rad, right +) and the
    // wheels' turn (rad, from the ground covered: a walker's gait is paced by it too).
    s.steer=0;s.spin=0;s.bodyRoll=0;
    // DRIVING (2.0): besides the speed along the heading, a sideways slip (m/s, right +) and a turn rate (rad/s) the tyres
    // pull toward what the steering asks, within their grip; knocks (walls, stems, slopes, other bodies) change all three.
    // s.events: what the vehicle hit this frame, for the renderer (islandflight.js): {type:'wall'|'tree'|'slope', ...}.
    // s.wheel: the steering as it is held (−1…1), eased toward what is asked: the front wheels drawn (s.steer) and the turn both come of it.
    // s.tune: how it is set up (controls.js DRIVE: 'city', 'explore', 'race'); s.felt: what the last step made of it all, for a read-out.
    s.slip=0;s.yawRate=0;s.wheel=0;s.tune='explore';s.felt=null;s.shown=null;s.events=[];s.shake=0;s.pitchDyn=0;s.rollDyn=0;s.vPitch=0;s.vRoll=0;
    const SPAN=()=>s.vehicle.half[1]*.62;
    /** A knock: a change of velocity (m/s, world x and z) at a point `along` metres ahead of the middle, and a jolt. */
    function impulse(dvx,dvz,along=0,jolt=0){
      const cs=Math.cos(s.yaw),sn=Math.sin(s.yaw),fx=sn,fz=-cs,rx=cs,rz=sn;
      s.speed+=dvx*fx+dvz*fz;s.slip+=dvx*rx+dvz*rz;
      const L=s.vehicle.half[1]*2,W=s.vehicle.half[0]*2,k=12/(L*L+W*W);
      s.yawRate=clamp(s.yawRate+k*(along*fx*dvz-along*fz*dvx),-4,4);
      const hit=Math.hypot(dvx,dvz);
      s.shake=Math.min(1,s.shake+hit*.06+jolt);
      s.vPitch-=(dvx*fx+dvz*fz)*.05;s.vRoll+=(dvx*rx+dvz*rz)*.07;
    }
    /** One knock against one thing is told once a frame, at its hardest, however many steps of the frame touched it. */
    function struck(e){
      const same=s.events.find(o=>o.type===e.type&&(e.tree?o.tree===e.tree:o.building===e.building&&Math.hypot(o.x-e.x,o.z-e.z)<2.5));
      if(!same)s.events.push(e);else if(e.speed>same.speed)Object.assign(same,e);
    }
    const breakSpeed=t=>t.h<5?3:3+.36*t.h; // the closing speed (m/s) that snaps a stem of this height
    function roll(distance){s.spin+=distance/(s.vehicle?.WR||.5);}
    function steerTo(angle,dt){s.steer+=clamp(clamp(angle,-NAV.MAX_LOCK,NAV.MAX_LOCK)-s.steer,-3*dt,3*dt);}
    function groundCheck(x,z,drive,moving=false){
      const a=look(x,z);
      if(a.free||s.fall&&!(s.fall.hop&&s.fall.h-a.y<3)||s.aloft&&a.y<stands()-.6)return ''; // up on the freeway there is only what stands on it (knock, around)
      if((a.wadeDepth??a.depth)>(drive?(s.vehicle.wade??.35):surface.tide&&!a.lake?1e3:.55))return 'Deep water';
      if(moving&&drive&&surface.wallHit)return ''; // walls and stems are knocks (knock) while driving
      if(surface.blocked(x,z,drive?s.vehicle.half[0]+.17:.42,drive?undefined:s.fall?.hop?stands()-a.y:0))return 'Building';
      if(surface.trunk(x,z,drive?s.vehicle.half[0]+.04:.37))return 'Tree';
      if(!s.fall&&surface.rock?.boulderHit(x,z,drive?s.vehicle.half[0]:.3))return 'Boulder';
      return '';
    }
    function place(x,z,altitude=150){
      stopTour();
      s.x=clamp(x,-surface.limit,surface.limit);s.z=clamp(z,-surface.limit,surface.limit);
      s.bodyPitch=0;s.bodyRoll=0;s.eyeY=null;s.fall=null;s.aloft=false;s.sunk=0;
      s.mode='fly';s.y=clamp(at().y+altitude,at().y+FLIGHT_CLEARANCE,FLIGHT_CEILING);
      stopFlight();s.lifting=false;s.message='';s.pitch=-.42;
    }
    function mode(next){
      stopTour();
      if(next==='fly'&&s.mode==='fly')return true;
      if(next==='fly'){place(s.x,s.z,Math.max(35,s.y-at().y));return true;}
      if(next!=='walk'&&next!=='drive')return false;
      const problem=groundCheck(s.x,s.z,next==='drive');
      if(problem){s.message=problem+' · choose clear ground';return false;}
      s.bodyPitch=0;s.bodyRoll=0;s.steer=0;s.eyeY=null;s.slip=0;s.yawRate=0;s.wheel=0;rest();s.pitchDyn=s.rollDyn=s.vPitch=s.vRoll=0;
      s.mode=next;s.speed=0;s.pitch=-.09;s.message='';s.y=at().y+(next==='drive'?s.vehicle.eye[1]:EYE);
      return true;
    }
    /** KNOCKS (2.0): the vehicle's outline (three circles along it) at nx, nz against walls, stems and ground too steep to
     *  climb. A wall or a slope turns the velocity back off it (a little bounce, the rest scrubbed along it) and swings the
     *  vehicle about the point it hit; a stem the vehicle is going fast enough to snap is broken (surface.breakTree) and
     *  costs some speed, else it is a wall. True if it hit: the move stops there for this frame. */
    function knock(nx,nz,stepLength){
      const cs=Math.cos(s.yaw),sn=Math.sin(s.yaw),fx=sn,fz=-cs,R=s.vehicle.half[0],A=SPAN();
      const vx=s.speed*fx+s.slip*cs,vz=s.speed*fz+s.slip*sn;
      for(const along of [A,0,-A]){
        const px=nx+fx*along,pz=nz+fz*along;
        let n=null,kind='wall',e=.22,t=null,scrub=.18;const up=surface.freeway&&!!look(px,pz).free;
        if(surface.freeway){
          // The freeway's edges. A guardrail gives, and turns one back along it; past what it holds (freeway.js breaks) it is torn from its posts.
          const h=surface.freeway.rail(px,pz,R,stands());
          if(h){
            const vn=vx*h.nx+vz*h.nz,most=surface.freeway.breaks(s.vehicle.kg||s.vehicle.mass||2200);
            if(h.kind==='guardrail'&&-vn>most){
              const left=Math.max(4.5,Math.sqrt(vn*vn-most*most)),go=(vx*h.dx+vz*h.dz)*h.sense;surface.freeway.burst(h,Math.sign(go)*Math.ceil((Math.abs(go)/left*2.4+s.vehicle.half[1])/4));
              impulse((-vn-left)*h.nx,(-vn-left)*h.nz,along*.12,.5);struck({type:'rail',broke:true,speed:-vn,x:px,z:pz,y:stands(),vx,vz});s.message='Through the guardrail';continue;
            }
            n=h;kind=h.kind;if(kind==='guardrail'){e=.12;scrub=.045;}else if(kind==='median'){e=.18;scrub=.08;}
          }
        }
        if(!n&&!up)n=surface.wallHit?.(px,pz,R+.05);
        if(!n&&!up&&surface.rock){n=surface.rock.boulderHit(px,pz,R);if(n)kind='rock';}
        if(!n&&!up&&surface.trunkHit){t=surface.trunkHit(px,pz,R+.1);if(t){const d=Math.hypot(px-t.x,pz-t.z)||1;n={nx:(px-t.x)/d,nz:(pz-t.z)/d,depth:R+.1-d};kind='tree';e=.3;}}
        if(!n&&!up&&!s.fall){ // too steep: the ground ahead climbs more than the vehicle can
          const a=look(px,pz).y,b=look(px+fx*.5*Math.sign(s.speed||1),pz+fz*.5*Math.sign(s.speed||1)).y;
          if(b-a>.38){const gx=look(px+.5,pz).y-look(px-.5,pz).y,gz=look(px,pz+.5).y-look(px,pz-.5).y,gl=Math.hypot(gx,gz)||1;n={nx:-gx/gl,nz:-gz/gl,depth:0};kind='slope';e=.05;}
        }
        if(!n)continue;
        const vn=vx*n.nx+vz*n.nz;if(vn>=0&&(kind==='tree'||kind==='slope'))continue;
        if(kind==='tree'&&-vn>breakSpeed(t)){
          surface.breakTree(t);
          const keep=clamp(.25+.025*t.h,.25,.75); // the share of the closing speed the stem takes
          impulse(-vn*keep*n.nx,-vn*keep*n.nz,along,.25);
          struck({type:'tree',tree:t,vx,vz,speed:-vn});s.message='Snapped a tree';
          continue;
        }
        if(vn<0){
          const tx=vx-vn*n.nx,tz=vz-vn*n.nz;
          impulse(-(1+e)*vn*n.nx-scrub*tx,-(1+e)*vn*n.nz-scrub*tz,along,kind==='slope'?0:kind==='guardrail'?.05:.1);
          struck({type:kind,speed:-vn,x:px,z:pz,building:n.building||null});
        }
        // Out of the wall, and no further this frame.
        if(n.depth>0){s.x+=n.nx*Math.min(n.depth,.5);s.z+=n.nz*Math.min(n.depth,.5);}
        s.message=kind==='guardrail'?'Along the guardrail':kind==='median'?'Hit the barrier':kind==='pier'?'Hit the freeway\'s wall':kind==='wall'?'Hit a building':kind==='rock'?'Hit a boulder':kind==='tree'?'Hit a tree':'Too steep';
        return true;
      }
      return false;
    }
    /** On foot: past what a step would run into, along its side, unless it is met square on (a walker does not stop dead at a
     *  lamp post, nor stay caught in a wall). */
    function around(nx,nz){
      if(!surface.touch)return [nx,nz];
      const F=surface.freeway,g_=look(nx,nz),up=F&&!!g_.free,hop=s.fall?.hop;if(s.fall&&!(hop&&stands()-g_.y<3))return [nx,nz]; // a jump clears a rail if it is high enough, not a wall
      const ax=nx-s.x,az=nz-s.z,l=Math.hypot(ax,az)||1;
      for(let k=0;k<2;k++){
        const c=F&&F.rail(nx,nz,.34,stands(),!!hop)||!up&&surface.touch(nx,nz,.42,hop?stands():undefined,hop?stands()-g_.y:undefined)||surface.solids?.(nx,nz,.42,stands())||surface.rampHit?.(nx,nz,.42,stands(),s.x,s.z);if(!c)break; // solids: what stands in the way and moves (islandflight.js: the traffic)
        nx+=c.nx*Math.min(c.depth+.004,.2);nz+=c.nz*Math.min(c.depth+.004,.2);
        // Met square on, a post is stepped round, to the side it is already the less on.
        if(c.small&&!k&&(ax*c.nx+az*c.nz)/l<-.8){const e=(ax*c.nz-az*c.nx)>=0?1:-1;nx-=e*c.nz*l*-.7;nz-=e*c.nx*l*.7;}
      }
      return [nx,nz];
    }
    /** On foot: is this rise a step (a kerb, the lip of a bridge) and not a slope? The same at every frame rate: reckoned over
     *  the length of a pace, not of a frame, in which a walker covers less the faster the frames come. */
    const PACE=.36;
    function stepUp(dx,dz){
      const l=Math.hypot(dx,dz);if(l<1e-9)return true;
      return Math.abs(look(s.x+dx/l*PACE,s.z+dz/l*PACE).y-at().y)<=1.25*PACE;
    }
    /* DRIVING GOES IN STEPS OF ITS OWN, a sixtieth of a second each, so that a car stops and turns the same however fast the pictures come.
     * What is left of a frame waits for the next (owed; never more than a tenth of a second, so a long gap is no leap), and the picture is of
     * a moment between the last two steps: s.shown, to be drawn in place of s (present). rest(): nothing owed, nothing held. */
    const STEP=1/60,POSE=['x','y','z','yaw','eyeY','bodyPitch','bodyRoll','steer','spin'];
    const latch={held:0};let owed=0,was=null,end=null;
    const pose=()=>{const o={};for(const k of POSE)o[k]=s[k];return o;};
    function rest(){owed=0;was=end=null;latch.held=0;s.shown=null;}
    function present(draw){
      if(s.mode!=='drive'||!s.shown)return draw();
      const real=pose();Object.assign(s,s.shown);
      try{return draw();}finally{Object.assign(s,real);}
    }
    function tick(input,dt){
      dt=clamp(dt,0,.1);
      s.events.length=0;
      if(s.mode!=='drive'){step(input,dt);return s;}
      if(route&&(input.forward||input.side||input.turn||input.brake))stopTour();
      if(end&&(end.x!==s.x||end.z!==s.z||end.yaw!==s.yaw)){if(Math.hypot(end.x-s.x,end.z-s.z)>2)s.wheel=0;owed=0;was=null;} // set down elsewhere
      owed=Math.min(owed+dt,.1);
      while(owed>STEP-1e-9&&s.mode==='drive'){was=pose();step(input,STEP);sway(STEP);owed-=STEP;}
      if(owed<1e-9)owed=0;
      end=pose();was=was||end;
      const u=owed/STEP,o={};
      for(const k of POSE)o[k]=was[k]==null||end[k]==null?end[k]:was[k]+(end[k]-was[k])*u;
      s.shown=dt>0?o:end;
      return s;
    }
    /** Dampen the view independently of the collision surface. */
    function sway(dt){
      const {grade,height,bank}=contacts();
      s.bodyPitch+=(Math.atan(grade)+s.pitchDyn-s.bodyPitch)*(1-Math.exp(-6*dt));
      s.bodyRoll+=(Math.atan(bank)+s.rollDyn-s.bodyRoll)*(1-Math.exp(-6*dt));
      const eye=s.eyeY??s.y;
      s.eyeY=clamp(eye+(height+s.vehicle.eye[1]-eye)*(1-Math.exp(-14*dt)),s.y-.32,s.y+.32);
    }
    /* What is under the four wheels: how the ground lies, how it holds (grip, 1 on dry pavement) and how fast it can be gone over (top, m/s).
     * Each wheel has its own ground, and a road's edge gives way to what is beside it over a verge, so that a car with two wheels in the
     * grass is slowed by half and not stopped in its tracks. A deck is what a wheel on it stands on, whatever lies below; a wheel past its
     * edge is carried by the rest. Looked up once a place: the step and the body's sway share it. */
    const under=[{},{},{},{}],felt={grade:0,bank:0,height:0,grip:1,top:26,x:NaN,z:NaN,yaw:NaN,tune:'',vehicle:null};
    const setUp=()=>NAV.DRIVE[s.tune]||NAV.DRIVE.explore;
    function contacts(){
      const V=s.vehicle,F=felt;
      if(F.x===s.x&&F.z===s.z&&F.yaw===s.yaw&&F.tune===s.tune&&F.vehicle===V)return F;
      const P=setUp(),fx=Math.sin(s.yaw),fz=-Math.cos(s.yaw),L=V.WB/2,TR=V.TR||1.6,rough=V.rough||0,Y=[0,0,0,0];
      let grip=0,top=0,here=null;
      for(let i=0;i<4;i++){
        const a=i<2?L:-L,b=(i&1?TR:-TR)/2,x=s.x+fx*a-fz*b,z=s.z+fz*a+fx*b,q=look(x,z,under[i]);
        const deck=q.deck>-Infinity,hard=deck||q.paved,e=deck?0:q.road;
        let off=clamp((e-.3)/P.verge,0,1);off*=off*(3-2*off);if(q.kerb>0)off*=.2;
        const g=hard?1:.78+.12*rough,t=q.free?34:hard?26:17+3*rough; // a freeway is laid for speed
        grip+=(g+(.57+.33*rough-g)*off)/4;top+=(t+(P.soft+15*rough-t)*off)/4;
        Y[i]=q.y;
      }
      const high=Math.max(...Y);
      if(high-Math.min(...Y)>1.2){here=look(s.x,s.z);if(here.deck>-Infinity)for(let i=0;i<4;i++)if(here.y-Y[i]>1.2)Y[i]=here.y;}
      F.grade=clamp((Y[0]+Y[1]-Y[2]-Y[3])/2/V.WB,-.7,.7);F.bank=clamp((Y[1]+Y[3]-Y[0]-Y[2])/2/TR,-.6,.6);F.height=(Y[0]+Y[1]+Y[2]+Y[3])/4;
      F.grip=grip;F.top=top;F.x=s.x;F.z=s.z;F.yaw=s.yaw;F.tune=s.tune;F.vehicle=V;
      return F;
    }
    /** One step of the car's own: the wheels eased over, the turn they can hold, and the speed. What braking takes of the tyres' hold is
     *  not there for the turn, nor the other way about. */
    function propel(input,dt){
      const P=setUp(),V=s.vehicle,C=contacts(),grade=C.grade,grip=C.grip*(s.gripK??1),v=Math.abs(s.speed); // s.gripK: what the weather leaves of it (4.7, weather.js grip)
      const cmd=input.drive||NAV.driveCommand({steer:clamp((input.side||0)+(input.turn||0),-1,1),push:input.forward,brake:input.brake},latch,s.speed,dt);
      const easing=Math.abs(cmd.steer)<Math.abs(s.wheel)||cmd.steer*s.wheel<0,rate=1/(easing?P.centre:P.turn*(1+P.heavy*v/20));
      s.wheel+=clamp(cmd.steer-s.wheel,-rate*dt,rate*dt);
      const hold=.95*grip*9.81,most=hold*Math.sqrt(1-(.55*cmd.brake)**2)/Math.max(1,v);
      s.steer=s.wheel*NAV.steerLock(s.speed,V.WB,hold,P.ask);
      const want=s.speed/V.WB*Math.tan(s.steer);
      s.yawRate+=(clamp(want,-most,most)-s.yawRate)*(1-Math.exp(-(3+6*grip)*dt));
      s.yaw+=s.yawRate*dt;
      const sideways=s.slip,scrub=grip*9.81*1.4*dt;
      s.slip=Math.abs(s.slip)<=scrub?0:s.slip-Math.sign(s.slip)*scrub;
      if(sideways)s.speed*=Math.exp(-.08*Math.abs(sideways)*dt);
      const slope=9.81*grade*Math.sign(s.speed||(cmd.reverse?-1:1)),used=Math.min(1,v*Math.abs(s.yawRate)/hold),room=Math.sqrt(1-.6*used*used);
      const top=C.top*V.top/1.08*(s.boost||1),bend=NAV.bendSpeed(Math.abs(s.wheel),hold,P);
      let goal=cmd.brake?0:cmd.throttle*(cmd.reverse?-6:top),pull,help=0;
      if(goal>bend){const eased=goal+(bend-goal)*P.help;if(v>eased)help=Math.min(8*grip,1.5+4*(v-eased));goal=eased;} // the car slows for the corner, the more the faster it is past it
      if(cmd.brake)pull=Math.max(1.5,P.brake*grip*room*cmd.brake+.5*slope);
      else if(help)pull=help;
      else if(goal&&Math.abs(goal)>v)pull=Math.max(v<4&&grip<.8?2:.6,6*grip*room-slope); // from soft ground there is always a way off
      else pull=Math.max(.4,1.6+(1-grip)*6+slope);
      const last=s.speed;
      s.speed+=clamp(goal-s.speed,-pull*dt,pull*dt);
      // The body's own sway: it squats and dives with the speed's change and leans out of the turn.
      const ax=(s.speed-last)/dt,ay=s.speed*s.yawRate;
      s.vPitch+=(-s.pitchDyn*90-s.vPitch*11+ax*.9*.06)*dt;s.vRoll+=(-s.rollDyn*90-s.vRoll*11+ay*.9*.05)*dt;
      s.pitchDyn=clamp(s.pitchDyn+s.vPitch*dt,-.2,.2);s.rollDyn=clamp(s.rollDyn+s.vRoll*dt,-.2,.2);
      s.shake*=Math.exp(-5*dt);
      s.felt={cmd,wheel:s.wheel,angle:s.steer,grip,top,help,used,yawRate:s.yawRate,tune:s.tune};
    }
    function step(input,dt){
      if(s.mode==='fly'){fly(input,dt);return s;}
      const drive=s.mode==='drive';
      if(route)return follow(dt);
      const axis=key=>clamp(input[key]||0,-1,1);
      const forward=axis('forward'),side=axis('side'),turn=axis('turn');
      s.pitch=clamp(s.pitch+axis('pitch')*dt,-1.53,1.42);
      let max=drive||s.still?0:s.pace?s.pace(!!input.fast,!!(forward||side),forward):(input.fast?NAV.RUN:NAV.WALK); // s.pace: a game's own word on how fast one goes on foot (m/s)
      if(max&&!s.fall&&surface.hydro){const w=at().wadeDepth||0;if(w>.08)max*=1-.55*Math.min(1,(w-.08)/.38);} // (4.7) wading is slow: to half one's pace where the water is to the knee
      if(max&&surface.tide){const w=at().wadeDepth||0;s.swims=w>1.36&&!s.fall&&!s.afloat;if(w>.15)max=s.swims?Math.min(max,NAV.SWIM*(input.fast?1.5:.8)):max*(1-.62*Math.min(1,(w-.15)/1.1));} // (4.15) and swum
      const rode=!drive&&!!s.ride&&!s.still&&(s.ride(input,dt,look),true); // (4.7) on a board (skate.js): it says how fast one goes and which way, and when one leaves the ground
      if(!drive&&input.jump&&!s.fall&&!s.still&&(at().wadeDepth??at().depth??0)<=.55){const h=s.y-EYE;s.fall={h,v:NAV.JUMP,from:h,hop:true};s.events.push({type:'jump',x:s.x,z:s.z});}
      if(rode){}else
      if(s.fall?.hop){ // one goes on as one was going; and may turn, and lean on it a little
        s.yaw+=dt*turn*1.65;if(forward)s.speed+=clamp(forward*max-s.speed,-max*2*dt,max*2*dt);
      }
      else if(s.fall)s.vPitch-=.9*dt; // in the air there is nothing to steer by
      else if(drive)propel(input,dt);
      else{
        s.yaw+=dt*turn*1.65;
        const goal=input.brake?0:forward*max;
        s.speed+=clamp(goal-s.speed,-max*8*dt,max*8*dt);if(s.still)s.speed=0; // s.still: a game, or a fall, has their feet
      }
      const strafe=drive?s.slip:rode?s.rideSlip||0:side*max,cs=Math.cos(s.yaw),sn=Math.sin(s.yaw);
      const dx=(s.speed*sn+strafe*cs)*dt,dz=(-s.speed*cs+strafe*sn)*dt;
      const distance=Math.hypot(dx,dz),steps=Math.max(1,Math.ceil(distance/.36));
      if(distance>0){
        s.message='';
        for(let i=0;i<steps;i++){
          let nx=s.x+dx/steps,nz=s.z+dz/steps;
          if(!drive)[nx,nz]=around(nx,nz);
          if(drive&&knock(nx,nz,distance/steps))break;
          let reason=Math.max(Math.abs(nx),Math.abs(nz))>surface.limit?'Ocean boundary':'';
          if(!reason){
            reason=groundCheck(nx,nz,drive,true);
            const next=look(nx,nz);
            if(!reason&&s.fall?.hop&&next.y-s.fall.h>.35)reason='Steep slope'; // the ground is higher than the jump
            if(!reason&&!s.fall&&!(s.aloft&&!next.free)&&!(drive&&surface.wallHit)&&Math.abs(next.y-at().y)>(drive?.7:1.25)*distance/steps&&(drive||!stepUp(nx-s.x,nz-s.z)))reason='Steep slope';
          }
          if(reason){s.message=reason;s.speed=0;s.slip=0;break;}
          const was=at().y;
          s.x=nx;s.z=nz;
          if(drive){roll(Math.sign(s.speed)*distance/steps);const up=at().y-was;if(Math.abs(up)>.06){s.vPitch+=up*Math.sign(s.speed)*1.6;s.shake=Math.min(1,s.shake+Math.abs(up)*.8);}}
        }
      }
      const under_=at(),eye_=drive?s.vehicle.eye[1]:EYE;let floor=under_.y;
      // (4.6) On foot a car is somewhere to stand: jumped onto, walked along from bonnet to roof to boot, ridden while it moves, and fallen off at its edge.
      if(!drive&&surface.perch){
        const on=surface.perch(s.x,s.z,s.fall?s.fall.h:s.y-EYE);
        if(on&&on.y>floor){floor=on.y;if(!s.fall){const cx=s.x+on.vx*dt,cz=s.z+on.vz*dt;if(!surface.blocked(cx,cz,.3)){s.x=cx;s.z=cz;}}s.perched=true;}
        else if(s.perched){s.perched=false;if(!s.fall&&s.y-EYE-floor>.4){const h=s.y-EYE;s.fall={h,v:0,from:h,hop:true};}}
      }
      if(!drive&&surface.ramp){ // (4.7) what is ridden is stood on too: up a ramp, along its deck, and down off the back of it
        const r=surface.ramp(s.x,s.z);
        if(r>floor){floor=r;s.ramped=true;}
        else if(s.ramped){s.ramped=false;if(!s.fall&&s.y-EYE-floor>.4){const h=s.y-EYE;s.fall={h,v:0,from:h,hop:true};}}
      }
      if(surface.freeway){ // off the edge of the freeway: down, as anything falls
        if(!s.fall&&s.aloft&&s.y-eye_-floor>.6)s.fall={h:s.y-eye_,v:0,from:s.y-eye_};
        s.aloft=!!under_.free;
        if(s.sunk){s.sunk-=dt;s.speed*=Math.exp(-4*dt);s.slip*=Math.exp(-4*dt);if(s.sunk<=0){ // out of the water, and by the foot of the nearest ramp
          s.sunk=0;let best=null,far=1e9;for(const r of surface.freeway.ramps){const q=surface.freeway.point(r.foot-r.end*1.5,r.side*r.out),d=Math.hypot(q[0]-s.x,q[1]-s.z);if(d<far){far=d;best=q;}}
          if(best){s.x=best[0];s.z=best[1];s.y=surface.sample(s.x,s.z).y+eye_;s.speed=s.slip=0;s.eyeY=null;s.message='Fished out of the water';return s;}}}
      }
      if(s.fall){
          if(s.fall.hop){s.fall.h+=s.fall.v*dt-4.905*dt*dt;s.fall.v-=9.81*dt;if(s.fall.v>0)s.fall.h=Math.max(s.fall.h,floor+1e-4);} // as high at any frame rate
          else{s.fall.v-=9.81*dt;s.fall.h+=s.fall.v*dt;}
          if(s.fall.h>floor){s.y=s.fall.h+eye_;return s;}
          const v=-s.fall.v,hop=!!s.fall.hop;s.events.push({type:'landed',speed:v,drop:s.fall.from-floor,hop,x:s.x,z:s.z});s.fall=null;if(hop&&v<6.5){s.y=floor+eye_;return s;}if(surface.freeway&&(under_.wadeDepth??under_.depth)>.8)s.sunk=1.8;s.shake=Math.min(1,.25+v*.07);if(drive){s.speed*=.62;s.vPitch+=v*.09;s.vRoll+=(Math.random()-.5)*v*.12;s.slip*=.5;s.message='Landed hard';}s.eyeY=null;
      }
      s.y=floor+(drive?s.vehicle.eye[1]:EYE);
      return s;
    }
    place(x,z);
    return {s,place,mode,tick,rest,present,contacts,impulse,tour,startRoute,inspectRoute,setAltitude,nudgeAltitude,toggleAltitudeMode,cycleSpeed,stopFlight};
  }
  // Planar quadtree with shared nodes and skirts. The tile list is bounded
  // by screen distance, independent of the area already travelled.
  function tiles(s,half,previous,split){
    let size=64;
    while(size<2*half)size*=2;
    const out=[],reach=Math.min(half*2,3800+Math.max(0,s.y)*6);
    function visit(x,z,w){
      const dx=Math.max(0,Math.abs(x+w/2-s.x)-w/2),dz=Math.max(0,Math.abs(z+w/2-s.z)-w/2);
      const d=Math.hypot(dx,dz);
      if(d>reach)return;
      const id=x+','+z+','+w,keep=previous?.has(id);
      const agl=Math.max(0,s.agl||0),nearFly=s.mode==='fly'&&agl<120;
      // s.lod: the view's height in pixels over the height the distances were tuned at (islandflight.js, stream.js), so a
      // tile is split where its cells would be the same size on the screen whatever the screen.
      const range=(nearFly?1.18:1.03)*(keep?1.16:1)*(s.lod||1);
      if(w>32&&d<w*range&&w>Math.max(32,agl*(nearFly?.44:.55)/(keep?1.12:1))){
        split?.add(id);
        for(const i of [0,w/2])for(const j of [0,w/2])visit(x+i,z+j,w/2);
      }else out.push({x,z,w,d,id});
    }
    visit(-size/2,-size/2,size);
    return out.sort((a,b)=>a.d-b.d);
  }
  const N=24;
  function topology(){
    const idx=[],edge=[];
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const a=i+j*(N+1);
      idx.push(a,a+N+1,a+1,a+1,a+N+1,a+N+2);
    }
    for(let i=0;i<N;i++)edge.push(i);
    for(let j=0;j<N;j++)edge.push(N+j*(N+1));
    for(let i=N;i>0;i--)edge.push(i+N*(N+1));
    for(let j=N;j>0;j--)edge.push(j*(N+1));
    const start=(N+1)**2;
    for(let i=0;i<edge.length;i++){
      const j=(i+1)%edge.length;
      idx.push(edge[i],edge[j],start+i,start+i,edge[j],start+j);
    }
    return {edge,idx:new Uint16Array(idx)};
  }
  const layout=topology();
  // Four material channels carry forest floor, heath, exposed rock and
  // beach fractions. Grass takes the remaining area. Interpolate across ecotones.
  // Only terrain carries the channels after them: marine exposure, then the ground's normal (x, z), the shade of the
  // crowns by it, and how far the vertex moves to lie on the next coarser tile's surface (it eases there as that tile
  // comes near, so a change of tile is not seen). A shade below 0: a face with an edge (a kerb), lit by its own plane.
  // Last, the maps of the gullies and of the bog's ridges (gullies.js, bogs.js), and how much of the place is open bog.
  const PROP_STRIDE=13,STRIDE=PROP_STRIDE+8;
  function material(name){
    if(!name||name.endsWith('beach')||name==='dune'||name==='mudflat'||name==='erg'||name==='desert'||name==='plowed')return [0,0,0,1];
    if(name==='reg')return [0,0,.6,.4];
    if(name==='desertscrub')return [0,.35,.2,.45];
    if(name==='wavecut'||name==='outcrop'||name==='lichen')return [0,0,1,0];
    if(['barren','bog','blueberry','krummholz','thicket'].includes(name))return [0,1,0,0];
    return PW.BIOMES[name]?.[1]?[1,0,0,0]:[0,0,0,0];
  }
  const materials=I.names.map(material);
  function mesh(t,surface){
    const v=new Float32Array(((N+1)**2+layout.edge.length)*STRIDE),step=t.w/N,a={res:step},mk=[0,0,0];
    for(let j=0,k=0;j<=N;j++)for(let i=0;i<=N;i++){
      const x=t.x+i*step,z=t.z+j*step;
      surface.sample(x,z,a);
      const c=PW.BIOMES[I.names[a.biome]]?.[0]||[169,157,124];
      v[k++]=x;v[k++]=a.renderY;v[k++]=z;
      v[k++]=c[0]/255;v[k++]=c[1]/255;v[k++]=c[2]/255;
      v[k++]=a.depth;v[k++]=a.deck>-Infinity?6:a.road;v[k++]=a.paved?1:0;
      if(!a.cut&&a.river<3&&(a.road>.1||a.deck>-Infinity)&&!surface.hydro)v[k-3]=Math.max(a.depth,-a.river*.2);
      const weights=materials[a.biome];
      for(let c=0;c<4;c++)v[k++]=weights[c];
      v[k++]=a.marine;k+=4;
      if(surface.marks&&a.depth<.05&&a.deck===-Infinity){surface.marks(x,z,step,mk);v[k]=mk[0];v[k+1]=mk[1];v[k+2]=mk[2];}
      if(a.flow){const f=a.flow,t=a.flowT,sp=f.speed[0]+(f.speed[1]-f.speed[0])*t;v[k]=f.ux*sp;v[k+1]=f.uz*sp;v[k+2]=-1-(f.riffle[0]+(f.riffle[1]-f.riffle[0])*t);} // (4.7) running water: which way and how fast (xy), and how broken, as −1…−2
      k+=3;
    }
    // Normals from the heights either side, a cell beyond the tile's edge too, so two tiles agree along it.
    const W=N+3,H=new Float32Array(W*W);
    for(let j=-1;j<=N+1;j++)for(let i=-1;i<=N+1;i++){
      const inside=i>=0&&j>=0&&i<=N&&j<=N;
      H[(j+1)*W+i+1]=inside?v[(j*(N+1)+i)*STRIDE+1]:surface.sample(t.x+i*step,t.z+j*step,a).renderY;
    }
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
      const o=(j*(N+1)+i)*STRIDE+PROP_STRIDE+1,q=(j+1)*W+i+1,dx=(H[q+1]-H[q-1])/(2*step),dz=(H[q+W]-H[q-W])/(2*step),l=Math.hypot(dx,1,dz);
      v[o]=-dx/l;v[o+1]=-dz/l;
      const odd=(i&1)+2*(j&1);
      v[o+3]=odd?(odd===1?H[q-1]+H[q+1]:odd===2?H[q-W]+H[q+W]:H[q+1-W]+H[q-1+W])/2-H[q]:0;
    }
    // Where the gullies are drawn in less detail on the next coarser tile, ease onto ITS heights: at the nodes it has, and between.
    if(surface.marks&&step>2){
      const C=new Float32Array(W*W),b={res:2*step};
      for(let j=0;j<=N;j+=2)for(let i=0;i<=N;i+=2)C[(j+1)*W+i+1]=surface.sample(t.x+i*step,t.z+j*step,b).renderY;
      for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
        const q=(j+1)*W+i+1,odd=(i&1)+2*(j&1),to=!odd?C[q]:odd===1?(C[q-1]+C[q+1])/2:odd===2?(C[q-W]+C[q+W])/2:(C[q+1-W]+C[q-1+W])/2;
        v[(j*(N+1)+i)*STRIDE+PROP_STRIDE+4]=to-H[q];
      }
    }
    // Project the nearby crowns onto the ground along the sun vector.
    // Generate from a halo so shading agrees across visible tile boundaries.
    if(t.w<=256){
      const shade=new Float32Array((N+1)**2);
      for(let i=Math.floor((t.x-26)/6);i<=Math.floor((t.x+t.w+9)/6);i++)
        for(let j=Math.floor((t.z-9)/6);j<=Math.floor((t.z+t.w+22)/6);j++){
          const tree=surface.tree(i,j);
          if(!tree)continue;
          const r=(tree.broad?.28:.21)*tree.h+step*.45;
          const cx=tree.x+.4*tree.h-t.x,cz=tree.z-.29*tree.h-t.z;
          for(let iz=Math.max(0,Math.floor((cz-r)/step));iz<=Math.min(N,(cz+r)/step);iz++)
            for(let ix=Math.max(0,Math.floor((cx-r)/step));ix<=Math.min(N,(cx+r)/step);ix++){
              const k=iz*(N+1)+ix;
              const q=((ix*step-cx)**2+(iz*step-cz)**2)/(r*r);
              shade[k]=Math.max(shade[k],.55*clamp(1.6*(1-q),0,1)*Math.min(1,3/step));
            }
        }
      for(let k=0;k<shade.length;k++)v[k*STRIDE+PROP_STRIDE+3]=shade[k];
    }
    let offset=(N+1)**2*STRIDE;
    for(const i of layout.edge){
      v.copyWithin(offset,i*STRIDE,(i+1)*STRIDE);v[offset+1]-=step*2.5;offset+=STRIDE;
    }
    return v;
  }
  return {CITY_TREES,climateOf,surface,controller,roadRoute,FLIGHT_SPEEDS,tiles,mesh,material,STRIDE,PROP_STRIDE,PLANTS,COVER_KINDS,indices:layout.idx};
});
