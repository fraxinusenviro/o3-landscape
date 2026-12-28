/* PIGEON CITY — THE WORKSHOP (3.5): where whoever one plays and what one drives are changed (wardrobe.js, garage.js), seen from all sides as it is done.
 * One dialog, one picture (its own small WebGL, given back when it is shut: the city needs the room), and on the right what there is to choose.
 *   const W = PigeonWorkshop.create({ keep, people, rides })
 *   W.look(id), W.fit(id)            how that person, that vehicle has been changed; W.own() → { who, name }: whom one has made oneself
 *   W.person(q, done), W.vehicle(q, done)   the editor for one of them; done() once it is shut
 *   W.dress(q)                       → a promise of the figure to play as (citizens.js): the one in the file, or the guest, dressed
 *   W.face(canvas, q), W.pic(q)      the small picture for the lobby's card; a data address, or '' while nothing has been changed
 *   W.take(game), W.give(who, ride)  the changes that came with a saved game; what to put into one
 * Classic script (a browser's); what is pure is in the other two files. */
(function (root) {
  'use strict';
  const WD = root.PigeonWardrobe, GA = root.PigeonGarage, CZ = root.OzoneCitizens, PD = root.OzonePlanetDrive, S = 512, FUR = { 60: 1, 63: 2, 65: 2 }; // the ones with fur: some of it, or nothing else
  const VS = `#version 300 es
  precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 a;layout(location=2)in vec3 n;layout(location=3)in vec4 w;
  uniform mat4 uView;uniform vec3 uEye;uniform float uTurn,uTime;uniform int uKind;uniform vec3 uAt;out vec3 vN,vA,vP;out vec4 vW;`;
  const PERSON = VS + CZ.GLSL + `
  void main(){vec3 q=p,m=n;citizen(q,m,w.yz,-1.,.4,uTime);float c=cos(uTurn),s=sin(uTurn);q=vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c);vN=vec3(m.x*c+m.z*s,m.y,-m.x*s+m.z*c);vP=q;vA=a;vW=vec4(.2+w.w,14.+90.*w.w,.02+.4*w.w,0.);gl_Position=uView*vec4(q,1.);}`;
  const THING = VS + `
  void main(){vec3 q=p+uAt,m=n;float c=cos(uTurn),s=sin(uTurn);q=vec3(q.z*c+q.x*s,q.y,-q.z*s+q.x*c);vN=vec3(m.z*c+m.x*s,m.y,-m.z*s+m.x*c);vP=q;vA=a;vW=w;gl_Position=uView*vec4(q,1.);}`;
  const FS = `#version 300 es
  precision highp float;in vec3 vN,vA,vP;in vec4 vW;uniform vec3 uEye;uniform int uKind;uniform sampler2D uPic;out vec4 o;
  void main(){
    if(uKind==2){float d=length(vP.xz*vec2(1.,1.15))/max(.01,vA.x);o=vec4(0.,.03,.04,.55*(1.-smoothstep(.25,1.,d)));return;}
    vec3 n=normalize(vN),v=normalize(uEye-vP);if(uKind==1&&dot(n,v)<0.)n=-n;vec3 c=uKind==0?texture(uPic,vA.xy).rgb:vA;c=pow(c,vec3(2.2));
    vec3 L=normalize(vec3(.62,.75,.45)),H=normalize(L+v),r=reflect(-v,n);float k=max(0.,dot(n,L)),back=max(0.,dot(n,normalize(vec3(-.7,.25,-.6))));
    vec3 sky=mix(vec3(.10,.11,.12),vec3(.55,.66,.74),smoothstep(-.25,.55,r.y))+vec3(1.3)*smoothstep(.93,.99,dot(r,L));float f=.35+.65*pow(1.-max(0.,dot(n,v)),4.);
    vec3 q=c*(vec3(.30,.34,.38)*(.65+.35*n.y)+vec3(1.12,1.03,.9)*k+vec3(.25,.42,.5)*back)+vW.x*.4*pow(max(0.,dot(n,H)),max(4.,vW.y))*vec3(1.,.97,.9);
    q=mix(q,sky*mix(vec3(1.),c*2.2,step(.9,vW.z)*.6),vW.z*f)+c*vW.w;q=q/(q*.28+.86);o=vec4(pow(clamp(q,0.,1.),vec3(1./2.2)),1.);
  }`;

  /** The picture: one figure or one vehicle on a turntable. */
  function stage(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) throw Error('no WebGL2');
    const program = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); return { p, u: new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) }) }; };
    const A = program(PERSON, FS), B = program(THING, FS), meshes = []; let subject = null, tex = null, turn = .55, spin = 0, frame = 0, shut = false, t0 = performance.now(), last = 0;
    const mesh = (data, index) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 4, 9]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 52, o * 4); }); let e = null; if (index) { e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); } gl.bindVertexArray(null); const m = { v, b, e, n: index ? index.length : data.length / 13 }; meshes.push(m); return m; };
    const clear = () => { for (const m of meshes.splice(0)) { gl.deleteVertexArray(m.v); gl.deleteBuffer(m.b); if (m.e) gl.deleteBuffer(m.e); } };
    const disc = (r) => { const d = []; for (let i = 0; i < 24; i++) for (const t of [null, i, i + 1]) { const a = t / 24 * Math.PI * 2; d.push(t === null ? 0 : Math.cos(a) * r, .002, t === null ? 0 : Math.sin(a) * r, r, 0, 0, 0, 1, 0, 0, 0, 0, 0); } return new Float32Array(d); };
    const view = (w, h, eye, at, f) => { const z = [0, 1, 2].map((i) => eye[i] - at[i]), l = Math.hypot(...z); z.forEach((q, i) => { z[i] = q / l; }); const x = [z[2], 0, -z[0]], m = Math.hypot(...x); x.forEach((q, i) => { x[i] = q / m; }); const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), a = f / Math.max(.01, w / h), n = .1, F = 60, c = (F + n) / (n - F), e = 2 * F * n / (n - F); return new Float32Array([x[0] * a, y[0] * f, z[0] * c, -z[0], x[1] * a, y[1] * f, z[1] * c, -z[1], x[2] * a, y[2] * f, z[2] * c, -z[2], d(x) * a, d(y) * f, d(z) * c + e, -d(z)]); };
    function draw(now, shot) {
      const w = shot ? shot.w : Math.round(canvas.clientWidth * Math.min(2, root.devicePixelRatio || 1)), h = shot ? shot.h : Math.round(canvas.clientHeight * Math.min(2, root.devicePixelRatio || 1)); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(...(shot && shot.back || [0, 0, 0, 0])); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!subject) return; gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      const q = subject, P = q.person ? A : B, u = P.u, fit = Math.min(1, w / h / (q.person ? .62 : 1.35)), far = q.far / fit, eye = shot ? shot.eye : [far * .985, q.mid + far * .17, 0], at = shot ? shot.at : [0, q.mid, 0], angle = shot ? shot.turn : turn;
      gl.useProgram(P.p); gl.uniformMatrix4fv(u.uView, false, view(w, h, eye, at, shot ? shot.f : 2.6)); gl.uniform3f(u.uEye, ...eye); gl.uniform1f(u.uTurn, angle); gl.uniform1f(u.uTime, now / 1000);
      if (q.person) { gl.uniform4fv(u.uBody, q.body); gl.uniform4fv(u.uTalk, new Float32Array(16)); gl.uniform4fv(u.uHold, new Float32Array(12)); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.uPic, 0); gl.uniform1i(u.uKind, 0); gl.bindVertexArray(q.mesh.v); gl.drawElements(gl.TRIANGLES, q.mesh.n, gl.UNSIGNED_SHORT, 0); }
      else { gl.uniform1i(u.uKind, 1); for (const [m, c] of q.parts) { gl.uniform3f(u.uAt, ...c); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); } }
      if (!shot) { gl.useProgram(B.p); gl.uniformMatrix4fv(B.u.uView, false, view(w, h, eye, at, 2.6)); gl.uniform3f(B.u.uEye, ...eye); gl.uniform1f(B.u.uTurn, angle); gl.uniform3f(B.u.uAt, 0, 0, 0); gl.uniform1i(B.u.uKind, 2); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(q.disc.v); gl.drawArrays(gl.TRIANGLES, 0, q.disc.n); gl.depthMask(true); gl.disable(gl.BLEND); }
      gl.bindVertexArray(null);
    }
    const loop = (now) => { if (shut) return; const dt = Math.min(.05, (now - last) / 1000); last = now; if (held == null) { turn += spin * dt; spin *= Math.exp(-2.5 * dt); } draw(now - t0); frame = requestAnimationFrame(loop); };
    let held = null, x0 = 0, tx = 0; canvas.onpointerdown = (e) => { held = e.pointerId; x0 = e.clientX; tx = e.timeStamp; canvas.setPointerCapture(held); spin = 0; e.preventDefault(); }; canvas.onpointermove = (e) => { if (e.pointerId !== held) return; const d = (e.clientX - x0) * .011; turn += d; spin = d / Math.max(.008, (e.timeStamp - tx) / 1000) * .5; x0 = e.clientX; tx = e.timeStamp; }; canvas.onpointerup = canvas.onpointercancel = () => { held = null; };
    canvas.onkeydown = (e) => { const d = { ArrowLeft: -.25, ArrowRight: .25 }[e.key]; if (d) { turn += d; e.preventDefault(); } };
    return {
      person(p, picture) { clear(); if (!tex) tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const l = p.lods[0], m = WD.measure({ ...p, lods: [l] }); subject = { person: p, body: CZ.body(p, CZ.GUEST), mesh: mesh(l.verts, l.index), disc: mesh(disc(.7)), ...(() => { let y = 1.75; for (let i = 1; i < l.verts.length; i += 13) y = Math.max(y, l.verts[i]); return { far: (y + .32) * 1.42, mid: y * .5 }; })(), face: [p.neck[0], p.neck[1], m.top] }; },
      vehicle(b, len) { clear(); subject = { parts: [[mesh(b.body), [0, 0, 0]], ...b.wheels.filter((w) => w.data.length).map((w) => [mesh(w.data), w.c])], disc: mesh(disc(len * .62)), far: len * 1.12 + 1.9, mid: .85, len, high: b.body.reduce((y, v, i) => (i % 13 === 1 ? Math.max(y, v) : y), 0) }; },
      /** A small still of what stands there, for a card. */
      still(w, h) {
        const q = subject; if (!q) return ''; const keepW = canvas.width, keepH = canvas.height; let shot;
        if (q.person) { const [x, y, top] = q.face, mid = (y - .12 + top) / 2 + .03, tall = Math.max(.42, top - y + .3); shot = { w, h, back: [.075, .2, .2, 1], turn: .42, eye: [tall * 3.3, mid + .05, 0], at: [0, mid, 0], f: 5.4 }; }
        else shot = { w, h, turn: .72, eye: [q.len * 1.5 + 1.2, q.len * .42 + .5, 0], at: [0, .85 + (q.high > 2.4 ? .3 * (q.high - 2) : 0), 0], f: 4.1 * Math.min(1, 2.6 / Math.max(2, q.high)) };
        draw(400, shot); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(canvas, 0, 0); canvas.width = keepW; canvas.height = keepH; return c.toDataURL('image/webp', .82);
      },
      turn(a) { turn = a; spin = 0; }, start() { last = performance.now(); frame = requestAnimationFrame(loop); },
      end() { shut = true; cancelAnimationFrame(frame); clear(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
    };
  }

  /** The figure k made over → { person, picture, layer }. */
  const cut = new Map(); // which parts of a figure's picture are what: worked out once
  async function made(k, look) {
    const F = await CZ.figure(k), c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }), H = S - WD.STRIP; g.imageSmoothingQuality = 'high';
    g.drawImage(F.image, F.x, F.y, F.cell, F.cell, 0, 0, S, S); const im = g.getImageData(0, 0, S, S); if (!cut.has(k)) cut.set(k, WD.map(F.person, im.data, S, FUR[k] || 0)); WD.dye(im.data, S, cut.get(k), look);
    const d = document.createElement('canvas'); d.width = d.height = S; d.getContext('2d').putImageData(im, 0, 0); g.clearRect(0, 0, S, S); g.drawImage(d, 0, 0, S, S, 0, 0, S, H); const L = WD.strip(look), w = S / WD.CELLS; L.forEach((q, i) => { g.fillStyle = 'rgb(' + q.map(Math.round).join(',') + ')'; g.fillRect(i * w, H, w, WD.STRIP); });
    const p = WD.tailor(F.person, look, CZ.GUEST), odd = CZ.CAST[k] && CZ.CAST[k].odd; if (odd && odd.style) p.style = odd.style; return { person: p, picture: c };
  }

  function create({ keep, people, rides }) {
    const doc = root.document, $ = (id) => doc.getElementById(id), box = $('workshop'), el = (t, c, x) => { const e = doc.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
    const looks = keep.get('looks', {}), fits = keep.get('fits', {}), pics = keep.get('pics', {}), save = () => { keep.set('looks', looks); keep.set('fits', fits); keep.set('pics', pics); };
    const mine = { who: 44, name: '', ...keep.get('own', {}) }; if (!(mine.who >= 0 && mine.who < CZ.CAST.length)) mine.who = 44;
    const look = (id) => WD.tidy(looks[id]), fit = (id) => GA.tidy(fits[id]);

    function open(title, tabs, make, { reset, done, tick }) {
      let st = null, soon = 0, tab = 0, over = false; $('workT').textContent = title; const nav = $('workTabs'), pane = $('workPane'), canvas = el('canvas'); canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'How it looks now. Drag, or use the arrow keys, to turn it round.'); $('workView').replaceChildren(canvas, el('span', 'work-hint', 'Drag to turn'));
      const again = () => { clearTimeout(soon); soon = setTimeout(async () => { if (over) return; try { await make(st); if (tick) tick(); } catch (e) { console.error(e); $('workSay').textContent = 'This could not be drawn: ' + e.message; } }, 30); };
      const show = () => { [...nav.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === tab)); b.tabIndex = i === tab ? 0 : -1; }); pane.replaceChildren(); tabs[tab][1](pane, again, show); };
      nav.replaceChildren(...tabs.map(([name], i) => { const b = el('button', '', name); b.type = 'button'; b.setAttribute('role', 'tab'); b.onclick = () => { tab = i; pane.scrollTop = 0; show(); }; return b; })); nav.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; tab = (tab + d + tabs.length) % tabs.length; show(); nav.children[tab].focus(); };
      $('workSay').textContent = ''; $('workReset').onclick = () => { reset(); show(); again(); }; $('workX').onclick = () => box.close();
      box.onclose = async () => { over = true; clearTimeout(soon); try { await make(st); done(st); } catch (e) { console.error(e); } save(); st && st.end(); $('workView').replaceChildren(); };
      box.showModal(); try { st = stage(canvas); st.start(); } catch (e) { $('workSay').textContent = 'No picture here: ' + e.message; st = { person() {}, vehicle() {}, still: () => '', end() {}, turn() {} }; } show(); again(); $('workX').focus();
    }
    /* what one chooses with */
    const group = (pane, name) => { const f = el('fieldset'); f.append(el('legend', '', name)); pane.append(f); return f; };
    const slider = (pane, name, [a, b], get, set, again, say) => { const l = el('label', 'work-slide'), i = el('input'), v = el('output'); i.type = 'range'; i.min = a; i.max = b; i.step = .01; i.value = get(); const put = () => { v.textContent = say(Number(i.value)); }; put(); i.oninput = () => { set(Number(i.value)); put(); again(); }; l.append(el('span', '', name), v, i); pane.append(l); };
    const swatches = (pane, name, L, get, set, again, none = 'As it came') => { const f = group(pane, name), row = el('div', 'work-swatches'); f.append(row); const paint = () => [...row.children].forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.c || null) === get())));
      for (const c of [null, ...L]) { if (c === null && !none) continue; const b = el('button', c ? '' : 'none', c ? '' : none); b.type = 'button'; if (c) { b.dataset.c = c; b.style.background = c; } b.setAttribute('aria-label', name + ': ' + (c || none)); b.onclick = () => { set(c); paint(); again(); }; row.append(b); }
      const own = el('label', 'work-any'), i = el('input'); i.type = 'color'; i.value = get() || '#888888'; i.setAttribute('aria-label', name + ': any colour'); i.oninput = () => { set(i.value.toLowerCase()); paint(); again(); }; own.append(i); row.append(own); paint(); };
    const chips = (pane, name, L, get, set, again, after) => { const f = group(pane, name), row = el('div', 'work-chips'); f.append(row); for (const [id, word] of L) { const b = el('button', '', word); b.type = 'button'; b.setAttribute('aria-pressed', String(get() === id)); b.onclick = () => { set(id); [...row.children].forEach((q) => q.setAttribute('aria-pressed', String(q === b))); again(); if (after) after(); }; row.append(b); } return f; };
    const pct = (v) => Math.round(v * 100) + '%';

    function person(q, done) {
      const own = q.id === 'own'; let L = look(q.id); const kept = () => { if (WD.plain(L)) delete looks[q.id]; else looks[q.id] = { ...L }; }, set = (k) => (v) => { L[k] = v; kept(); }, get = (k) => () => L[k], fur = () => FUR[own ? mine.who : q.who] || 0;
      const tabs = [
        ['Shape', (p, again) => { slider(p, 'Height', WD.SIZES.tall, get('tall'), set('tall'), again, pct); slider(p, 'Build', WD.SIZES.broad, get('broad'), set('broad'), again, pct); slider(p, 'Belly', WD.SIZES.belly, get('belly'), set('belly'), again, pct); slider(p, 'Head', WD.SIZES.head, get('head'), set('head'), again, pct); }],
        ['Colours', (p, again) => { for (const [k, name] of [...(fur() < 2 ? [['top', 'Top'], ['bottom', 'Trousers or skirt']] : []), ...(fur() ? [] : [['shoes', 'Shoes']]), ['hair', fur() ? 'Fur' : 'Hair'], ...(fur() ? [] : [['skin', 'Skin']])]) swatches(p, name, WD.COLOURS[k], get(k), set(k), again); }],
        ['Head', (p, again, show) => { chips(p, 'Hat', WD.HATS, get('cap'), set('cap'), again, show); if (L.cap && !['cone', 'chef', 'pigeon'].includes(L.cap)) swatches(p, 'Hat colour', WD.COLOURS.hat, get('hat'), set('hat'), again, ''); chips(p, 'Glasses', WD.GLASSES, get('eyes'), set('eyes'), again); }],
        ['Carried', (p, again, show) => { chips(p, 'On the back', WD.BACKS, get('back'), set('back'), again, show); chips(p, 'About the neck', WD.EXTRAS, get('neck'), set('neck'), again, show); if (L.back && L.back !== 'wings' || L.neck && L.neck !== 'pal' || L.eyes === 'goggles') swatches(p, 'Its colour', WD.COLOURS.extra, get('extra'), set('extra'), again, ''); }],
      ];
      if (own) tabs.unshift(['Who', (p, again) => {
        const f = group(p, 'Name'), i = el('input', 'work-name'); i.type = 'text'; i.maxLength = 24; i.placeholder = 'What do people call you?'; i.value = mine.name; i.setAttribute('aria-label', 'Name'); i.oninput = () => { mine.name = i.value.trim(); keep.set('own', mine); }; f.append(i);
        const g = group(p, 'Start from'), grid = el('div', 'work-faces'); g.append(grid); CZ.CAST.forEach((c, k) => { const b = el('button'), v = el('canvas'); b.type = 'button'; v.width = v.height = 96; CZ.face(v, k); b.setAttribute('aria-label', 'Figure ' + (k + 1) + (c.odd ? ', ' + c.odd.called : '')); b.setAttribute('aria-pressed', String(k === mine.who)); b.append(v); b.onclick = () => { mine.who = k; keep.set('own', mine); [...grid.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b))); again(); }; grid.append(b); });
      }]);
      let turnNo = 0; const make = async (st) => { const n = ++turnNo, m = await made(own ? mine.who : q.who, L); if (n === turnNo && st) st.person(m.person, m.picture); };
      open(own ? 'Your own' : q.name, tabs, make, { reset() { L = WD.tidy(null); kept(); }, done(st) { if (own || looks[q.id]) pics[q.id] = st.still(144, 144); else delete pics[q.id]; save(); done(); } });
    }
    function vehicle(q, done) {
      let L = fit(q.id); const spec = PD.SPECS[q.id], kept = () => { if (GA.plain(L)) delete fits[q.id]; else fits[q.id] = { ...L }; }, set = (k) => (v) => { L[k] = v; kept(); }, get = (k) => () => L[k];
      const tabs = [
        ['Paint', (p, again, show) => { swatches(p, 'Paint', GA.PAINTS, get('paint'), set('paint'), again); chips(p, 'Finish', GA.FINISHES, get('finish'), set('finish'), again); chips(p, 'Pattern', GA.PATTERNS, get('pattern'), set('pattern'), again, show); if (L.pattern && L.pattern !== 'droppings') swatches(p, 'Second colour', GA.PAINTS, get('second'), set('second'), again, ''); }],
        ['Body', (p, again) => { slider(p, 'Ride height', GA.SIZES.lift, get('lift'), set('lift'), again, (v) => '+' + Math.round(v * 100) + ' cm'); slider(p, 'Wheels', GA.SIZES.wheel, get('wheel'), set('wheel'), again, pct); swatches(p, 'Wheel colour', GA.PAINTS, get('rim'), set('rim'), again); if (q.id !== 'atv') chips(p, 'Glass', GA.TINTS, get('tint'), set('tint'), again); swatches(p, 'Bumpers and trim', GA.PAINTS, get('trim'), set('trim'), again); }],
        ['Bolted on', (p, again, show) => { chips(p, q.id === 'atv' ? 'Rear rack' : 'Roof', GA.ROOFS, get('roof'), set('roof'), again, show); chips(p, 'Nose', GA.NOSES, get('nose'), set('nose'), again); chips(p, 'Tail', GA.TAILS, get('tail'), set('tail'), again, show); if (['rack', 'board', 'sofa'].includes(L.roof) || ['wing', 'flag', 'cans'].includes(L.tail)) swatches(p, 'Their colour', GA.PAINTS, get('kit'), set('kit'), again, ''); }],
        ['Set-up', (p, again) => { const f = chips(p, 'How it drives', GA.SETUPS, get('setup'), set('setup'), () => { say(); again(); }), t = el('p', 'work-note'); f.append(t); const say = () => { t.textContent = GA.SETUPS.find((e) => e[0] === L.setup)[2]; }; say(); }],
      ];
      const make = async (st) => { const parts = await PD.travelParts(q.id); if (st) st.vehicle(GA.build(q.id, parts, spec, L), spec.half[1] * 2); };
      open(q.name, tabs, make, { reset() { L = GA.tidy(null); kept(); }, done(st) { if (fits[q.id]) pics[q.id] = st.still(360, 248); else delete pics[q.id]; save(); done(); } });
    }
    return {
      look, fit, own: () => mine, person, vehicle, changed: (id) => !!(looks[id] || fits[id]),
      async dress(q) { const L = look(q.id); if (WD.plain(L)) { CZ.dress(null); return q.who; } const m = await made(q.who, L); CZ.dress(m.person, m.picture); return CZ.GUEST; },
      face(canvas, q) { const d = pics[q.id]; if (!d) { CZ.face(canvas, q.who); return; } canvas.ozFace = -1; const i = new Image(); i.onload = () => { const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(i, 0, 0, canvas.width, canvas.height); }; i.src = d; },
      pic: (q) => pics[q.id] || '',
      give(who, ride) { const o = {}; if (looks[who]) o.look = looks[who]; if (fits[ride]) o.fit = fits[ride]; if (who === 'own') o.own = { ...mine }; return Object.keys(o).length ? o : null; },
      /** What came with a saved game from elsewhere: put on, unless one has changed them here already. */
      take(g) { const m = g && g.made; if (!m || typeof m !== 'object') return; if (m.look && !looks[g.who]) looks[g.who] = WD.tidy(m.look); if (m.fit && !fits[g.ride]) fits[g.ride] = GA.tidy(m.fit); if (g.who === 'own' && m.own && !keep.get('own', null)) { if (Number.isInteger(m.own.who) && CZ.CAST[m.own.who]) mine.who = m.own.who; mine.name = String(m.own.name || '').slice(0, 24); keep.set('own', mine); } save(); },
    };
  }
  root.PigeonWorkshop = { create, made, stage };
})(self);
