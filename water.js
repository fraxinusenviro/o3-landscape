/* OZONE — standing water (classic script after paint.js; shares the explorer's globals).
 *
 * Every body of still water in the scene is one SMOOTH SURFACE: a flat plane at the water's level, laid a little past its
 * shore, and cut by the terrain itself — the depth buffer decides where land rises out of the water, so the shoreline follows
 * the ground's own contours exactly, at any zoom, rather than the cells of a grid. Each pixel also knows how deep the water
 * is beneath it (the true ground surface is read from a height texture), so the water is clear in the shallows and dark in
 * the deep, and foams a little at the edge.
 *
 * Three sources, on one level grid over the square (the analysis grid, ~2 m):
 *   LAKES      the hydrology model's open water (mapped waterbodies, NoData lakes, detected flats), each at its own level —
 *              the median filled elevation of its cells (real terrain only)
 *   PAINTED    the water biomes (paint.js). Painting water DIGS the ground into a basin: each painted pond takes the level of
 *              the median ground it covers, and the ground inside is lowered to shelve from the shore down to the biome's
 *              depth (open water ~1.8 m, shallow water ~0.4 m) — by no more than that depth and two metres, so a pond painted
 *              on a slope fills its lower part and leaves a bank above. Erasing it puts the ground back.
 *   FLOOD      a level for the whole square (Water tab ▸ Flood): everything below it is under water.
 * Vegetation keeps out of the water (emergent plants in the shallows), the truck slows in it, and the plan view shows it.
 * Watercourses are not part of this: their channels and water are channel.js's. */
