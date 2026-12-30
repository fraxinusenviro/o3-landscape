/* OZONE — the Water Lab's pane (classic script after design-studios.js; shares the explorer's globals).
 *
 * The arithmetic is waterlab.js (OzoneWaterLab). This file is the pane of the Studio's editor where a recipe is made and
 * looked at — the kind of waterbody, its presets, its profile and its two populations of rock, a 3D specimen drawn in a
 * canvas of its own, the recipe saved and opened as a file, the specimen exported as a GLB — and the two places a recipe
 * is put to work:
 *
 *   THE SCENE   waterLabScene(), asked by the explorer each time it lays the scene's stones (app.js buildForest): the
 *               rocks of the recipes in use, on the square's channels (rivers, streams, estuaries) and round its standing
 *               water and its coast (lakes, ponds, wetlands, beaches, rocky shores).
 *   THE GLOBE   planetview.js asks OzoneWaterLab.site() for each place of a planet, of the same recipes.
 *
 * The recipes in use are kept in this browser (ozone.waterlab) and are the same for the globe and for every square, so
 * a shore looks the same from orbit, on the ground and in the square landed from it.
 */
(function () {
  const WL = window.OzoneWaterLab; if (!WL) { console.warn('[waterlab] engine missing'); return; }
  const OS = window.OzoneStudio && window.OzoneStudio.addPane ? window.OzoneStudio : null, STORE = 'ozone.waterlab';
  const make = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cl = (v, a, b) => Math.min(b, Math.max(a, v)), lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  const toast = (m) => { if (typeof showToast === 'function') showToast(m); };

  /* ================================================================ what is kept */
  // kind: the kind shown; params: each kind's recipe as last left; preset: the preset each kind's recipe still is ('' once changed).
  const ST = { open: false, kind: 'river', params: {}, preset: {}, waterOn: true, view: 'reach', scene: null };
  (function load() {
    let o = null; try { o = JSON.parse(lsGet(STORE) || 'null'); } catch (e) { /* not there */ }
    for (const k of WL.KIND_IDS) { ST.params[k] = WL.normalize(k, o && o.params && o.params[k]); ST.preset[k] = o && o.params && o.params[k] ? (o.preset && o.preset[k]) || '' : WL.KINDS[k].presets[0][0]; }
    if (o && WL.KINDS[o.kind]) ST.kind = o.kind; if (o && o.waterOn === false) ST.waterOn = false; WL.setUsed(o && o.used);
  })();
  const keep = () => lsSet(STORE, JSON.stringify({ kind: ST.kind, params: ST.params, preset: ST.preset, waterOn: ST.waterOn, used: WL.used() }));
  const P = () => ST.params[ST.kind], K = () => WL.KINDS[ST.kind];

  /* ================================================================ the pane */
  const svgI = (p, s = 16) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const panel = make('div', 'ew-panel wc-panel wl-panel' + (OS ? ' wc-docked' : ' panel')); panel.id = 'waterlabPanel'; panel.hidden = true; panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Water Lab');
  panel.innerHTML = `<div class="ew-head"><b>${svgI('<path d="M3 15c3-3 6 3 9 0s6 3 9 0"/><path d="M6 9l3-4 3 4M14 10l2-3 2 3"/>')} <span>WATER LAB</span></b><span class="ds-sp"></span><button type="button" class="ew-ic" data-act="close" title="Close" aria-label="Close the Water Lab">${svgI('<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>
<div class="wc-body ew-body wl-body">
<div class="wl-kinds" role="radiogroup" aria-label="Kind of waterbody"></div>
<p class="ew-note wl-blurb"></p>
<div class="wl-stage"><canvas class="wl-canvas" tabindex="0" aria-label="Interactive 3D specimen of the waterbody"></canvas>
<div class="wl-views" role="group" aria-label="Camera views"><button type="button" data-view="reach" aria-pressed="true">Reach</button><button type="button" data-view="close">Close-up</button><button type="button" data-view="plan">Plan</button></div>
<div class="wl-legend"><span><i style="background:#bda486"></i><span data-l="bed">Bed</span> <b data-n="bed">0</b></span><span><i style="background:#829b85"></i><span data-l="bank">Bank</span> <b data-n="bank">0</b></span><span data-n="metric"></span></div>
<div class="wl-fault" hidden role="alert"></div></div>
<div class="wl-bar"><span>Drag to orbit · scroll or pinch to zoom</span><label><input type="checkbox" data-act="water" /> Show water</label></div>
<div class="wl-presets" role="group" aria-label="Presets"></div>
<div class="wl-acts"><button type="button" class="ew-btn" data-act="save" title="Download this recipe as a file">Save recipe</button><button type="button" class="ew-btn" data-act="load" title="Open a saved recipe (a Water Lab or a River Rock Lab file)">Load recipe</button><button type="button" class="ew-btn pri" data-act="glb" title="Download the specimen as a GLB: dry ground and rocks">Export GLB</button><input type="file" accept=".json,application/json" hidden /></div>
<details open data-sec="profile"><summary>Profile</summary><svg class="wl-profile" viewBox="0 0 290 70" role="img" aria-label="Schematic cross-section"></svg><div data-f="profile"></div></details>
<details open data-sec="bed"><summary data-l="bedS">Bed rocks</summary><div data-f="bed"></div></details>
<details open data-sec="bank"><summary data-l="bankS">Bank rocks</summary><div data-f="bank"></div></details>
<details data-sec="misc"><summary>Seed and surface</summary><div data-f="misc"></div><p class="ew-note">The same settings and seed always give the same piece. The water is a drawn surface, not a flow or a tide worked out. The GLB holds the dry ground and the rocks; their finish is baked to vertex colour.</p></details>
<details open data-sec="use"><summary>In the scene and on the planet</summary><div class="wl-use"></div></details>
</div>`;
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart', 'keydown']) panel.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  if (OS) OS.addPane('waterlab', 'Water Lab', panel, () => ({ title: 'Water Lab', sub: K().label + ' · rock, profile and water to a recipe', icon: 'water' })); else (document.getElementById('stuView') || document.getElementById('app') || document.body).append(panel);
  const q = (s) => panel.querySelector(s), canvas = q('.wl-canvas'), fault = q('.wl-fault'), fileIn = q('input[type=file]');
  const fail = (m) => { fault.hidden = !m; fault.textContent = m || ''; };

  // The kinds, by family.
  q('.wl-kinds').innerHTML = Object.entries(WL.FAMILIES).map(([f, name]) => `<div class="wl-fam"><small>${esc(name)}</small>${WL.KIND_IDS.filter((k) => WL.KINDS[k].family === f).map((k) => `<button type="button" role="radio" data-kind="${k}" title="${esc(WL.KINDS[k].blurb)}">${esc(WL.KINDS[k].label)}</button>`).join('')}</div>`).join('');
  // The fields: a slider with its value, a list, or the seed's number.
  const fields = {}, SECT = { profile: ['width', 'depth', 'bend', 'slope', 'water'], bed: ['bedSize', 'bedSpread', 'bedD', 'bedShape', 'bedType', 'bedFinish'], bank: ['bankSize', 'bankSpread', 'bankD', 'bankShape', 'bankType', 'bankFinish'], misc: ['grain', 'seed'] };
  const NAMES = { bedSize: 'Typical diameter', bankSize: 'Typical diameter', bedSpread: 'Size variation', bankSpread: 'Size variation', bedD: 'Rock density', bankD: 'Rock density', bedShape: 'Shape', bankShape: 'Shape', bedType: 'Rock type', bankType: 'Rock type', bedFinish: 'Texture', bankFinish: 'Texture', grain: 'Surface detail', seed: 'Seed' };
  for (const [sec, keys] of Object.entries(SECT)) for (const k of keys) {
    const F = WL.FIELDS[k], list = typeof F[0] === 'string', row = make('div', 'wl-row'), lab = make('label'), inp = document.createElement(list ? 'select' : 'input'); inp.id = 'wl_' + k; lab.htmlFor = inp.id; lab.textContent = NAMES[k] || k; row.append(lab); let out = null;
    if (list) { for (const v of F) inp.add(new Option(v)); row.append(inp); } else { inp.type = k === 'seed' ? 'number' : 'range'; inp.min = F[0]; inp.max = F[1]; inp.step = F[2]; if (inp.type === 'range') { out = make('output'); out.htmlFor = inp.id; row.append(out); } row.append(inp); }
    fields[k] = { inp, out, lab, F, list }; q(`[data-f=${sec}]`).append(row);
    inp.addEventListener(inp.type === 'number' ? 'change' : 'input', () => { P()[k] = list ? inp.value : cl(Number(inp.value) || 0, F[0], F[1]); ST.preset[ST.kind] = ''; keep(); sync(); schedule(); });
  }

  /* ================================================================ drawn: the specimen (a context of its own) */
  const VS = `#version 300 es
precision highp float;
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 c;layout(location=3)in vec3 m;
${OzoneMarine.GLSL}
uniform float motion;uniform mat4 vp;out vec3 P,N,C,M;
void main(){P=p;N=n;C=c;M=m;
 if(m.x>6.5&&abs(motion-2.)<.5){
   float foam;vec3 drift;
   P.y+=oceanSurface(vec3(p.x,0.,p.z),vec3(0.,1.,0.),m.z,1.,foam,drift).x;P+=drift;
 }
 gl_Position=vp*vec4(P,1.);}`;
  // M.x: 0..4 a rock's finish (water-worn, coarse grain, stratified, moss and lichen, tide-stained), 6 ground, 7 water.
  // M.y: metres above the water there (for water: how near its edge, 0..1). M.z: 1 on the bank, local depth for marine water.
  // motion: 0 running, 1 still, 2 breaking on a shore (the land toward -x), 3 tidal.
  const FS = `#version 300 es
precision highp float;
${OzoneMarine.GLSL}
in vec3 P,N,C,M;uniform vec3 eye,tone0,tone1;uniform float time,detail,motion,wet,far;out vec4 frag;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 vec3 en=normalize(eye-P),sun=normalize(vec3(-.55,.78,.39));
 float fog=smoothstep(60.*far,170.*far,length(eye-P));
 if(M.x>6.5){
  vec2 q=P.xz;float ph,w,seams;vec3 nw;
  if(motion<.5){ph=q.y*1.65-time*2.2+sin(q.x*2.2+q.y*.35)*.9;w=sin(ph)+.48*sin(q.x*5.4+q.y*2.1-time*3.3)+.23*sin(q.y*7.1-q.x*2.2-time*5.4);nw=normalize(vec3(.055*sin(ph+q.x),1.,.097*w));
   seams=smoothstep(.91,.996,M.y)*smoothstep(.08,.65,.5+.5*sin(q.y*5.8-time*1.1+q.x*3.6));}
  else if(motion<1.5){ph=q.y*.8+q.x*.5-time*.45+sin(q.x*.7-q.y*.4)*.8;w=.5*sin(ph)+.3*sin(q.x*3.1-q.y*2.3+time*.7)+.16*sin(q.y*6.3+q.x*4.1-time*1.1);nw=normalize(vec3(.03*sin(ph+q.x),1.,.04*w));seams=smoothstep(.93,.999,M.y)*.25;}
  else if(motion<2.5){
   float foam;
   vec4 wave=oceanWave(vec3(P.x,0.,P.z),vec3(0.,1.,0.),M.z,1.,foam);
   vec2 flow=q+vec2(time*.55,-time*.16);
   float ripple=noise(vec3(flow*vec2(1.9,4.1),time*.72))-.5;
   float crossSea=noise(vec3(flow.yx*vec2(1.8,3.5)+ripple,7.+time*.41))-.5;
   w=wave.x;nw=normalize(vec3(.14*ripple,1.,.19*crossSea)-wave.yzw);
   float lace=noise(vec3(q*3.2,time*.6))+.4*noise(vec3(q*9.6,time));
   seams=foam*smoothstep(.26,.85,lace)*3.5;}
  else{ph=q.y*.9-time*.7+sin(q.x*1.2+q.y*.3)*.9;w=.6*sin(ph)+.3*sin(q.x*3.4+q.y*1.6-time*1.2)+.15*sin(q.y*5.1-q.x*2.-time*1.9);nw=normalize(vec3(.04*sin(ph+q.x),1.,.06*w));seams=smoothstep(.93,.997,M.y)*.5*smoothstep(.2,.7,.5+.5*sin(q.y*3.1-time*.5+q.x*2.6));}
  float fres=pow(1.-max(.0,dot(en,nw)),3.6),gleam=pow(max(0.,dot(nw,normalize(sun+en))),50.);
  vec3 rgb=mix(tone0,tone1,fres*.82)+gleam*.28+seams*.14+max(0.,w)*.022;
  float alpha=.29+.37*fres+seams*.11+(motion>.5&&motion<1.5?.12:0.);
  if(abs(motion-2.)<.5){
   float deep=1.-exp(-M.z*.44);
   rgb=mix(rgb,vec3(.045,.19,.24),deep*.74*(1.-fres));
   rgb=mix(rgb,vec3(.91,.97,.94),smoothstep(.38,3.4,seams));
   alpha+=.56*deep;
  }
  frag=vec4(mix(rgb,vec3(.30,.42,.45),fog*.55),clamp(alpha,0.,.96));return;}
 vec3 nm=normalize(N);float f=length(fwidth(P)),s=noise(P*3.1),micro=noise(P*43.)-.5;
 float grain=(noise(P*19.)-.5)*(1.-smoothstep(.05,.2,f));
 float line=noise(vec3(P.x*.47,P.y*20.+P.z*.44,P.z*.64));
 float variation=(s-.5)*.21+detail*(grain*.21+micro*.09*(1.-smoothstep(.02,.085,f)));
 bool rock=M.x<5.;
 if(rock&&M.x>1.5&&M.x<2.5)variation+=detail*(line-.5)*.35;
 vec3 co=C*(1.+variation);
 if(rock&&M.x>2.5&&M.x<3.5){float moss=smoothstep(.48,.73,noise(P*2.8)+max(nm.y,0.)*.125)*smoothstep(-.05,.25,M.y+(1.-wet)*9.);co=mix(co,vec3(.29,.34,.16),moss*.73);}
 if(rock&&M.x>3.5){ // between the tides: a dark band, weed below it, barnacles at its top
  float band=1.-smoothstep(.25,.75,M.y+.25*(noise(P*1.7)-.5));co=mix(co,co*vec3(.42,.44,.40),band*.8);
  float weed=(1.-smoothstep(-.1,.2,M.y))*smoothstep(.35,.7,noise(P*4.1));co=mix(co,vec3(.20,.25,.11),weed*.7);
  float barn=smoothstep(.2,.45,M.y)*(1.-smoothstep(.55,.9,M.y))*step(.72,noise(P*31.));co=mix(co,vec3(.78,.76,.70),barn*.55);}
 // Wet where the water has just been: darker, glossier.
 float damp=wet*(1.-smoothstep(-.02,.16,M.y));co*=1.-.34*damp;
 float light=.54+.47*max(0.,dot(nm,sun))+.09*nm.y;
 float gloss=rock&&M.x<.5?1.:damp;
 float spec=pow(max(0.,dot(nm,normalize(en+sun))),mix(12.,32.,gloss))*mix(.035,.17,gloss);
 vec3 col=co*light+spec*vec3(1.,.95,.83);
 frag=vec4(mix(col,vec3(.30,.42,.45),fog*.52),1.);
}`;
  let gl = null, prog = null, U = {}, parts = [], built = null, timer = 0, dirty = true, lost = false;
  function glInit() {
    if (gl || lost) return !!gl; gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) { fail('The specimen needs WebGL2, which this browser does not give a second canvas.'); lost = true; return false; }
    try { const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog)); }
    catch (e) { fail(e.message); gl = null; lost = true; return false; }
    for (const n of ['vp', 'eye', 'tone0', 'tone1', 'time', 'detail', 'motion', 'wet', 'far', 'uSea']) U[n] = gl.getUniformLocation(prog, n);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; gl = null; parts = []; fail('The 3D graphics context was lost. Close and open the Water Lab to restore the specimen.'); });
    return true;
  }
  function buffer(data) {
    const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12); } gl.bindVertexArray(null); return { v, b, count: data.length / 12 };
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(rebuild, 70); };
  function rebuild() {
    clearTimeout(timer); timer = 0; built = WL.build(ST.kind, P());
    q('[data-n=bed]').textContent = built.counts.bed.toLocaleString(); q('[data-n=bank]').textContent = built.counts.bank.toLocaleString();
    q('[data-n=metric]').textContent = `${built.length} m × ${built.B * 2} m` + (built.capped ? ' · rock cap active' : '');
    profileSvg(); if (!ST.open || !glInit()) return; for (const p of parts) { gl.deleteVertexArray(p.v); gl.deleteBuffer(p.b); }
    parts = [built.parts.terrain, built.parts.bed, built.parts.bank, built.parts.water].map(buffer); dirty = true; kick();
  }
  // The camera: round a point, as the prototype's; its views scale with the specimen's width.
  const VIEWS = { reach: { az: .63, el: .57, d: 78, t: [0, .45, 0] }, close: { az: .92, el: .31, d: 10, t: [2, .69, 6.5] }, plan: { az: 0, el: 1.565, d: 112, t: [0, .3, 0] } };
  let cam = { ...VIEWS.reach }; const pointers = new Map();
  function closeTarget() { // beside the water's edge, where bed and bank meet
    const S = built && built.shape; if (!S) return [2, .69, 6.5]; const z = 6.5; let x = 2; if (S.form === 'channel') x = S.edge.center(z) + S.edge.wid(z); else if (S.form === 'shore') x = S.edge.sx(z); else x = S.edge.rad(0.6) * Math.cos(0.6);
    return [x, S.level(z) + .2, S.form === 'basin' ? S.edge.rad(0.6) * Math.sin(0.6) * S.edge.el : z];
  }
  function setView(v) { const k = built ? built.B / 13 : 1; cam = { ...VIEWS[v], t: v === 'close' ? closeTarget() : VIEWS[v].t.slice() }; if (v !== 'close') cam.d *= k; if (v === 'close' && built && built.shape.form === 'shore') cam.az = -.92; ST.view = v; for (const b of panel.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === v); dirty = true; }
  const custom = () => { ST.view = ''; for (const b of panel.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', 'false'); dirty = true; };
  const zoom = (f) => { cam.d = cl(cam.d * f, 2.3, 330); custom(); };
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(cl(e.deltaY, -250, 250) * .0018)); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); });
  canvas.addEventListener('pointermove', (e) => { if (!pointers.has(e.pointerId)) return; const prev = pointers.get(e.pointerId), now = [e.clientX, e.clientY];
    if (pointers.size === 2) { const other = [...pointers].find(([k]) => k !== e.pointerId)[1], dp = Math.hypot(prev[0] - other[0], prev[1] - other[1]), dn = Math.hypot(now[0] - other[0], now[1] - other[1]); if (dp > 5 && dn > 5) zoom(dp / dn); }
    else { cam.az -= (now[0] - prev[0]) * .007; cam.el = cl(cam.el + (now[1] - prev[1]) * .007, .10, 1.565); custom(); } pointers.set(e.pointerId, now); });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener('keydown', (e) => { if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', '+', '-', '='].includes(e.key)) return; e.preventDefault();
    if (e.key === 'ArrowLeft') cam.az += .13; if (e.key === 'ArrowRight') cam.az -= .13; if (e.key === 'ArrowUp') cam.el = cl(cam.el + .10, .10, 1.565); if (e.key === 'ArrowDown') cam.el = cl(cam.el - .10, .10, 1.565);
    if (['+', '='].includes(e.key)) zoom(.88); if (e.key === '-') zoom(1.14); custom(); });
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function matrix(eye, t, aspect, far) {
    const z = unit(sub(eye, t)), x = unit(cross([0, 1, 0], z)), y = cross(z, x), g = 1 / Math.tan(.47 / 2), n = .07, f = far;
    const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1], proj = [g / aspect, 0, 0, 0, 0, g, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0], out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += proj[k * 4 + r] * view[c * 4 + k]; return out;
  }
  const MOTION = { flow: 0, still: 1, swash: 2, tide: 3 };
  let raf = 0, frames = 0;
  function render(t) {
    raf = 0; if (!ST.open || panel.hidden || !gl || !parts.length) return; raf = requestAnimationFrame(render);
    const r = canvas.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; const px = Math.min(1.65, window.devicePixelRatio || 1), w = Math.max(2, Math.round(r.width * px)), h = Math.max(2, Math.round(r.height * px));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; dirty = true; }
    if (!dirty && !ST.waterOn) return; dirty = false; frames++;
    gl.viewport(0, 0, w, h); gl.clearColor(.102, .155, .18, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(prog);
    const dd = cam.d * Math.max(1, 1.05 * h / w), eye = [cam.t[0] + dd * Math.cos(cam.el) * Math.sin(cam.az), cam.t[1] + dd * Math.sin(cam.el), cam.t[2] + dd * Math.cos(cam.el) * Math.cos(cam.az)], far = Math.max(1, built.B / 13), k = K();
    gl.uniformMatrix4fv(U.vp, false, matrix(eye, cam.t, w / h, 210 * far + dd)); gl.uniform3fv(U.eye, eye); gl.uniform1f(U.time, t * .001); gl.uniform1f(U.detail, P().grain); gl.uniform1f(U.far, far * Math.max(1, dd / 80));
    gl.uniform4fv(U.uSea, OzoneMarine.state(t*.001, 14, 90));
    gl.uniform3fv(U.tone0, k.tone[0]); gl.uniform3fv(U.tone1, k.tone[1]); gl.uniform1f(U.motion, MOTION[k.motion] || 0); gl.uniform1f(U.wet, ST.waterOn ? 1 : 0);
    for (let i = 0; i < (ST.waterOn ? 4 : 3); i++) { const p = parts[i]; if (!p.count) continue; gl.bindVertexArray(p.v); if (i === 3) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); } gl.drawArrays(gl.TRIANGLES, 0, p.count); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  const kick = () => { if (!raf && ST.open) raf = requestAnimationFrame(render); };

  /* ================================================================ the pane's state shown */
  function profileSvg() {
    const S = built && built.shape; if (!S) return; const B = S.B, n = 96, z = 0, pts = []; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= n; i++) { const x = -B + 2 * B * i / n, y = S.floor(x, z); pts.push([x, y]); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const lv = S.level(z); lo = Math.min(lo, lv) - .25; hi = Math.max(hi, lv) + .25; const sx = (x) => 10 + (x + B) / (2 * B) * 270, sy = (y) => 60 - (y - lo) / Math.max(.6, hi - lo) * 50;
    const ground = 'M 10 68 ' + pts.map((p) => `L ${sx(p[0]).toFixed(1)} ${sy(p[1]).toFixed(1)}`).join(' ') + ' L 280 68 Z';
    let water = ''; if (ST.waterOn) { let run = null; const segs = []; for (const p of pts) { if (p[1] < lv) { if (!run) run = []; run.push(p); } else if (run) { segs.push(run); run = null; } } if (run) segs.push(run);
      water = segs.map((sg) => `<path d="M ${sx(sg[0][0]).toFixed(1)} ${sy(lv).toFixed(1)} ` + sg.map((p) => `L ${sx(p[0]).toFixed(1)} ${sy(p[1]).toFixed(1)}`).join(' ') + ` L ${sx(sg[sg.length - 1][0]).toFixed(1)} ${sy(lv).toFixed(1)} Z" fill="#3b797b" stroke="#76b9b3"/>`).join(''); }
    q('.wl-profile').innerHTML = water + `<path d="${ground}" fill="#39453f" stroke="#70877e"/>`;
  }
  function useUi() {
    const k = ST.kind, on = WL.inUse(k), usedKinds = WL.KIND_IDS.filter((x) => WL.inUse(x)), same = on && JSON.stringify(on) === JSON.stringify(WL.normalize(k, P())), sc = ST.scene;
    const laid = sc && (sc.drawn || sc.asked) ? `<p class="ew-note">In this scene: <b>${sc.drawn.toLocaleString()}</b> recipe stones laid${sc.asked > sc.drawn ? ` of ${sc.asked.toLocaleString()} asked for (held to the scene's budget; the smallest are left to the terrain's own surface)` : ''}${Object.keys(sc.kinds).length ? ' — ' + Object.entries(sc.kinds).map(([x, c]) => `${WL.KINDS[x].label.toLowerCase()} ${c.toLocaleString()}`).join(', ') : ''}.</p>` : usedKinds.length ? '<p class="ew-note">No water of a kind in use is in this scene yet.</p>' : '';
    q('.wl-use').innerHTML = `<p class="ew-note">A recipe <b>in use</b> gives its rocks to every ${esc(K().label.toLowerCase())} in the scene, on the planet and in squares landed from it. A kind with none keeps the engine's own stones.</p>
<div class="wl-acts"><button type="button" class="ew-btn pri" data-act="use"${same ? ' disabled' : ''}>${on ? (same ? 'In use' : 'Update the recipe in use') : 'Use for every ' + esc(K().label.toLowerCase())}</button><button type="button" class="ew-btn" data-act="unuse"${on ? '' : ' disabled'}>Stop using</button></div>
<div class="wl-acts"><button type="button" class="ew-btn" data-act="useall" title="Put every kind's recipe, as it stands in this lab, in use">Use all eight kinds</button><button type="button" class="ew-btn" data-act="unuseall"${usedKinds.length ? '' : ' disabled'}>Stop using all</button></div>
<p class="ew-note wl-used">${usedKinds.length ? 'In use: ' + usedKinds.map((x) => `<b>${esc(WL.KINDS[x].label)}</b>`).join(' · ') : 'No recipe is in use.'}</p>${laid}`;
  }
  function sync() {
    const k = K(), p = P();
    for (const b of panel.querySelectorAll('[data-kind]')) { const on = b.dataset.kind === ST.kind; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.classList.toggle('used', !!WL.inUse(b.dataset.kind)); }
    q('.wl-blurb').textContent = k.blurb;
    q('.wl-presets').innerHTML = k.presets.map(([id, name]) => `<button type="button" data-preset="${id}" aria-pressed="${ST.preset[ST.kind] === id}">${esc(name)}</button>`).join('');
    for (const [key, f] of Object.entries(fields)) { f.inp.value = p[key]; if (f.out) f.out.textContent = Number(p[key]).toFixed(f.F[2] < .1 ? 2 : 1) + (key === 'bankD' && k.form === 'basin' ? ' / m rim' : key === 'bankD' ? ' / m ' + (k.form === 'shore' ? 'shore' : 'bank') : f.F[3]); if (k.labels[key]) f.lab.textContent = k.labels[key]; }
    q('[data-l=bedS]').textContent = k.labels.bed; q('[data-l=bankS]').textContent = k.labels.bank; q('[data-l=bed]').textContent = k.labels.bed.replace(/ rocks$/, ''); q('[data-l=bank]').textContent = k.labels.bank.replace(/ rocks$/, '');
    q('[data-act=water]').checked = ST.waterOn; useUi(); if (OS && OS.editorHead && OS.pane && OS.pane() === 'waterlab') OS.editorHead();
  }
  function show() { sync(); rebuild(); setView(ST.view || 'reach'); kick(); }
  function setKind(k) { if (!WL.KINDS[k]) return; ST.kind = k; keep(); fail(''); sync(); rebuild(); setView('reach'); kick(); }

  /* ================================================================ files */
  function save(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500); }
  const saveRecipe = () => save(new Blob([JSON.stringify(WL.recipe(ST.kind, P(), ST.waterOn), null, 2)], { type: 'application/json' }), `${ST.kind}-recipe-${P().seed}.json`);
  const exportGlb = () => { if (timer || !built) rebuild(); save(new Blob([WL.glb(built)], { type: 'model/gltf-binary' }), `ozone-${ST.kind}-${P().seed}.glb`); };
  /** A recipe from a file's text: shown, and returned; a file that is not one says why. */
  function openRecipe(text) { const r = WL.parse(JSON.parse(text)); ST.kind = r.kind; ST.params[r.kind] = r.parameters; ST.preset[r.kind] = ''; ST.waterOn = r.waterVisible; keep(); fail(''); sync(); rebuild(); setView('reach'); return r; }
  fileIn.addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; try { if (f.size > 65536) throw new Error('Recipe is too large.'); openRecipe(await f.text()); } catch (err) { fail(err instanceof SyntaxError ? 'That file is not a recipe (it is not JSON).' : err.message); } finally { e.target.value = ''; } });

  /* ================================================================ in use: the scene and the globe */
  function changed(kinds) {
    keep(); sync(); window.dispatchEvent(new CustomEvent('ozone:waterlab', { detail: { kinds, used: WL.used() } }));
    // The scene's stones are laid with the forest: lay them again.
    if (typeof buildForest === 'function' && typeof S !== 'undefined' && S.heights) { try { if (typeof forestDebounce !== 'undefined') clearTimeout(forestDebounce); buildForest(); } catch (e) { console.warn('[waterlab] the scene could not be laid again', e); } useUi(); }
  }
  function useKind(k, on) { WL.use(k, on ? ST.params[k] : null); changed([k]); toast(on ? `${WL.KINDS[k].label}: this recipe is in use` : `${WL.KINDS[k].label}: the engine's own stones again`); }
  function useAll(on) { for (const k of WL.KIND_IDS) WL.use(k, on ? ST.params[k] : null); changed(WL.KIND_IDS.slice()); toast(on ? 'All eight kinds of water take their recipes' : 'No recipe is in use'); }

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !panel.contains(b)) return;
    if (b.dataset.kind) setKind(b.dataset.kind);
    else if (b.dataset.preset) { ST.params[ST.kind] = WL.defaults(ST.kind, b.dataset.preset); ST.preset[ST.kind] = b.dataset.preset; keep(); sync(); schedule(); }
    else if (b.dataset.view) setView(b.dataset.view);
    else if (b.dataset.act === 'close') toggle(false);
    else if (b.dataset.act === 'save') saveRecipe();
    else if (b.dataset.act === 'load') fileIn.click();
    else if (b.dataset.act === 'glb') exportGlb();
    else if (b.dataset.act === 'use') useKind(ST.kind, true);
    else if (b.dataset.act === 'unuse') useKind(ST.kind, false);
    else if (b.dataset.act === 'useall') useAll(true);
    else if (b.dataset.act === 'unuseall') useAll(false);
  });
  q('[data-act=water]').addEventListener('change', (e) => { ST.waterOn = e.target.checked; keep(); profileSvg(); dirty = true; kick(); });

  function toggle(on) {
    on = on == null ? !ST.open : !!on; if (on === ST.open) { if (on && OS) OS.showPane('waterlab', true); return; } ST.open = on;
    if (OS) OS.showPane('waterlab', on); else panel.hidden = !on;
    if (on) show(); else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (window.OzoneStudio && OzoneStudio.refresh) OzoneStudio.refresh();
  }
  // Shown again (the editor's own tabs hide and show panes): pick the drawing up where it was.
  new MutationObserver(() => { if (!panel.hidden && ST.open) { if (!parts.length) rebuild(); dirty = true; kick(); } }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });

  /* ================================================================ the scene's stones */
  const strSeed = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
  /** The stones of the recipes in use for the scene as it stands: { channel: [{ x, y, z, scale, yaw, shape, tone }] or null
   *  (null: the channels keep their own stones), still: [{ x, z, size, shape, sink, tone }] }, or null when no recipe is in use. */
  window.waterLabScene = function () {
    ST.scene = null; if (!WL.KIND_IDS.some((k) => WL.inUse(k)) || typeof S === 'undefined' || !S.heights) return null;
    const out = { channel: null, still: [] }, kinds = {}, seed = strSeed(String(S.source || '') + '|' + Math.round(S.width) + 'x' + Math.round(S.depth)), W = S.proc && S.proc.waters ? S.proc.waters : null, sea = S.proc && S.proc.salt && S.proc.level != null ? S.proc.level : null;
    const nodeOf = (x, z) => { const n = WATER.n; return cl(Math.round((z / S.depth + 0.5) * (n - 1)), 0, n - 1) * n + cl(Math.round((x / S.width + 0.5) * (n - 1)), 0, n - 1); };
    let asked = 0, drawn = 0; const add = (r) => { asked += r.asked; for (const k in r.kinds) { kinds[k] = (kinds[k] || 0) + r.kinds[k]; drawn += r.kinds[k]; } };
    try {
      if (typeof CHAN !== 'undefined' && CHAN.net && window.HRDEMChannel) {
        // A square of a planet asks the planet what the channel is (so it is the kind the globe shows); elsewhere a channel
        // is a stream or a river by its width, and an estuary where its bed lies at the sea's level.
        const kindOf = (st) => { if (W) { const f = W.facts(st.x, st.z); if (f.width > 0) return WL.classify({ water: 3, width: f.width, tidal: f.tidal }); } const bed = sea == null ? null : HRDEMChannel.profile(st, st.off || 0); return WL.classify({ water: 3, width: st.W, tidal: bed != null && bed < sea + 0.4 }); };
        const r = WL.channelStones(CHAN.net, HRDEMChannel.profile, { cap: 5000, kindOf }); if (r && r.rocks.length) { out.channel = r.rocks; add(r); } else if (r) add(r);
      }
      if (typeof WATER !== 'undefined' && WATER.level && typeof rawHeightAt === 'function') {
        const r = WL.rasterStones({ n: WATER.n, width: S.width, depth: S.depth, level: WATER.level, mask: WATER.mask, ground: rawHeightAt, salt: sea != null, seaLevel: sea || 0, seed, cap: 6000,
          // Painted shallow water (kind 2) is a wetland's; a planet's square asks the planet what its water is.
          facts: (C, x, z) => (WATER.kind && WATER.kind[nodeOf(x, z)] === 2 ? { wet: 1, depth: 0.4 } : null),
          kindAt: W ? (x, z, C) => { if (C.sea) return WL.classify({ water: 1, slope: W.coastSlope(x, z) }); const f = W.facts(x, z); return f.lake ? WL.classify({ water: 2, area: f.area, depth: f.depth, wet: f.wet }) : null; } : null });
        out.still = r.stones; add(r);
      }
    } catch (e) { console.warn('[waterlab] the scene\'s stones could not be laid', e); return null; }
    ST.scene = { asked, drawn, kinds }; if (ST.open) setTimeout(useUi, 0); return out;
  };

  window.WaterLab = { state: ST, toggle, open: () => toggle(true), close: () => toggle(false), kind: setKind, set: (o) => { Object.assign(P(), WL.normalize(ST.kind, { ...P(), ...o })); ST.preset[ST.kind] = ''; keep(); sync(); rebuild(); }, preset: (id) => { ST.params[ST.kind] = WL.defaults(ST.kind, id); ST.preset[ST.kind] = id; keep(); sync(); rebuild(); },
    recipe: () => WL.recipe(ST.kind, P(), ST.waterOn), openRecipe, glb: () => { if (timer || !built) rebuild(); return WL.glb(built); }, use: useKind, useAll, view: setView, built: () => built, frames: () => frames, canvas };
  sync();
})();
