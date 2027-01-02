/* Island v1. All plan coordinates in metres, +z south. Regional arrays have
 * nodes on the edges. A Studio square only translates this coordinate system. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./procworld'), require('./hydrology'),require('./city'),require('./erosion'),require('./gullies'),require('./bogs'),require('./ruralgen'));
  else root.OzoneIsland = factory(root.OzoneProcWorld, root.HRDEMHydro,root.OzoneCity,root.OzoneErosion,root.OzoneGullies,root.OzoneBogs,root.OzoneRuralGen);
})(typeof self === 'object' ? self : this, function (PW, Hydro, City, Ero, Gul, Bog, Rural) {
  'use strict';
  const types = { maritime: 'Glaciated Maritime', granite: 'Granitic coast', highlands: 'Highland plateau', lowlands: 'Sedimentary lowland' };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const names = ['', ...Object.keys(PW.BIOMES)];
  const code = b => names.indexOf(b);
  // EROSION (1.93; erosion.js): 0 to 100. An island saved without it has none, so it keeps the ground it always had; a new
  // island is given EROSION_DEFAULT where it is made (the picker, Home's New Island, the start screen's examples).
  const EROSION_DEFAULT = 60;
  // GULLIES AND BOG RIDGES (2.15; gullies.js, bogs.js): 0 to 100 each, as a planet has them, on islands and cities alike. They are
  // put into the ground where it is asked for (windowFor), finer than the region's own grid. Absent, an island is as it was.
  const GULLY_DEFAULT = 60, PEAT_DEFAULT = Bog ? Bog.DEFAULT : 60;
  // TERRAIN LAB GROUND (1.98): `lab` is a Terrain Lab landscape's code (terraingen.js encode). An island takes the whole
  // landscape as its ground, the island as wide as the landscape; a city builds on its relief and keeps its own water.
  const LAB = /^sd\d+(-[a-z]{2}\d+)+$/;
  const Grade = () => (typeof self === 'object' && self.OzoneRoadGrade) || (typeof require === 'function' ? require('./roadgrade') : null); // (3.1) asked for when first wanted: it reads the roads, which are there by then
  const TGen = () => (typeof self === 'object' && self.OzoneTerrainGen) || (typeof require === 'function' ? require('./terraingen') : null);
  let labMemo = { code: null, r: null };
  function labLand(code) { // the landscape, made once and kept for the next call with the same code
    if (labMemo.code === code) return labMemo.r;
    const G = TGen(); if (!G) throw new Error('The Terrain Lab is not loaded');
    const r = G.generate(G.decode(code)); let level = r.level;
    // No sea of its own: the level that drowns the lower 60 % of its edge, so it is an island with a coast.
    if (level == null) { const e = []; for (let i = 0; i < r.n; i++) e.push(r.H[i], r.H[(r.n - 1) * r.n + i], r.H[i * r.n], r.H[i * r.n + r.n - 1]); e.sort((a, b) => a - b); level = e[Math.floor(e.length * .6)]; }
    labMemo = { code, r: { n: r.n, size: r.size, H: r.H, level, G } }; return labMemo.r;
  }
  /** The lab landscape on an n × n grid `span` m across (row 0 north): heights in metres above its sea, and the sea. */
  function labGround(code, n, span) {
    const L = labLand(code), m = L.n, H = new Float32Array(n * n), k0 = (m - 1) / (n - 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const fx = Math.min(m - 1.0001, i * k0), fy = Math.min(m - 1.0001, j * k0), a = Math.floor(fx), b = Math.floor(fy), u = fx - a, v = fy - b, q = b * m + a;
      H[j * n + i] = (L.H[q] * (1 - u) + L.H[q + 1] * u) * (1 - v) + (L.H[q + m] * (1 - u) + L.H[q + m + 1] * u) * v - L.level;
    }
    // The outer tenth goes down under the sea, so the island has a coast all round and nothing runs off the map.
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.max(Math.abs(2 * i / (n - 1) - 1), Math.abs(2 * j / (n - 1) - 1)), t = clamp((r - .82) / .15, 0, 1), w = t * t * (3 - 2 * t), k = j * n + i; if (w > 0) H[k] -= (Math.max(0, H[k]) + 12) * w; }
    const sea = L.G.seaMask(H, n, 0); for (let k = 0; k < n * n; k++) if (sea[k]) H[k] = Math.max(-95, H[k]);
    return { H, sea };
  }
  /** For a city: the lab landscape's relief as a field over (−½…½)², −1 to 1 about its middle height. */
  function labField(code) {
    const L = labLand(code), m = L.n, V = L.H; let lo = Infinity, hi = -Infinity; for (const v of V) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const mid = (lo + hi) / 2, half = Math.max(1, (hi - lo) / 2);
    return (u, v) => { const fx = clamp((u + .5) * (m - 1), 0, m - 1.0001), fy = clamp((v + .5) * (m - 1), 0, m - 1.0001), a = Math.floor(fx), b = Math.floor(fy), du = fx - a, dv = fy - b, q = b * m + a;
      return ((V[q] * (1 - du) + V[q + 1] * du) * (1 - dv) + (V[q + m] * (1 - du) + V[q + m + 1] * du) * dv - mid) / half; };
  }
  // ISLAND v2 (1.99): a new island (`g: 2`) is a Terrain Lab landscape made from its own settings: the type picks the
  // lab's character, the coast its detail, the erosion its wear, the diameter its size, and the sea is set so the main
  // island is about the diameter across. `tune` holds the Terrain section's changes to the type's settings. An island
  // without `g` (made before 1.99) keeps the ground it always had.
  const TUNE = ['ridge', 'warp', 'valley', 'scale', 'till', 'cover'];
  const PRESETS = {
    maritime: { ridge: .45, warp: .5, valley: 1.6, scale: 2.6, till: 6, cover: 'patchy', patch: .55, psize: 600, talus: 34 },
    granite: { ridge: .8, warp: .35, valley: 1.3, scale: 3.4, till: 2, cover: 'valleys', talus: 40 },
    highlands: { ridge: .55, warp: .45, valley: 2.2, scale: 2.2, till: 5, cover: 'valleys', talus: 36 },
    lowlands: { ridge: .2, warp: .55, valley: 1.1, scale: 2, till: 12, cover: 'lowland', talus: 30 },
  };
  const PEAK = { maritime: 265, granite: 210, highlands: 490, lowlands: 100 }; // m, for a 12 km island at relief 1
  let presetMemo = { key: null, s: null };
  /** The Terrain Lab settings of a v2 island (island settings o, the world's seed and relief). */
  function labPreset(o, seed, relief) {
    const G = TGen(); if (!G) throw new Error('The Terrain Lab is not loaded');
    const D = o.diameter, t = o.type, er = o.erosion, key = [D, t, o.coast, er, seed, relief, JSON.stringify(o.tune || {})].join('|');
    if (presetMemo.key === key) return presetMemo.s;
    const P = { ...PRESETS[t], ...(o.tune || {}) };
    const s = G.settings({ ...P, seed: (Math.abs(Math.round(+seed || 0)) % 999999) + 1, shape: 'island', extent: D * 1.8 / 1000,
      grid: D <= 5000 ? 512 : D <= 14000 ? 768 : 1024, relief: 1000, warp: P.warp + (o.coast - 65) * 0.004, octaves: 6 + Math.round(o.coast / 33),
      stream: er * 0.85, drops: er / 100 * 2.3, steps: er ? 30 : 0, thermal: er ? 10 : 0 });
    // The sea: the lowest level (1–60 % of the relief) that leaves land on about a quarter of the map, a disc the diameter across.
    const m = 192, H = G.base({ ...s, grid: m }), want = Math.PI / 4 / 1.8 / 1.8; let sea = 60;
    for (let lo = 1, hi = 60; lo <= hi;) { const mid = (lo + hi) >> 1, w = G.seaMask(H, m, 1000 * mid / 100); let land = 0; for (const v of w) if (!v) land++;
      if (land / (m * m) <= want) { sea = mid; hi = mid - 1; } else lo = mid + 1; }
    s.sea = sea;
    s.relief = clamp(Math.round(PEAK[t] * Math.sqrt(D / 12000) * (+relief || 1) / (1 - sea / 100) * 1.1 / 10) * 10, 50, 2500);
    presetMemo = { key, s }; return s;
  }
  /** The Terrain Lab code an island's ground comes from: its own `lab`, a v2 island's preset, or none (the old ground). */
  const labCode = (o, seed, relief) => o.lab || (o.g === 2 && TGen() ? TGen().encode(labPreset(o, seed, relief)) : null);
  function cleanTune(t) {
    if (!t || typeof t !== 'object') return null; const G = TGen(); if (!G) return null; const out = {};
    for (const k of TUNE) if (t[k] != null && t[k] !== '') out[k] = G.settings({ [k]: t[k] })[k];
    return Object.keys(out).length ? out : null;
  }
  /** A v2 city's relief: an open lab landscape some 12 km across (256 nodes: only its broad relief is used), drawn from the city's seed. */
  function cityLab(o, seed) {
    const G = TGen(), r = Math.abs(((+seed | 0) * 1009 + o.townSeed) % 999999) + 1;
    return G.encode({ seed: r, grid: 256, extent: 12, relief: 600, shape: 'open', ridge: .4, warp: .5, valley: 1.5, scale: 2.4, stream: 45, drops: 1.2, till: 0 });
  }
  // What the villages are built of (4.15): a style of ruralgen.js's, 'plain' (bare houses, as before 4.15), or, unsaid, what suits the site.
  const HOUSES = [...(Rural?Rural.STYLE_IDS:[]),'plain'];
  function settings(o = {}) {
    const num = (v, a, b, d) => Number.isFinite(+v) ? clamp(Math.round(+v), a, b) : d;
    // A city: City Creator 2.0 (`v: 2` or a preset) or Atlantic Harbour 1.0 ({arch, density}).
    const city=!o.city?null:o.city.v===2||o.city.preset?City.normalize2(o.city):{arch:num(o.city.arch,1,999999,314),density:num(o.city.density,65,125,100)};
    return { ...(city?{city}:{}), diameter: num(o.diameter, 3000, 40000, 12000), type: Object.hasOwn(types, o.type) ? o.type : 'maritime',
      coast: num(o.coast, 0, 100, 65), forestCover: num(o.forestCover, 0, 100, 75),
      settlement: num(o.settlement, 0, 3, 2), townSeed: num(o.townSeed, 1, 999999, 42),
      x: num(o.x, -40000, 40000, 0), z: num(o.z, -40000, 40000, 0), auto: o.auto === false ? false : true,
      erosion: LAB.test(o.lab||'')&&!city ? 0 : num(o.erosion, 0, 100, 0), // a Terrain Lab landscape is worn already
      ...(num(o.gully,0,100,0)?{gully:num(o.gully,0,100,0)}:{}), ...(num(o.peat,0,100,0)?{peat:num(o.peat,0,100,0)}:{}),
      ...(HOUSES.includes(o.houses)&&!city?{houses:o.houses}:{}),
      ...(LAB.test(o.lab||'')?{lab:o.lab}:{}),
      ...(+o.g===2?{g:2}:{}), ...(+o.g===2&&!city&&cleanTune(o.tune)?{tune:cleanTune(o.tune)}:{}),
      // The biome mix (procworld.js MIX): [[biome, percent of the land]], or null for the biomes as the site makes them.
      mix: city?null:PW.MIX.normalizeMix(o.mix, PW.BIOMES) };
  }
  // The mix and the erosion, when there are any, are written after the rest, so an island without them keeps the id it
  // always had. Erosion is left out of a city's id: a city's ground is not eroded.
  function encode(p) {
    const o = settings(p);
    return [o.diameter,o.type,o.coast,o.forestCover,o.settlement,o.townSeed,o.x,o.z,+o.auto].join(':')+(o.city?':'+(o.city.v===2?City.encode2(o.city):'c1-'+o.city.arch+'-'+o.city.density):'')+(o.mix?':'+PW.MIX.encodeMix(o.mix):'')+(o.erosion&&!o.city?':e'+o.erosion:'')+(o.gully?':u'+o.gully:'')+(o.peat?':w'+o.peat:'')+(o.houses?':h-'+o.houses:'')+(o.lab?':tl'+o.lab:'')+(o.g===2?':g2':'')+(o.tune?':to'+tuneCode(o.tune):'');
  }
  // The Terrain section's changes, in the lab's own field codes ("rg80-tl12").
  const tuneCode = (t) => { const G = TGen(); return G.FIELDS.filter(f => t[f[0]] != null).map(([k, c, a, , , step]) => c + (Array.isArray(a) ? a.indexOf(t[k]) : Math.round(t[k] / step))).join('-'); };
  function decode(s) {
    const [diameter,type,coast,forestCover,settlement,townSeed,x,z,auto,...rest] = s.split(':');
    let c=null,c2=null,mix=null,erosion=0,lab=null,g=0,tune=null,gully=0,peat=0,houses;
    for(const t of rest){const e=/^e(\d+)$/.exec(t),gu=/^u(\d+)$/.exec(t),pe=/^w(\d+)$/.exec(t),m=/^c1-(\d+)-(\d+)$/.exec(t),l=/^tl(sd.+)$/.exec(t),tu=/^to([a-z]{2}\d.*)$/.exec(t);
      if(l)lab=l[1];else if(/^h-[a-z]+$/.test(t))houses=t.slice(2);else if(gu)gully=+gu[1];else if(pe)peat=+pe[1];else if(t==='g2')g=2;else if(tu){const G=TGen(),d=G?G.decode(tu[1]):null;tune={};if(d)for(const q of tu[1].split('-')){const f=G.FIELDS.find(f=>f[1]===q.slice(0,2));if(f)tune[f[0]]=d[f[0]];}}else if(e)erosion=+e[1];else if(m)c=m;else if(/^c2-/.test(t))c2=City.decode2(t);else if(t)mix=t;}
    return settings({city:c2||c&&{arch:c[1],density:c[2]},diameter,type,coast,forestCover,settlement,townSeed,x,z,auto:auto==='1',mix:c||c2?null:mix,erosion,lab,g,tune,gully,peat,houses});
  }
  // Direction-independent exposure to swell: trace eight rays through
  // ocean-connected cells only. A single opening into a cove counts less
  // than the open half-plane facing a headland. A lake never counts.
  function fetchAt(sea,n,cell,k) {
    const x=k%n,z=Math.floor(k/n),reach=Math.max(3,Math.ceil(760/cell));
    let sum=0;
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      if(!dx&&!dz)continue;
      const steps=dx&&dz?Math.ceil(reach*.707):reach;
      let j=1;
      for(;j<=steps;j++){
        const u=x+j*dx,v=z+j*dz;
        if(u<0||u>=n||v<0||v>=n){j=steps+1;break;}
        if(!sea[v*n+u])break;
      }
      sum+=(j-1)/steps;
    }
    return Math.min(1,sum/4);
  }
  function generate(p) {
    const o = settings(p.island || p);
    // A city on a lab hand-off takes its hills whole; a v2 city's lab relief stands in for the noise, at the noise's height.
    if(o.city){const c=o.lab||(o.g===2&&TGen()?cityLab(o,p.seed):null);return City.generate(p,c?{...o,labField:labField(c),labSoft:!o.lab}:o,names);}
    const lab = labCode(o, p.seed, p.relief), D = lab ? labLand(lab).size/1.8 : o.diameter, span = D * 1.8;
    const n = lab ? Math.min(1025, Math.max(513, labLand(lab).n)) : D <= 5000 ? 513 : D <= 14000 ? 769 : 1025, cell = span/(n-1), count = n*n;
    const H = new Float32Array(count), sea = new Uint8Array(count), biome = new Uint8Array(count);
    const noise = PW.makeNoise(p.seed), ice = PW.makeNoise(p.seed+2741), soil = PW.makeNoise(p.seed+478);
    const angle = 3.14 * noise(.47,.28), ca = Math.cos(angle), sa = Math.sin(angle);
    const high = o.type==='highlands', low = o.type==='lowlands', granite = o.type==='granite';
    let peak = (high?490:low?100:granite?210:265)*Math.sqrt(D/12000)*p.relief;
    const target = Math.PI*(D/2/cell)**2;
    const X = i => i*cell-span/2;
    // Warped structural spine, drowned side valleys and elongated glacial relief.
    for(let j=0,k=0;j<n;j++) for(let i=0;i<n;i++,k++) {
      const x=X(i), z=X(j), u=(x*ca+z*sa)/D, v=(z*ca-x*sa)/D;
      const a=u+.075*noise(4*u,4*v), b=v+.095*Math.sin(8*u+angle);
      const coast=PW.fbm(noise,4*u+18,4*v,5)*(.16+.006*o.coast);
      const spine=1-Math.hypot(a*1.72,b*2.34)+coast;
      const till=ice((x+z)/300,(x-z)/940)*.055+ice(x/140,z/140)*.012;
      const ridge=1-Math.abs(soil(u*6,v*11));
      const land=spine*(.86+.46*noise(u*3,v*4))+till*(low?.5:1)+(ridge-.72)*(granite?.26:.085);
      H[k]=Math.min(land, 1.18-1.5*Math.hypot(x,z)/D);
    }
    // Measure the connected mainland, excluding satellite islands. A continuous
    // central core makes the area search monotone even for rugged coastlines.
    const q=new Int32Array(count), seen=new Uint8Array(count), mid=(count-1)/2;
    const nb=[-1,1,-n,n,-n-1,-n+1,n-1,n+1];
    function flood(start, above, level, mask) {
      mask.fill(0); let end=1; q[0]=start; mask[start]=1;
      for(let t=0;t<end;t++) {
        const k=q[t];
        for(let l=0;l<4;l++) {
          const r=k+nb[l];
          if(r<0||r>=count||mask[r]||(H[r]>level)!==above) continue;
          mask[r]=1; q[end++]=r;
        }
      }
      return end;
    }
    let lo=-.17,hi=.34,cut=0,best=Infinity;
    for(let pass=0;pass<16;pass++){
      const t=(lo+hi)/2, size=flood(mid,true,t,seen);
      if(Math.abs(size-target)<best){best=Math.abs(size-target);cut=t;}
      if(size>target) lo=t; else hi=t;
    }
    let area=flood(mid,true,cut,seen)*cell*cell/1e6;
    flood(0,false,cut,sea);
    for(let k=0;k<count;k++) {
      const h=H[k]-cut;
      H[k]=h<0 ? Math.max(-95,h*peak*.65) : peak*(high?Math.tanh(h*1.9):h)*(.64+.36*Math.min(1,h*5));
    }
    // A Terrain Lab landscape in place of the generated ground: its heights and sea; the mainland is all of its land.
    if(lab){const g=labGround(lab,n,span);H.set(g.H);sea.set(g.sea);let land=0,hi=0;
      for(let k=0;k<count;k++){seen[k]=sea[k]?0:1;if(!sea[k]){land++;hi=Math.max(hi,H[k]);}}
      area=land*cell*cell/1e6;peak=Math.max(20,hi*.9);}
    // EROSION (erosion.js): rivers cut their valleys, rain carves gullies and fills the valley floors, steep ground slumps.
    // The sea is the base level and the coast stays where it is; the lakes, streams and biomes below follow the worn land.
    const eroded=o.erosion&&Ero&&!lab?Ero.erode(H,n,cell,{strength:o.erosion/100,fixed:sea,seed:p.seed+911}):null;
    const {filled,order}=Hydro.priorityFlood(H,n);
    const lake=new Float32Array(count), flow=new Float32Array(count), next=new Int32Array(count).fill(-1);
    const coastDist=new Float32Array(count).fill(1e6);
    let top=0;
    for(let k=0;k<count;k++){
      if(sea[k]) {coastDist[k]=0;continue;}
      top=Math.max(top,H[k]);
      if(filled[k]-H[k]>.15 && filled[k]>0) lake[k]=Math.round(filled[k]*100)/100;
      else if(H[k]<0) H[k]=.01;
    }
    for(let t=count-1;t>=0;t--){
      const k=order[t]; if(sea[k])continue;
      flow[k]+=cell*cell;
      let slope=0;
      for(let l=0;l<8;l++){
        const r=k+nb[l], s=(filled[k]-filled[r])*(l<4?1:.7071);
        if(s>slope){slope=s;next[k]=r;}
      }
      if(next[k]>=0)flow[next[k]]+=flow[k];
    }
    for(const step of [1,-1])for(let i=0;i<count;i++){
      const k=step===1?i:count-1-i;
      if(!sea[k])coastDist[k]=Math.min(coastDist[k],cell+Math.min(coastDist[k-step],coastDist[k-step*n]),
        1.414*cell+Math.min(coastDist[k-step*n-1],coastDist[k-step*n+1]));
    }
    const exposure=new Uint8Array(count);
    for(let k=0;k<count;k++){
      if(lake[k]||coastDist[k]>Math.max(80,cell*1.5))continue;
      exposure[k]=Math.round(255*(H[k]<-20?1:fetchAt(sea,n,cell,k)));
    }
    const slope=new Float32Array(count), candidates=[], share={};
    const threshold=Math.max(65000,Math.min(300000,D*17));
    const streams=[];
    for(let k=0;k<count;k++){
      if(sea[k]||lake[k])continue;
      const x=X(k%n),z=X(Math.floor(k/n)),h=H[k],d=coastDist[k];
      const s=slope[k]=Math.hypot(H[k+1]-H[k-1],H[k+n]-H[k-n])/(2*cell);
      const dry=soil(x/510,z/510),stand=ice(x/270,z/270),wind=sea[k-Math.min(k%n,Math.ceil(350/cell))];
      const wet=flow[k]/(cell*cell),cold=h/peak+.25*(H[k+n]-H[k-n])/cell;
      const edge=nb.some(r=>lake[k+r]>0);
      let b;
      if(d<=cell*1.5 && h<Math.max(5,cell*.24) && exposure[k]>=130 &&
         s>(granite?.07:low?.21:.115) && !edge && flow[k]<threshold)b='wavecut';
      else if(s>.64)b='outcrop';
      else if(d<80&&h<3)b=s>.21?'cobblebeach':!wind&&s<.06?'saltmarsh':dry>0||low?'sandbeach':'gravelbeach';
      else if(d<150&&h<7&&low)b='dune';
      else if(edge&&s<.12)b='marsh';
      else if(flow[k]>threshold*.45)b=s<.07?'floodplain':'thicket';
      else if(s<.07&&(wet>5||dry<-.35))b=wet>16?'fen':dry<-.32?'bog':'swamp';
      else if(wind&&d<260)b=d<95?'barren':'krummholz';
      else if(cold>(high?.64:.89)||granite&&dry>.24)b=stand>.14?'lichen':'barren';
      else if(stand>o.forestCover/100*1.55-.62)b=low?'pasture':'meadow';
      else if(dry>.4)b=granite?'jackpine':'pine';
      else if(wet>6&&s>.13)b='hemlock';
      else if(stand<-.48)b='birch';
      else b=cold+.35*stand+(p.forest==='conifer'?.38:p.forest==='hardwood'?-.38:0)>.48?'sprucefir':cold<.23?'hardwood':'mixedwood';
      if(!o.forestCover&&PW.BIOMES[b][1])b='meadow';
      biome[k]=code(b);share[b]=(share[b]||0)+1;
      if(flow[k]>=threshold&&next[k]>=0)streams.push(k);
      if(seen[k]&&s<.105&&d>65&&h>4&&wet<5&&!edge&&!['bog','marsh','saltmarsh','swamp','fen'].includes(b))
        candidates.push({k,x,z,score:s*100+Math.abs(d-145)/42+wind*6+4*soil(x/600+o.townSeed,z/600)});
    }
    // THE BIOME MIX: each biome's share of the land as asked, the site's own biome kept wherever it can be.
    let natural=null;
    if(o.mix){
      natural={...share};
      const M=PW.MIX,ids=o.mix.map(e=>e[0]),K=ids.length,tot=o.mix.reduce((t,e)=>t+e[1],0),target=o.mix.map(e=>e[1]/tot);
      const codes=ids.map(code),farm=ids.map(b=>M.FARM.has(b)),hs=ids.map(M.hashId),th=hs.map(h=>(h%6283)/1000);
      const pA=PW.makeNoise(p.seed+9311),pB=PW.makeNoise(p.seed+5527),f=[0,0,0,0,0,0];
      const land=[];for(let k=0;k<count;k++)if(biome[k])land.push(k);
      const scores=(k,out,o0)=>{
        const x=X(k%n),z=X(Math.floor(k/n)),wet=flow[k]/(cell*cell);
        f[0]=Math.min(1,Math.log2(1+wet)/5+(nb.some(r=>lake[k+r]>0)?.4:0));f[1]=clamp(.5+.9*soil(x/510,z/510),0,1);f[2]=clamp(H[k]/peak,0,1);
        f[3]=clamp(slope[k]/.6,0,1);f[4]=clamp(1-coastDist[k]/600,0,1);f[5]=.5;
        const a=pA(x/430,z/430),c=pB(x/430,z/430),u=(x*ca+z*sa),v=(z*ca-x*sa),fi=Math.floor(u/185),fj=Math.floor(v/115);
        for(let b=0;b<K;b++)out[o0+b]=M.affinity(M.NICHE,ids[b],f)+(Math.cos(th[b])*a+Math.sin(th[b])*c)*(farm[b]?.7:1.1)+(farm[b]?1.1*(M.fieldRand(hs[b],fi,fj)-.5):0)+(biome[k]===codes[b]?1.6:0);
      };
      const step=Math.max(1,Math.floor(land.length/40000)),N=Math.ceil(land.length/step),S=new Float32Array(N*K);
      for(let i=0,q=0;i<land.length;i+=step,q++)scores(land[i],S,q*K);
      const off=M.fitMix(S,N,K,target),row=new Float32Array(K);
      for(const b in share)delete share[b];
      for(const k of land){scores(k,row,0);let bi=0,bv=-Infinity;for(let b=0;b<K;b++){const v=row[b]+off[b];if(v>bv){bv=v;bi=b;}}biome[k]=codes[bi];share[ids[bi]]=(share[ids[bi]]||0)+1;}
      // Houses are not built on the wet ground the mix may have put where they were to stand.
      for(let i=candidates.length-1;i>=0;i--)if(['bog','marsh','saltmarsh','swamp','fen','sedgemeadow','mudflat'].includes(names[biome[candidates[i].k]]))candidates.splice(i,1);
    }
    // Use one spill level per connected lake. Keep its footprint for Water Lab.
    const lakeArea=new Float32Array(count);
    for(let k=0;k<count;k++){
      if(!lake[k]||lakeArea[k])continue;
      let end=1,level=lake[k]; q[0]=k;lakeArea[k]=1;
      for(let t=0;t<end;t++)for(const delta of nb){
        const r=q[t]+delta;
        if(lake[r]&&!lakeArea[r]&&Math.abs(lake[r]-level)<.1){
          q[end++]=r;lakeArea[r]=1;
        }
      }
      for(let t=0;t<end;t++){lakeArea[q[t]]=cell*cell*end;lake[q[t]]=level;}
    }
    const data={n,span,cell,H,sea,exposure,lake,lakeArea,biome,flow,next,streams,threshold,area,top,share,natural:natural||share,roads:[],buildings:[],centres:[],
      erosion:eroded?eroded.stats:null,wear:eroded?eroded.change:null};
    o.lots=(o.townSeed*7919+(p.seed|0))|0;if(o.settlement)settle(data,candidates,slope,o,coastDist);
    if(data.centres.length>1)linkVillages(data);
    if(o.settlement&&Rural&&o.houses!=='plain')farmsteads(data,slope,o);
    delete data.plots; // it has functions in it, and the region goes from worker to page
    return data;
  }
  function sampler(g) {
    const {span,n,cell,H,lake,sea}=g;
    const ix=x=>clamp((x+span/2)/cell,0,n-1.00001);
    const key=(x,z)=>Math.round(ix(z))*n+Math.round(ix(x));
    function sampleGrid(values,x,z){
      const i=ix(x),j=ix(z),k=Math.floor(i)+n*Math.floor(j),a=i%1,b=j%1;
      return (values[k]*(1-a)+values[k+1]*a)*(1-b)+(values[k+n]*(1-a)+values[k+n+1]*a)*b;
    }
    const ground=(x,z)=>sampleGrid(H,x,z);
    const swell=(x,z)=>g.exposure?sampleGrid(g.exposure,x,z)/255:sea[key(x,z)];
    function level(x,z){
      const k=key(x,z);
      if(sea[k])return 0;
      if(lake[k])return lake[k];
      if(ground(x,z)<0)return 0;
      return NaN;
    }
    return {key,ground,level,swell};
  }
  /** What stands where, for what is still to be built: free(x,z,r) → nothing within r of the place but r's own room. */
  function plots(g){
    const at=[];
    return {at,add:(x,z,r)=>at.push({x,z,r}),free:(x,z,r,gap=3)=>!at.some(h=>Math.hypot(h.x-x,h.z-z)<h.r+r+gap)};
  }
  /** Whether a holding can stand: all its corners on dry, gentle ground (`good`), the ground under it no more than `fall` m out of level. */
  function stands(h,good,ground,fall){
    let lo=Infinity,hi=-Infinity;
    for(const b of h.buildings){lo=Infinity;hi=-Infinity;for(const q of b.rings[0]){if(!good(...q))return false;const y=ground(...q);lo=Math.min(lo,y);hi=Math.max(hi,y);}if(hi-lo>fall)return false;}
    return true;
  }
  const HOT=new Set(['desert','erg','reg','cactus','saltflat','badlands','desertscrub']);
  const siteOf=(g,o)=>{let hot=0,all=0;for(const b in g.share){all+=g.share[b];if(HOT.has(b))hot+=g.share[b];}return hot>all*.3?'hot':o.type;};
  const WET=['marsh','saltmarsh','bog','fen','swamp','floodplain'];
  const draw01=(seed,...k)=>{let h=seed|0;for(const v of k)h=Math.imul(h^(v|0)+0x9e3779b9,0x85ebca6b)^h>>>13;h=Math.imul(h^h>>>16,0xc2b2ae35);return ((h^h>>>15)>>>0)/4294967296;};
  function settle(g,candidates,slope,o,coastDist){
    const {key,ground}=sampler(g),{roads,buildings,centres,cell}=g;
    const noise=PW.makeNoise(o.townSeed),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const good=(x,z)=>{
      const k=key(x,z);
      return g.H[k]>3&&!g.lake[k]&&slope[k]<.22&&g.flow[k]<65000&&
        !['marsh','saltmarsh','bog','fen','swamp','floodplain'].includes(names[g.biome[k]]);
    };
    candidates.sort((a,b)=>a.score-b.score);
    // (4.15) Each village builds in the stuff of its own ground (ruralgen.js STYLES), its larger houses at the middle.
    const rural=Rural&&o.houses!=='plain',site=siteOf(g,o),land=g.plots=plots(g),styles=[];
    const total=Math.min(16,Math.max(1,Math.round(o.diameter**2/48e6)));
    for(const c of candidates){
      if(centres.length>=total)break;
      if(centres.some(a=>dist(a,c)<o.diameter*.22)||![0,1,2,3].every(i=>good(c.x+30*Math.cos(i*1.57),c.z+30*Math.sin(i*1.57))))continue;
      const base=centres.length, start=buildings.length, firstRoad=roads.length, firstPlot=land.at.length;
      const style=rural?Rural.styleFor(o.houses,site,draw01(o.lots,base,71),styles):null;
      const angle=Math.atan2(g.H[c.k+1]-g.H[c.k-1],g.H[c.k-g.n]-g.H[c.k+g.n]);
      for(let arm=0;arm<(o.settlement===1?2:4);arm++){
        let x=c.x,z=c.z,a=angle+[0,Math.PI,1.57,-1.57][arm];
        const line=[[x,z]], lots=[0,3,13,26][o.settlement];
        for(let t=0;t<lots;t++){
          let best=Infinity,dir;
          for(const turn of [0,.22,-.22,.46,-.46]){
            const b=a+turn,xx=x+32*Math.cos(b),zz=z+32*Math.sin(b);
            if(!good(xx,zz)||!good((x+xx)/2,(z+zz)/2)||land.at.some(h=>Math.hypot(h.x-xx,h.z-zz)<Math.max(24,h.r+10)))continue;
            const grade=Math.abs(ground(x,z)-ground(xx,zz))/32;
            const score=grade+Math.abs(turn)*.09;
            if(grade<.13&&score<best){best=score;dir=b;}
          }
          if(dir===undefined)break;
          a=dir;const u=Math.cos(a),v=Math.sin(a);
          x+=32*u;z+=32*v;line.push([x,z]);
          if(t===0)continue;
          for(const side of [-1,1]){
            const r=noise(x/37,z/37+side);
            if(r>(o.settlement===1?0:.48))continue;
            const setback=side*(21+5*r),cx=x-v*setback,cz=z+u*setback;
            if(rural){
              const seed=Math.floor(draw01(o.lots,base,arm,t,side)*1e6)+1,tag='isl-'+base+'-'+arm+'-'+t+'-'+side,face=[v*side,-u*side];
              const h=Rural.house(style,t<3?'core':'home',seed,cx,cz,face,tag);
              if(!land.free(cx,cz,h.r)||!stands(h,good,ground,1.8))continue;
              const put=q=>{for(const b of q.buildings)buildings.push({...b,source:'Island'});land.add(q.buildings[0].x,q.buildings[0].z,q.r);};
              put(h);roads.push({line:[[x,z],[cx+face[0]*(h.half[1]+3),cz+face[1]*(h.half[1]+3)]],half:1.7,paved:false,name:'Driveway',kind:'driveway'});
              // Behind some of them, a barn across the yard.
              const yard=draw01(o.lots,base,arm,t,side,9);
              if(t>2&&yard<.24){const back=h.half[1]+13,sh=(yard/.24-.5)*14,bx=cx-face[0]*back+u*sh,bz=cz-face[1]*back+v*sh,q=Rural.house(style,'yard',seed+1,bx,bz,face,tag+'-b');if(q&&land.free(bx,bz,q.r,-4)&&stands(q,good,ground,1.8))put(q);}
              continue;
            }
            if(!good(cx,cz)||buildings.some(h=>Math.hypot(cx-h.x,cz-h.z)<22))continue;
            const w=6+2*r,d=4.5+r;
            const ring=[[-w,-d],[w,-d],[w,d],[-w,d],[-w,-d]].map(([i,j])=>[cx+i*u-j*v,cz+i*v+j*u]);
            const heights=ring.map(q=>ground(...q));
            if(!ring.every(q=>good(...q))||Math.max(...heights)-Math.min(...heights)>1.8)continue;
            buildings.push({id:'isl-'+base+'-'+arm+'-'+t+'-'+side,x:cx,z:cz,rings:[ring],height:r>.12?6.5:3.6,source:'Island'});land.add(cx,cz,Math.hypot(w,d));
            roads.push({line:[[x,z],[cx,cz]],half:1.7,paved:false,name:'Driveway',kind:'driveway'});
          }
        }
        if(line.length>1)roads.push({line,half:3,paved:arm<2&&o.settlement>1,name:'Harbour '+(base+1),kind:'harbour'});
      }
      if(buildings.length>start){centres.push(rural?{...c,style}:c);styles.push(style);if(rural&&o.settlement>1)beach(c,base);}
      else{roads.splice(firstRoad);land.at.length=firstPlot;}
    }
    // Where a village has a beach within a walk of it, huts stand at the back of the sand and look out to sea.
    function beach(c,base){
      let best=null,score=Infinity;const n=g.n,brook=new Set(g.streams),R=Math.ceil(900/cell),ci=c.k%n,cj=Math.floor(c.k/n);
      for(let j=Math.max(1,cj-R);j<=Math.min(n-2,cj+R);j++)for(let i=Math.max(1,ci-R);i<=Math.min(n-2,ci+R);i++){
        const k=j*n+i;if(!/^(sand|gravel)beach$/.test(names[g.biome[k]])||g.H[k]<1||slope[k]>.12||g.lake[k]||brook.has(k)||brook.has(k-1)||brook.has(k+1)||brook.has(k-n)||brook.has(k+n))continue;
        const d=Math.hypot(i-ci,j-cj)*cell+(names[g.biome[k]]==='sandbeach'?0:250)+Math.abs(g.H[k]-2)*40;if(d<score){score=d;best=k;}
      }
      if(best===null)return;
      const x=(best%n)*cell-g.span/2,z=Math.floor(best/n)*cell-g.span/2,down=[g.H[best-1]-g.H[best+1],g.H[best-n]-g.H[best+n]],l=Math.hypot(...down);if(l<1e-6)return;
      const f=[down[0]/l,down[1]/l],dry=(a,b)=>{const k=key(a,b);return !g.sea[k]&&!g.lake[k]&&ground(a,b)>.7;};
      // Not in a stream or on its banks.
      const by=(a,b)=>{for(const u of [-cell,0,cell])for(const v of [-cell,0,cell])if(brook.has(key(a+u,b+v)))return true;return false;};
      let n0=0;for(const [role,s,t] of [['beachrow',0,0],['palapa',20,2],['stilthut',-22,4]]){
        const a=x-f[1]*s-f[0]*t,b=z+f[0]*s-f[1]*t,q=Rural.house('beach',role,Math.floor(draw01(o.lots,base,s,77)*1e6)+1,a,b,f,'isl-'+base+'-shore-'+n0++,role==='beachrow'?{units:5}:null);
        if(land.free(a,b,q.r,1)&&!by(a,b)&&stands(q,dry,ground,2)){for(const h of q.buildings)buildings.push({...h,source:'Island'});land.add(a,b,q.r);}
      }
    }
  }
  /* FARMSTEADS (4.15): along the roads between the villages, a house with its barn and sheds about a yard, in fields cleared
   * from the woods, every few hundred metres as the settlement asks. Of the style of the village they are nearest. */
  function farmsteads(g,slope,o){
    const {key,ground}=sampler(g),{roads,buildings,cell,n}=g,land=g.plots,segs=[];
    const good=(x,z)=>{const k=key(x,z);return g.H[k]>3&&!g.lake[k]&&!g.sea[k]&&slope[k]<.2&&g.flow[k]<65000&&!WET.includes(names[g.biome[k]])&&!/beach|dune/.test(names[g.biome[k]]);};
    for(const r of roads)for(let i=1;i<r.line.length;i++)segs.push([r.line[i-1],r.line[i],r.half]);
    const off=(x,z,m)=>segs.every(([a,b,half])=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(a[0]+t*dx-x,a[1]+t*dz-z)>half+m;});
    let miles=0;for(const r of roads)if(r.kind==='trunk')for(let i=1;i<r.line.length;i++)miles+=Math.hypot(r.line[i][0]-r.line[i-1][0],r.line[i][1]-r.line[i-1][1]);
    const every=Math.max([0,1100,600,380][o.settlement],miles/60),fields=['pasture','hayfield','pasture','hayfield','grain'],made=[];
    roads.filter(r=>r.kind==='trunk').forEach((r,ri)=>{
      let run=every*.5;
      for(let i=1;i<r.line.length-1;i++){
        const [x,z]=r.line[i],a=r.line[i-1],b=r.line[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,u=(b[0]-a[0])/l,v=(b[1]-a[1])/l;run+=Math.hypot(x-a[0],z-a[1]);
        if(run<every*(.7+.6*draw01(o.lots,ri,i,3))||g.centres.some(c=>Math.hypot(c.x-x,c.z-z)<220))continue;
        const near=g.centres.reduce((p,c)=>Math.hypot(c.x-x,c.z-z)<Math.hypot(p.x-x,p.z-z)?c:p),s0=draw01(o.lots,ri,i,5)<.5?1:-1;
        for(const side of [s0,-s0]){
          const back=30+16*draw01(o.lots,ri,i,7),face=[v*side,-u*side],cx=x-face[0]*back,cz=z-face[1]*back,seed=Math.floor(draw01(o.lots,ri,i,side)*1e6)+1,tag='isl-farm-'+ri+'-'+i;
          const h=Rural.house(near.style,'core',seed,cx,cz,face,tag);
          if(!land.free(cx,cz,h.r,8)||!off(cx,cz,h.r+3)||!stands(h,good,ground,1.8))continue;
          const put=q=>{for(const b of q.buildings)buildings.push({...b,source:'Island'});land.add(q.buildings[0].x,q.buildings[0].z,q.r);};
          put(h);const door=[cx+face[0]*(h.half[1]+3),cz+face[1]*(h.half[1]+3)];
          roads.push({line:[[x,z],door],half:1.7,paved:false,name:'Driveway',kind:'driveway'});segs.push([[x,z],door,1.7]);made.push([cx,cz,seed]);
          // The barn stands square to the house across the yard, and a second behind it on the larger farms.
          const sd=draw01(seed,1)<.5?1:-1;
          for(const [s,t,turn,chance] of [[sd*(h.half[0]+12),6,sd,.85],[-sd*(h.half[0]*.5),h.half[1]+15,0,.4]]){
            if(draw01(seed,s,t)>chance)continue;const bx=cx+u*s-face[0]*t,bz=cz+v*s-face[1]*t,q=Rural.house(near.style,'yard',seed+7+turn,bx,bz,turn?[-u*turn,-v*turn]:face,tag+'-'+(turn?'b':'c'),{width:12+4*draw01(seed,turn)});
            if(q&&land.free(bx,bz,q.r,-5)&&off(bx,bz,q.r*.6+2)&&stands(q,good,ground,2))put(q);
          }
          run=0;break;
        }
      }
    });
    // Its fields: not where the mix has said what the land is to be.
    if(!o.mix)for(const [x,z,seed] of made){
      const R=75+50*draw01(seed,4),w=Math.ceil(R/cell),c=key(x,z),crop=code(fields[Math.floor(draw01(seed,6)*fields.length)]);
      for(let j=-w;j<=w;j++)for(let i=-w;i<=w;i++){const k=c+j*n+i,b=names[g.biome[k]];if(Math.hypot(i,j)*cell>R||!b||g.lake[k]||slope[k]>.2||WET.includes(b)||/beach|dune|outcrop|wavecut/.test(b))continue;
        if(!--g.share[b])delete g.share[b];g.biome[k]=crop;const t=names[crop];g.share[t]=(g.share[t]||0)+1;}
    }
  }
  // A least-cost tree from the first village. Reuse common corridors. Reject
  // open water and steep grades, penalise crossings and saturated soils.
  function linkVillages(g){
    const {n,cell,H,biome,centres,span}=g, start=centres[0].k;
    const cost=new Float64Array(H.length).fill(Infinity), prev=new Int32Array(H.length).fill(-1);
    const heap=[],pending=new Set(centres.slice(1).map(c=>c.k));
    // Check the entire road segment. At regional resolution the endpoints
    // may both miss a building that lies in the middle of the segment.
    const houses=new Map();
    for(const b of g.buildings){
      const cx=Math.round((b.x+span/2)/cell),cz=Math.round((b.z+span/2)/cell);
      const radius=3.4+Math.max(...b.rings[0].map(q=>Math.hypot(b.x-q[0],b.z-q[1])));
      const reach=Math.ceil(radius/cell)+1;
      for(let j=cz-reach;j<=cz+reach;j++)for(let i=cx-reach;i<=cx+reach;i++){
        const k=j*n+i;
        if(!houses.has(k))houses.set(k,[]);
        houses.get(k).push({x:b.x,z:b.z,r2:radius*radius});
      }
    }
    function obstructed(k,r){
      const near=houses.get(k);if(!near)return false;
      const x=k%n*cell-span/2,z=Math.floor(k/n)*cell-span/2;
      const dx=(r%n-k%n)*cell,dz=(Math.floor(r/n)-Math.floor(k/n))*cell;
      for(const b of near){
        const t=clamp(((b.x-x)*dx+(b.z-z)*dz)/(dx*dx+dz*dz),0,1);
        if((x+t*dx-b.x)**2+(z+t*dz-b.z)**2<b.r2)return true;
      }
      return false;
    }
    const nb=[-1,1,-n,n,-n-1,-n+1,n-1,n+1];
    function push(k,d){
      cost[k]=d;
      let i=heap.length;
      while(i>0){
        const parent=(i-1)>>1;
        if(heap[parent].d<=d)break;
        heap[i]=heap[parent];i=parent;
      }
      heap[i]={k,d};
    }
    push(start,0);
    while(heap.length&&pending.size){
      const {k,d}=heap[0],tail=heap.pop();
      if(heap.length){
        let i=0;
        while(2*i+1<heap.length){
          let v=2*i+1;
          if(v+1<heap.length&&heap[v+1].d<heap[v].d)v++;
          if(heap[v].d>=tail.d)break;
          heap[i]=heap[v];i=v;
        }
        heap[i]=tail;
      }
      if(cost[k]<d)continue;
      pending.delete(k);
      for(let i=0;i<8;i++){
        const r=k+nb[i];if(!biome[r]||cost[r]<=d)continue;
        const len=i<4?1:Math.SQRT2,grade=Math.abs(H[k]-H[r])/(len*cell);
        if(grade>.24)continue;
        if(i>=4&&(!biome[k+Math.sign(nb[i])*n]||!biome[r-Math.sign(nb[i])*n]))continue;
        const wet=['fen','swamp','bog','saltmarsh','marsh'].includes(names[biome[r]]);
        const candidate=d+len*(1+100*grade*grade+(wet?12:0)+(g.flow[r]>g.threshold?6:0));
        if(candidate<cost[r]&&!obstructed(k,r)){prev[r]=k;push(r,candidate);}
      }
    }
    const used=new Set([start]);
    for(const c of centres.slice(1)){
      if(prev[c.k]<0)continue;
      const line=[];
      for(let k=c.k;k>=0;k=prev[k]){
        line.push([(k%n)*cell-span/2,Math.floor(k/n)*cell-span/2]);
        if(used.has(k))break;
        used.add(k);
      }
      if(line.length>1)g.roads.push({line,half:3.2,paved:true,name:'Island road',kind:'trunk'});
    }
  }
  function origin(g,p){
    const o=p.island;
    if(!o.auto)return [o.x,o.z];
    const c=g.centres[0];if(c)return [Math.round(c.x),Math.round(c.z)];
    let limit=Infinity,at=[0,0];
    for(let k=0;k<g.biome.length;k++)if(g.biome[k]){
      const x=k%g.n*g.cell-g.span/2,z=Math.floor(k/g.n)*g.cell-g.span/2;
      if(x*x+z*z<limit){at=[Math.round(x),Math.round(z)];limit=x*x+z*z;}
    }
    return at;
  }
  /* What the gullies and the bog ridges ask of a region, worked out once for it: the broad fall of its land (gx, gz: the slope over
   * some 90 m), how far each node is from what they must keep clear of (keep, 0 .. 255: roads, buildings, streams and lakes), and
   * where it is open bog or fen (peat). */
  const LIES=new WeakMap();
  function lieOf(g){
    let L=LIES.get(g);if(L)return L;
    const {n,cell,H}=g,N=n*n,r=Math.max(1,Math.round(35/cell));let A=Float32Array.from(H),B=new Float32Array(N);
    for(let pass=0;pass<2;pass++)for(const [step,line] of [[1,n],[n,1]]){ // a box blur along the rows, then the columns
      for(let q=0;q<n;q++){let s=0,c=0;const at=i=>q*line+i*step;for(let i=0;i<Math.min(r,n);i++){s+=A[at(i)];c++;}
        for(let i=0;i<n;i++){if(i+r<n){s+=A[at(i+r)];c++;}if(i-r-1>=0){s-=A[at(i-r-1)];c--;}B[at(i)]=s/c;}}
      [A,B]=[B,A];
    }
    const gx=new Float32Array(N),gz=new Float32Array(N),keep=new Uint8Array(N).fill(255),peat=new Uint8Array(N),bogs=new Set(['bog','fen'].map(code));
    for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){const k=j*n+i;gx[k]=(A[k+1]-A[k-1])/(2*cell);gz[k]=(A[k+n]-A[k-n])/(2*cell);if(bogs.has(g.biome[k]))peat[k]=255;}
    const clear=(x,z,a,b)=>{const u=(x+g.span/2)/cell,v=(z+g.span/2)/cell,w=b/cell;
      for(let j=Math.max(0,Math.ceil(v-w));j<=Math.min(n-1,v+w);j++)for(let i=Math.max(0,Math.ceil(u-w));i<=Math.min(n-1,u+w);i++){const t=clamp((Math.hypot(i-u,j-v)*cell-a)/(b-a),0,1),q=Math.round(255*t*t*(3-2*t)),k=j*n+i;if(q<keep[k])keep[k]=q;}};
    const wide=cell*1.5; // clear for a node and a half at the least, so that between two nodes it is clear as well
    for(const road of g.roads)for(let i=1;i<road.line.length;i++){const [x,z]=road.line[i-1],[u,v]=road.line[i],m=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)/Math.max(8,cell*.7)));for(let q=0;q<=m;q++)clear(x+(u-x)*q/m,z+(v-z)*q/m,(road.half||4)+wide,(road.half||4)+wide+45);}
    for(const b of g.buildings){const h=Math.hypot(b.w||9,b.depth||9)/2;clear(b.x,b.z,h+wide,h+wide+30);}
    for(const k of g.streams)clear(k%n*cell-g.span/2,Math.floor(k/n)*cell-g.span/2,wide,wide+35);
    for(let k=n;k<N-n;k++)if(g.lake[k]&&(!g.lake[k-1]||!g.lake[k+1]||!g.lake[k-n]||!g.lake[k+n]))clear(k%n*cell-g.span/2,Math.floor(k/n)*cell-g.span/2,wide,wide+45);
    for(let k=0;k<N;k++)if(g.lake[k])keep[k]=0;
    LIES.set(g,L={gx,gz,keep,peat});return L;
  }
  function windowFor(g,p){
    const [ox,oz]=origin(g,p),{key,ground,level,swell}=sampler(g),noise=PW.makeNoise(p.seed+654);
    const HYC=typeof OzoneCityHydro!=='undefined'?OzoneCityHydro:null;
    const WK=typeof OzoneCityWorks!=='undefined'?OzoneCityWorks:null;if(WK&&g.city)WK.plan(g); // which buildings stand empty (citywear.js), before they are copied
    const local=([x,z])=>[x-ox,z-oz],inside=([x,z],r)=>Math.max(Math.abs(x),Math.abs(z))<r;
    const buildings=g.buildings.filter(b=>inside(local([b.x,b.z]),p.size/2-12)).map(b=>({...b,x:b.x-ox,z:b.z-oz,rings:b.rings.map(r=>r.map(local)),...(b.at?{at:local(b.at)}:{})}));
    const roads=g.roads.map(r=>({...r,line:r.line.map(local)})).filter(r=>r.line.some(q=>inside(q,p.size/2+(g.city?85:40))));
    // Index pads by 32 m bin so terrain sampling costs stay local.
    const pads=new Map(),bin=(x,z)=>Math.floor(x/32)+65536*Math.floor(z/32);
    for(const b of buildings){
      b.pad=ground(b.x+ox,b.z+oz);
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const k=bin(b.x+32*i,b.z+32*j);if(!pads.has(k))pads.set(k,[]);pads.get(k).push(b);
      }
    }
    const io=settings(p.island||p),GO=io.gully&&Gul?{lam:90,octaves:3,depth:.11,gain:.45,seed:(p.seed|0)*31+7,res:1}:null,BO=io.peat&&Bog?{seed:(p.seed|0)*17+3,res:1}:null;
    const lie=GO||BO?lieOf(g):null,cut=[0,0],hump=[0,0],LS=[0,0,0,0];
    // The broad fall, the clearance and the share of open bog at a place, from the four nodes round it.
    function lieAt(X,Z){
      const i=clamp((X+g.span/2)/g.cell,0,g.n-1.00001),j=clamp((Z+g.span/2)/g.cell,0,g.n-1.00001),a=Math.floor(i),b=Math.floor(j),k=b*g.n+a,u=i-a,v=j-b,A=(1-u)*(1-v),B=u*(1-v),C=(1-u)*v,D=u*v,m=g.n;
      const mix4=f=>f[k]*A+f[k+1]*B+f[k+m]*C+f[k+m+1]*D;LS[0]=mix4(lie.gx);LS[1]=mix4(lie.gz);LS[2]=mix4(lie.keep)/255;LS[3]=mix4(lie.peat)/255;return LS;
    }
    /** The gullies and the bog's ridges at a place of the region h m above the sea, as ground sampled every res m shows them: into
     *  cut and hump, [height to add (m), map]; returns the height of both. */
    function carve(X,Z,h,res){
      cut[0]=cut[1]=hump[0]=hump[1]=0;if(!lie||h<=2)return 0;const L=lieAt(X,Z),town=g.city?1-City.urbanAt(g,X,Z):1;if(L[2]<=0||town<=0)return 0;
      if(GO&&L[0]*L[0]+L[1]*L[1]>4e-4){GO.res=res;Gul.filter(X,0,Z,0,1,0,L[0],0,L[1],GO,cut);const t=clamp((h-2)/12,0,1),k=t*t*(3-2*t)*L[2]*town;cut[0]*=k*io.gully/60;cut[1]*=k;}
      if(BO&&L[3]>.02){const k=L[3]*L[2]*town*clamp((h-2)/2,0,1);BO.res=res;Bog.at(X,0,Z,0,1,0,L[0],0,L[1],BO,hump);hump[0]*=k*io.peat/60;hump[1]*=k;}
      return cut[0]+hump[0];
    }
    /** For the ground's shading: the gullies' map, the bog's, and how much of the place is open bog, into out. */
    function marks(x,z,res,out){const X=x+ox,Z=z+oz;carve(X,Z,ground(X,Z),res||1);out[0]=cut[1];out[1]=hump[1];out[2]=hump[1]||BO&&lie&&g.H[key(X,Z)]>2?lieAt(X,Z)[3]:0;return out;}
    const mk=[0,0,0];
    /** The land with the roads built on it: cut and filled for them (roadgrade.js), as they are now. */
    const RG=g.city&&g.city.v===2?Grade():null;
    function height(x,z,res){const h=natural(x,z,res),G=RG&&RG.of(g,ground);return G?G.at(x+ox,z+oz,h):h;}
    function natural(x,z,res){
      const X=x+ox,Z=z+oz;if(g.exact)return g.exact.height(X,Z); // ground handed over as it is (explore.js): its own heights, none of this roughness
      const h=ground(X,Z);
      let rough=g.city?g.city.v===2?1-City.urbanAt(g,X,Z):clamp((Math.max(Math.abs(X)-680,Math.abs(Z)-590))/100,0,1):1;
      if(!rough)return h;
      if(g.hydro&&HYC)rough*=HYC.calm(g.hydro,X,Z); // (4.7) a pond's shore lies where the grid has it (cityhydro.js)
      let y=h+rough*Math.min(1,Math.abs(h)*.3)*(noise(X/48,Z/48)*.65+noise(X/11,Z/11)*.16);
      // Water-worn shelves cross the strike of the headland. Fade the
      // microrelief through the waterline and out across exposure contours.
      if(h>0 && h<5 && !g.lake[key(X,Z)]){
        const strength=clamp((swell(X,Z)-.36)*2.5,0,1)*Math.min(1,h,5-h);
        const bed=h/.64+X*.037-Z*.024+noise(X/14,Z/14)*.28;
        y+=rough*strength*(.08*noise(X/2,Z/2)-.085*Math.sin(2*Math.PI*bed));
      }
      if(lie){const d=carve(X,Z,h,res||1)*rough;if(d)y=Math.max(y+d,Math.min(y,1.2));}
      const near=pads.get(bin(x,z));
      if(!g.city&&near)for(const b of near)y+=(b.pad-y)*clamp((15-Math.hypot(x-b.x,z-b.z))/5,0,1);
      return y;
    }
    const water=(x,z)=>level(x+ox,z+oz);
    const point=k=>local([(k%g.n)*g.cell-g.span/2,Math.floor(k/g.n)*g.cell-g.span/2]);
    function streams(reach){
      const lines=[],links=new Set(),heads=new Map();
      for(const k of g.streams){
        const a=point(k);if(!inside(a,reach+g.cell))continue;
        links.add(k);
        const r=g.next[k];heads.set(r,(heads.get(r)||0)+1);
      }
      for(const start of links){
        if(heads.get(start)===1)continue;
        const line=[point(start)];line.area=[g.flow[start]];line.id=start;
        let k=start;
        do{
          k=g.next[k];line.push(point(k));line.area.push(g.flow[k]);
        }while(links.has(k)&&heads.get(k)===1);
        lines.push(line);
      }
      return lines;
    }
    function layout(n){
      const grid=new Uint8Array(n*n),brushes=[],ids=new Map(),share={};
      for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
        const x=((i+.5)/n-.5)*p.size,z=((j+.5)/n-.5)*p.size;
        let b=names[g.biome[key(x+ox,z+oz)]];
        if(!b)continue;
        if(pads.get(bin(x,z))?.some(h=>Math.hypot(h.x-x,h.z-z)<17))b='meadow';
        const B=PW.BIOMES[b],v=noise((x+ox)/225,(z+oz)/225),a=B[1]?(v>.35?'old':v<-.35?'young':'mature'):'mature';
        if(!ids.has(b+a))ids.set(b+a,brushes.push({b,a,d:B[2]}));
        grid[k]=ids.get(b+a);share[b]=(share[b]||0)+1/grid.length;
      }
      return {n,grid,brushes,share};
    }
    return {p,form:PW.LANDFORMS.coast,level:0,salt:true,swell:(x,z)=>swell(x+ox,z+oz),seaOrigin:[ox,oz],town:g.city?g:null,height,marks:lie?marks:null,gully:GO?(x,z)=>marks(x,z,1,mk)[0]:null,bog:BO?(x,z)=>marks(x,z,1,mk)[1]:null,stream:()=>null,streams,layout,buildings,roads,
      floor:()=>0,waters:{marine:(x,z)=>!g.lake[key(x+ox,z+oz)]&&swell(x+ox,z+oz)>0,inLake:(x,z)=>g.lake[key(x+ox,z+oz)]||NaN,level:water,
        coastSlope:(x,z)=>Math.atan(Math.hypot(height(x+12,z)-height(x-12,z),height(x,z+12)-height(x,z-12))/24)*180/Math.PI,
        facts(x,z){
          const k=key(x+ox,z+oz);
          return {lake:!!g.lake[k],depth:Math.max(0,g.lake[k]-g.H[k]),area:g.lakeArea[k],
            wet:g.lake[k]?1:0,tidal:g.H[k]<.6,width:!g.sea[k]&&g.flow[k]>=g.threshold?.6+2.2*Math.sqrt(g.flow[k]/1e6):0};
        }},
      surface:(x,z)=>Math.max(height(x,z),water(x,z)||0)};
  }
  // How urban a point is (0–1): City 2.0's mask, Atlantic Harbour's town box, 0 off a city.
  const urbanAt=(g,x,z)=>City.urbanAt(g,x,z);
  return {HOUSES,types,names,EROSION_DEFAULT,GULLY_DEFAULT,PEAT_DEFAULT,NEW:{erosion:EROSION_DEFAULT,gully:GULLY_DEFAULT,peat:PEAT_DEFAULT,g:2},TUNE,PRESETS,labPreset,labCode,cityLab,fetchAt,settings,encode,decode,generate,sampler,origin,windowFor,urbanAt};
});