const WATER = { n: 0, level: null, kind: null, mesh: null, htex: null, hw: 0, hh: 0, ponds: [], flood: { on: false, level: null }, stats: { cells: 0, areaHa: 0 } };
(function () {
  /* ---------------------------------------------------------------- the ponds dug by painted water */
  // The paint grid's water cells → basins in the surface: S.ponded, which surfaceGrid() returns over everything else.
  window.rebuildPonds = function () {
    S.ponded = null; WATER.ponds = [];
    if (typeof PAINT === 'undefined' || !PAINT.grid || !PAINT.cells || !PAINT.stands.some((st) => st.water || st.dune)) return;
    const P = PAINT.n, g = PAINT.grid, depth = new Float32Array(P * P);
    for (let k = 0; k < P * P; k++) { const v = g[k]; if (v) depth[k] = PAINT.stands[v - 1].water || 0; }
    const base = S.carved || S.design || S.surf || { values: S.heights, w: N, h: N }, pw = S.width / P, pd = S.depth / P;
    const ground = (x, z) => sampleGrid(base, x, z), cx = (i) => (i + 0.5) * pw - S.width / 2, cz = (j) => (j + 0.5) * pd - S.depth / 2;
    // Connected ponds (4-neighbour), each with its level: the lower third of the ground it covers.
    const comp = new Int32Array(P * P).fill(-1), levels = [];
    for (let k0 = 0; k0 < P * P; k0++) {
      if (!depth[k0] || comp[k0] >= 0) continue; const id = levels.length, stack = [k0], hs = []; comp[k0] = id;
      while (stack.length) { const k = stack.pop(), i = k % P, j = (k / P) | 0; hs.push(ground(cx(i), cz(j)));
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= P || b >= P) continue; const m = b * P + a; if (depth[m] && comp[m] < 0) { comp[m] = id; stack.push(m); } } }
      // A scrap of a few cells (the brush's rough edge) is not a pond. Otherwise the level is the median ground it covers: a
      // pond painted on a slope fills its lower half, and its upper half stays shore.
      hs.sort((a, b) => a - b); if (hs.length < 8) { levels.push(NaN); continue; } levels.push(hs[Math.floor(hs.length * 0.5)]); WATER.ponds.push({ level: levels[id], cells: hs.length });
    }
    // Distance from each water cell to its pond's shore (cells, by a two-pass chamfer), for the shelving bed.
    const dist = new Float32Array(P * P).fill(1e9);
    for (let k = 0; k < P * P; k++) if (depth[k]) { const i = k % P, j = (k / P) | 0; let edge = false; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= P || b >= P || !depth[b * P + a]) edge = true; } if (edge) dist[k] = 0; }
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < P * P; q++) { const k = pass ? P * P - 1 - q : q; if (!depth[k] || !dist[k]) continue; const i = k % P, j = (k / P) | 0, s = pass ? 1 : -1;
      for (const [di, dj, c] of [[s, 0, 1], [0, s, 1], [s, s, 1.414], [-s, s, 1.414]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= P || b >= P) continue; const m = b * P + a; if (depth[m] && dist[m] + c < dist[k]) dist[k] = dist[m] + c; } }
    // Dig: every surface vertex in a pond is lowered to the pond's level less the depth it shelves to there (never raised).
    const out = Float32Array.from(base.values), w = base.w, h = base.h, cell = Math.max(pw, pd), touched = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = (i / (w - 1) - 0.5) * S.width, z = (j / (h - 1) - 0.5) * S.depth, pi = clamp(Math.floor((x + S.width / 2) / pw), 0, P - 1), pj = clamp(Math.floor((z + S.depth / 2) / pd), 0, P - 1), k = pj * P + pi;
      if (!depth[k] || !Number.isFinite(levels[comp[k]])) continue; const d = depth[k], ramp = d > 1 ? 9 : 3, m = (dist[k] + 0.5) * cell;
      const target = levels[comp[k]] - 0.06 - d * smooth(clamp(m / ramp, 0, 1)), v = j * w + i;
      // Never cut more than the pond's depth and two metres: high ground in the brush stays as a bank rather than a quarry wall.
      const cut = Math.max(target, base.values[v] - (d + 2)); if (out[v] > cut) out[v] = cut; touched[v] = 1;
    }
    // DUNES (paint.js's Sand dune): drifted sand heaped up instead of dug out. Transverse ridges across an onshore wind, each
    // with a long windward slope and a short steep lee face, broken by wandering hummocks and blowouts, rising from nothing at
    // the dune's edge over about 10 m. Never lower than the ground; water painted beside it is dug as before.
    const rise = new Float32Array(P * P), duneV = new Uint8Array(w * h); let anyDune = false;
    for (let k = 0; k < P * P; k++) { const v = g[k]; if (v && PAINT.stands[v - 1].dune) { rise[k] = PAINT.stands[v - 1].dune; anyDune = true; } }
    if (anyDune) {
      const dd = new Float32Array(P * P).fill(1e9);
      for (let k = 0; k < P * P; k++) if (rise[k]) { const i = k % P, j = (k / P) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= P || b >= P || !rise[b * P + a]) dd[k] = 0; } }
      for (let pass = 0; pass < 2; pass++) for (let q = 0; q < P * P; q++) { const k = pass ? P * P - 1 - q : q; if (!rise[k] || !dd[k]) continue; const i = k % P, j = (k / P) | 0, s = pass ? 1 : -1;
        for (const [di, dj, c] of [[s, 0, 1], [0, s, 1], [s, s, 1.414], [-s, s, 1.414]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= P || b >= P) continue; const m = b * P + a; if (rise[m] && dd[m] + c < dd[k]) dd[k] = dd[m] + c; } }
      const noise = typeof fbm === 'function' ? fbm : () => 0;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = (i / (w - 1) - 0.5) * S.width, z = (j / (h - 1) - 0.5) * S.depth, pi = clamp(Math.floor((x + S.width / 2) / pw), 0, P - 1), pj = clamp(Math.floor((z + S.depth / 2) / pd), 0, P - 1), k = pj * P + pi;
        if (!rise[k]) continue; const edge = smooth(clamp((dd[k] + 0.5) * cell / 10, 0, 1));
        const u = x * 0.8 + z * 0.6 + noise(x * 0.03, z * 0.03) * 16, ph = ((u / 24) % 1 + 1) % 1, ridge = smooth(ph < 0.78 ? ph / 0.78 : (1 - ph) / 0.22);
        const hum = clamp(noise(x * 0.06 + 7.1, z * 0.06 - 3.7) * 0.9 + 0.5, 0, 1), blow = smooth(clamp((noise(x * 0.025 - 11, z * 0.025 + 5) - 0.25) / 0.3, 0, 1));
        const v = j * w + i, lift = rise[k] * edge * (0.55 * ridge + 0.45 * hum) * (1 - 0.75 * blow);
        out[v] = Math.max(out[v], base.values[v] + lift); duneV[v] = 1;
      }
    }
    // One soft pass over the dug ground and a ring round it, so the banks slope rather than step.
    const src = out.slice();
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const v = j * w + i; let near = touched[v]; if (!near) for (let b = -3; b <= 3 && !near; b++) for (let a = -3; a <= 3; a++) { const jj = j + b, ii = i + a; if (jj >= 0 && ii >= 0 && jj < h && ii < w && touched[jj * w + ii]) { near = 1; break; } } if (!near || duneV[v]) continue;
      let sum = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += src[(j + b) * w + i + a]; out[v] = Math.min(base.values[v], sum / 9); }
    S.ponded = { values: out, w, h, comps: comp, levels, P };
  };

  /* ---------------------------------------------------------------- the level grid, from all three sources */
  function rebuildLevels() {
    // mask: 1 where a source says there is water (a lake cell, a painted pond, anywhere a flood reaches), 0 elsewhere. The surface is
    // cut along this mask's interpolated half-way line as well as by the ground, so a lake whose neighbouring land lies at or below its
    // level ends on a smooth curve between the cells, not on the cells' own square edges.
    const n = N, level = new Float32Array(n * n).fill(NaN), kind = new Uint8Array(n * n), mask = new Uint8Array(n * n), H = S.hydro;
    const xOf = (i) => (i / (n - 1) - 0.5) * S.width, zOf = (j) => (j / (n - 1) - 0.5) * S.depth;
    // Lakes: each connected patch of the model's open water at its median filled level (the natural style; the classified
    // style draws the cells by type instead).
    if (H && H.water && H.filled && S.hyd.style !== 'classified') {
      const seen = new Uint8Array(n * n);
      for (let k0 = 0; k0 < n * n; k0++) { if (!H.water[k0] || seen[k0]) continue; const cells = [], stack = [k0]; seen[k0] = 1;
        while (stack.length) { const k = stack.pop(); cells.push(k); const i = k % n, j = (k / n) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a; if (H.water[m] && !seen[m]) { seen[m] = 1; stack.push(m); } } }
        const fl = cells.map((k) => H.filled[k]).sort((a, b) => a - b), L = fl[Math.floor(fl.length / 2)] + 0.03; for (const k of cells) { level[k] = L; kind[k] = 0; mask[k] = 1; } }
    }
    // Painted ponds.
    const Pd = S.ponded;
    if (Pd && Pd.comps) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = xOf(i), z = zOf(j), pi = clamp(Math.floor((x / S.width + 0.5) * Pd.P), 0, Pd.P - 1), pj = clamp(Math.floor((z / S.depth + 0.5) * Pd.P), 0, Pd.P - 1), c = Pd.comps[pj * Pd.P + pi];
      if (c < 0 || !Number.isFinite(Pd.levels[c])) continue; const k = j * n + i, st = PAINT.stands[PAINT.grid[pj * Pd.P + pi] - 1];
      if (!(level[k] >= Pd.levels[c])) { level[k] = Pd.levels[c]; kind[k] = st && st.water < 1 ? 2 : 1; } mask[k] = 1;
    }
    // Designed waterbodies (waterbody.js): each at the level its ground can hold, over the cells its water reaches.
    if (typeof window.waterbodyLevels === 'function') window.waterbodyLevels(level, kind, mask, n, xOf, zOf);
    // The Scene Editor's water (sceneland.js): its groundwater, the ponds dug and the streams drawn there.
    if (typeof window.sceneWaterLevels === 'function') { try { window.sceneWaterLevels(level, kind, mask, n, xOf, zOf); } catch (err) { console.warn('[water] scene water', err); } }
    // The flood.
    const F = WATER.flood;
    if (F.on && Number.isFinite(F.level)) for (let k = 0; k < n * n; k++) { if (!(level[k] >= F.level)) { level[k] = F.level; kind[k] = 3; } mask[k] = 1; }
    // Lay each surface two cells past its edge (the terrain cuts it to the true shore), taking the higher neighbour.
    for (let pass = 0; pass < 2; pass++) { const src = level.slice(), ks = kind.slice();
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (!Number.isNaN(src[k])) continue; let best = NaN, bk = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const v = src[b * n + a]; if (!Number.isNaN(v) && !(best >= v)) { best = v; bk = ks[b * n + a]; } }
        if (!Number.isNaN(best)) { level[k] = best; kind[k] = bk; } } }
    WATER.n = n; WATER.level = level; WATER.kind = kind; WATER.mask = mask;
    let wet = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const L = level[j * n + i]; if (L > rawHeightAt(xOf(i), zOf(j))) wet++; }
    WATER.stats = { cells: wet, share: wet / (n * n), areaHa: wet / (n * n) * S.width * S.depth / 1e4 };
  }
  // Depth of water at a point (m, TRUE heights): > 0 under water. Read by placement, the truck and the plan view.
  window.waterDepthAt = function (x, z) {
    const L = WATER.level; if (!L) return -1; const n = WATER.n, i = Math.round((x / S.width + 0.5) * (n - 1)), j = Math.round((z / S.depth + 0.5) * (n - 1));
    if (i < 0 || j < 0 || i >= n || j >= n) return -1; const v = L[j * n + i]; return Number.isNaN(v) || (WATER.mask && !WATER.mask[j * n + i]) ? -1 : v - rawHeightAt(x, z);
  };

  /* ---------------------------------------------------------------- the surface */
  // The ocean alone moves off the reference plane. The generated
  // world identifies the marine component before the other water overlays.
  const waterV = `#version 300 es
${OzoneMarine.GLSL}
in vec2 aSea;out float vSea;uniform vec2 uSeaOrigin;uniform vec3 uCamera;
in vec3 aPos;in float aLevel;in float aKind;in float aMask;uniform mat4 uProjection;uniform mat4 uView;
out vec3 vWorld;out vec3 vNorm;out float vLevel;out float vKind;out float vMask;
void main(){
 vWorld=aPos;vNorm=vec3(0.,1.,0.);vLevel=aLevel;vKind=aKind;vMask=aMask;vSea=aSea.x;
 if(aSea.x>0.&&aSea.y>0.){
   float foam;vec3 drift;vec2 p=aPos.xz+uSeaOrigin;
   float lift=oceanSurface(vec3(p.x,0.,p.y),vNorm,aSea.y,aSea.x,foam,drift).x,near=1.-smoothstep(180.,440.,length(uCamera-aPos));
   vWorld+=(vec3(0.,lift,0.)+drift)*near;
 }
 gl_Position=uProjection*uView*vec4(vWorld,1.);}`;
  const waterF = `#version 300 es
${commonFrag}${OzoneMarine.GLSL}
uniform vec2 uSeaOrigin;in float vSea;
in float vLevel;in float vKind;in float vMask;uniform float uTime;uniform float uSnow;uniform vec3 uSky;uniform highp sampler2D uH;uniform vec2 uExtent;
uniform sampler2D uScn;uniform highp sampler2D uScnD;uniform vec4 uScnP;uniform mat4 uProjection,uView; // the picture drawn so far (colour, depth), for what stands over the water to be reflected (midground.js; post.js's mirror)
${OzoneMidground.GLSL}${OzoneMidground.MIRROR}
// The TRUE ground under a point: bilinear in the surface grid (a float texture, read texel by texel).
float groundAt(vec2 p){ivec2 sz=textureSize(uH,0);vec2 g=clamp((p/uExtent+.5)*vec2(sz-1),vec2(0.),vec2(sz-1)-.001);ivec2 i=ivec2(floor(g));vec2 f=g-vec2(i);
 float a=texelFetch(uH,i,0).r,b=texelFetch(uH,i+ivec2(1,0),0).r,c=texelFetch(uH,i+ivec2(0,1),0).r,d=texelFetch(uH,i+ivec2(1,1),0).r;return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float rip(vec2 p,float t){return groundNoise(p*.55+vec2(t*.21,t*.13))*.55+groundNoise(p*1.9-vec2(t*.33,-t*.27))*.3+groundNoise(p*5.1+vec2(-t*.5,t*.4))*.15;}
void main(){
  float depth=vLevel-groundAt(vWorld.xz);if(depth<=0.||vMask<.5)discard;
  float edgeM=smoothstep(.5,.62,vMask); // a soft rim where the water ends on the mask rather than on rising ground
  vec3 V=normalize(uCamera-vWorld),L=normalize(uSunDir);float dist=length(vWorld-uCamera);
  vec2 p=vWorld.xz;float e=.3,calm=vKind>1.5&&vKind<2.5?.45:1.,r0=rip(p,uTime),rx=rip(p+vec2(e,0.),uTime),rz=rip(p+vec2(0.,e),uTime);
  float chop=calm*(1.-.85*smoothstep(40.,260.,dist))*(.35+1.1*smoothstep(.3,.7,groundNoise(p*.021+vec2(uTime*.012,uTime*.008))));vec3 n=normalize(vec3((r0-rx)*chop,1.,(r0-rz)*chop));
  float surf=0.;
  if(vSea>0.&&vKind<.5){
    vec2 q=p+uSeaOrigin;
    vec4 swell=oceanWave(vec3(q.x,0.,q.y),vec3(0.,1.,0.),depth,vSea,surf);
    n=normalize(n-swell.yzw*(1.-smoothstep(400.,1000.,dist)));
    surf*=.5+.5*groundNoise(q*.8+uSea.w*.29);
  }
  // Body colour by depth: clear and bed-coloured in the shallows, dark in the deep; shallow vegetated water is tea-brown.
  vec3 deep=vKind>1.5&&vKind<2.5?vec3(.07,.07,.035):vec3(.025,.085,.11),shallow=vKind>1.5&&vKind<2.5?vec3(.20,.19,.10):vec3(.11,.25,.24);
  if(vKind>2.5){deep=vec3(.06,.08,.07);shallow=vec3(.24,.24,.18);} // flood water: silty
  float dk=1.-exp(-depth*1.6);vec3 body=mix(shallow,deep,dk);
  // Clear water (4.1) takes the planet's rule (planetview.js wExt): the light going down to the bed and back up loses each of its
  // colours at its own rate, red first. Shallows are then the bed seen through turquoise and the deep is blue, where one rate
  // for all three had every pond black beyond two metres.
  if(vKind<1.5){vec3 T=exp(-vec3(.30,.065,.04)*depth*2.);body=mix(vec3(.035,.17,.25),vec3(.47,.44,.33),T);}
  float sh=sunShadow(vWorld,.0012),d=max(dot(n,L),0.);vec3 c=body*(.55+.45*d*uSunPower*mix(.3,1.,sh));
  // The wind touches still water in patches (cat's paws): ruffled here, glassy there. And what stands over the water is
  // reflected in it, in place of the sky: the reflected ray followed across the picture drawn so far (as on the planet).
  vec3 refl=uSky;
  if(uScnP.z>.5){vec3 rr=reflect(-V,normalize(mix(vec3(0.,1.,0.),n,.3)));rr=normalize(rr+vec3(0.,1.,0.)*max(0.,.03-rr.y));vec2 huv;
    float k=mgMirror(uScnD,uProjection*uView,uScnP.xy,vWorld,rr,dist,gl_FragCoord.xy,huv);if(k>0.)refl=mix(refl,texture(uScn,huv).rgb,k*.92);}
  float fres=.04+.96*pow(1.-max(dot(V,n),0.),5.);c=mix(c,refl,clamp(fres,0.,.8));
  c+=vec3(1.,.93,.78)*pow(max(dot(reflect(-L,n),V),0.),160.)*(1.1+1.6*uHdr*(1.-smoothstep(8.,45.,dist)))*sh*uSunPower; // brighter than white only near by: far off a ripple is smaller than a pixel, and a glint that bright there sparkles
  // Duckweed and floating leaves on shallow vegetated water.
  if(vKind>1.5&&vKind<2.5){float dw=smoothstep(.55,.7,groundNoise(p*.6+3.1)*.7+groundNoise(p*3.7)*.4);c=mix(c,vec3(.24,.36,.10)*(.6+.5*d),dw*.8);}
  if(uSnow>0.){ // ice: grey, cloudy, with old snow blown across it
    float ic=uSnow*smoothstep(.0,.05,depth),sw=smoothstep(.42,.7,groundNoise(p*.09)*.65+groundNoise(p*.7)*.35);
    vec3 ice=mix(vec3(.34,.43,.47),vec3(.52,.60,.63),groundNoise(p*.35));ice=mix(ice,vec3(.80,.84,.90),sw*.85)*(.42+.62*L.y*uSunPower*mix(.4,1.,sh));
    c=mix(c,mix(ice,uSky,fres*.35*(1.-sw)),ic);dk=mix(dk,1.,ic);}
  // Clear at the edge, opaque in the deep; a thin bright line where the water meets the shore.
  float a=clamp(.18+dk*1.1+fres*.4,0.,.96)*mix(.45,1.,edgeM);c=mix(c,vec3(.85,.88,.84),max(1.-smoothstep(.0,.07,depth),1.-edgeM)*.3*(1.-smoothstep(20.,90.,dist)));
  c=mix(c,vec3(.85,.92,.94)*clamp(.18+uSunPower,.18,1.1),surf);
  frag=vec4(addFog(c),max(a,surf*.94));}`;
  const program = makeProgram(waterV, waterF);
  function uploadHeights() {
    const g = surfaceGrid(); if (WATER.htex) gl.deleteTexture(WATER.htex);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, g.w, g.h, 0, gl.RED, gl.FLOAT, g.values instanceof Float32Array ? g.values : Float32Array.from(g.values));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    WATER.htex = t;
  }
  function rebuildMesh() {
    if (WATER.mesh) { gl.deleteVertexArray(WATER.mesh.vao); gl.deleteBuffer(WATER.mesh.vb); gl.deleteBuffer(WATER.mesh.ib); WATER.mesh = null; }
    const n = WATER.n, L = WATER.level; if (!L) return; const v = new Float32Array(n * n * 8), idx = [], M = WATER.mask;
    const world = S.proc, sea = world?.salt && Number.isFinite(world.level) ? world.level : null;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, x = (i / (n - 1) - 0.5) * S.width, z = (j / (n - 1) - 0.5) * S.depth, lv = L[k], has = !Number.isNaN(lv);
      // Mapped water sits 3 cm above the median filled level. Exclude
      // painted water, flood overlays, lake basins and river channels.
      const ocean = has && sea != null && WATER.kind[k] === 0 && Math.abs(lv-sea-.03) < .01 &&
        (world.waters?.marine?.(x,z) ?? true);
      const fetch = ocean ? (world.swell?.(x,z) ?? 1) : 0;
      v.set([x, has ? S.min + (lv - S.min) * S.ve : 0, z, has ? lv : -1e9, WATER.kind[k], M ? M[k] : 1, fetch, ocean ? lv - rawHeightAt(x,z) : 0], k * 8); }
    // A quad where all four corners have water and some corner lies under it (the rest of the laid-past margin is dropped).
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if (Number.isNaN(L[a]) || Number.isNaN(L[b]) || Number.isNaN(L[c]) || Number.isNaN(L[d])) continue; idx.push(a, c, b, b, c, d); }
    if (!idx.length) return;
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    for (const [nm, c, o] of [['aPos', 3, 0], ['aLevel', 1, 12], ['aKind', 1, 16], ['aMask', 1, 20], ['aSea', 2, 24]]) { const loc = gl.getAttribLocation(program, nm); if (loc < 0) continue; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, c, gl.FLOAT, false, 32, o); }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); gl.bindVertexArray(null);
    WATER.mesh = { vao, vb, ib, count: idx.length };
  }
  // The surface changed (terrain loaded, carved, dug, re-exaggerated, re-modelled): heights, levels and the mesh again.
  window.waterSurfaceChanged = function () { uploadHeights(); rebuildLevels(); rebuildMesh(); floodPanel(); };
  window.drawWater = function (proj, view, time) {
    const m = WATER.mesh; if (!m || S.bare) return;
    commonUniforms(program, proj, view, time); const fc = getFogColor(); uniform3(program, 'uSky', [fc[0] * 0.62 + 0.08, fc[1] * 0.72 + 0.1, fc[2] * 0.8 + 0.16]);
    const A = window.AtmosphereStudio?.current();
    gl.uniform4fv(gl.getUniformLocation(program, 'uSea'), OzoneMarine.state(time, A?.cloudSpeed, A?.windDir));
    gl.uniform2fv(gl.getUniformLocation(program, 'uSeaOrigin'), S.proc?.seaOrigin || [0, 0]);
    gl.uniform2f(gl.getUniformLocation(program, 'uExtent'), S.width, S.depth);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, WATER.htex); gl.uniform1i(gl.getUniformLocation(program, 'uH'), 6);
    // The picture so far, to reflect (post.js). Without the frame pipeline, or in a view read against a legend: the sky alone.
    const mir = typeof POST !== 'undefined' && POST.mirror && WATER.mirror !== false ? POST.mirror() : null; if (mir) gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mir ? mir.tex : WATER.htex); gl.uniform1i(gl.getUniformLocation(program, 'uScn'), 7); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, mir ? mir.depth : WATER.htex); gl.uniform1i(gl.getUniformLocation(program, 'uScnD'), 8);
    gl.uniform4f(gl.getUniformLocation(program, 'uScnP'), proj[10], proj[14], mir ? 1 : 0, 0); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  };
  // The plan view: water in blue over the shaded relief.
  window.waterMiniOverlay = function (ctx, size) {
    const L = WATER.level; if (!L) return; const n = WATER.n, im = ctx.getImageData(0, 0, size, size);
    for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) { const x = (px / (size - 1) - 0.5) * S.width, z = (py / (size - 1) - 0.5) * S.depth, i = Math.round((px / (size - 1)) * (n - 1)), j = Math.round((py / (size - 1)) * (n - 1)), lv = L[j * n + i];
      if (!(lv > rawHeightAt(x, z)) || (WATER.mask && !WATER.mask[j * n + i])) continue; const o = (py * size + px) * 4, dk = clamp((lv - rawHeightAt(x, z)) / 2, 0, 1); im.data[o] = 40 - 20 * dk; im.data[o + 1] = 110 - 40 * dk; im.data[o + 2] = 175 - 30 * dk; }
    ctx.putImageData(im, 0, 0);
  };

  /* ---------------------------------------------------------------- flood control (Water tab) */
  const $w = (id) => document.getElementById(id);
  function floodPanel() {
    const sl = $w('floodLevel'); if (!sl) return; const lo = Math.floor(S.min * 10) / 10, hi = Math.ceil(S.max * 10) / 10;
    sl.min = String(lo); sl.max = String(hi); sl.step = String(Math.max(0.05, Math.round((hi - lo) / 400 * 100) / 100));
    if (!Number.isFinite(WATER.flood.level) || WATER.flood.level < lo || WATER.flood.level > hi) WATER.flood.level = lo + (hi - lo) * 0.15;
    sl.value = String(WATER.flood.level); setRangeBackground(sl); $w('floodValue').textContent = WATER.flood.level.toFixed(2) + ' m';
    const st = WATER.stats; $w('floodStats').textContent = (WATER.flood.on ? 'Flooded to ' + WATER.flood.level.toFixed(2) + ' m. ' : '') + (st.cells ? `Standing water covers ${st.areaHa >= 1 ? st.areaHa.toFixed(1) + ' ha' : Math.round(st.areaHa * 1e4) + ' m²'} (${(st.share * 100).toFixed(1)}% of the square)` : 'No standing water.') + (WATER.ponds.length ? ` · ${WATER.ponds.length} painted pond${WATER.ponds.length > 1 ? 's' : ''}` : '');
  }
  let regrowTimer = null;
  function floodChanged(regrow) {
    rebuildLevels(); rebuildMesh(); floodPanel(); buildMiniBackground();
    clearTimeout(regrowTimer); if (regrow) regrowTimer = setTimeout(() => { buildForest(); SHADOW.dirty = true; }, 350);
  }
  $w('floodToggle')?.addEventListener('change', (e) => { WATER.flood.on = e.target.checked; floodChanged(true); showToast(WATER.flood.on ? `Flooded to ${WATER.flood.level.toFixed(2)} m · vegetation keeps out of the water` : 'Flood drained'); });
  $w('floodLevel')?.addEventListener('input', (e) => { WATER.flood.level = +e.target.value; setRangeBackground(e.target); $w('floodValue').textContent = WATER.flood.level.toFixed(2) + ' m'; if (WATER.flood.on) floodChanged(false); });
  $w('floodLevel')?.addEventListener('change', () => { if (WATER.flood.on) floodChanged(true); });
  if (window.TerrainExplorer) window.TerrainExplorer.water = { state: WATER, flood: (level) => { WATER.flood.on = level != null; if (level != null) WATER.flood.level = level; const t = $w('floodToggle'); if (t) t.checked = WATER.flood.on; floodChanged(true); }, depthAt: (x, z) => waterDepthAt(x, z) };
  // The terrain that was built before this script ran.
  if (typeof S !== 'undefined' && S.heights) { if (typeof PAINT !== 'undefined' && PAINT.cells) rebuildPonds(); if (S.ponded) { createTerrainMesh(); } else waterSurfaceChanged(); }
})();
