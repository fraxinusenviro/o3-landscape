/* OZONE Terrain & Vegetation Engine — ZOMBIE RIDGE: a first-person stand against the dead, on a real landscape.
 *
 * THE GAME   You are on foot, in first person, at dusk. The dead come over the ground toward you in waves, each wave larger
 *            and with more of the fast and the big ones. Shoot them before they reach you. A head shot does three times the
 *            damage. Twelve rounds to a magazine; reloading takes a moment. Between waves you get a breath and some health
 *            back. The game ends when your health is gone.
 * CONTROLS   WASD to walk, Shift to run, the mouse to look (click the view to take the pointer), click to fire, R to reload,
 *            F for the torch. On a touch screen: the stick (games/stick.js) walks and runs, a drag looks, and fire, RELOAD
 *            and RUN are buttons.
 *
 * The rules — who is in a wave, where they rise, how they walk, what a shot hits, damage and points — are pure and tested
 * (test/zombie.test.js). The rest needs the explorer. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneZombies = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  /** The kinds of dead: health (hits), speed (m/s), radius and height (m), damage (health a second at arm's reach), points. */
  const KINDS = {
    walker: { hp: 3, speed: 2.1, r: 0.42, h: 1.85, dps: 12, points: 50 },
    runner: { hp: 2, speed: 5.0, r: 0.38, h: 1.75, dps: 10, points: 80 },
    brute: { hp: 9, speed: 1.7, r: 0.68, h: 2.5, dps: 24, points: 200 },
  };
  const WEAPON = { mag: 12, reload: 1.4, every: 0.16, damage: 1, head: 3, range: 220 };
  const REACH = 1.5, HEAD_FROM = 0.78;

  /** Who rises in wave n (1, 2, …): a list of kinds. More each wave; runners from wave 2, a brute from wave 3. */
  function waveOf(n) {
    const total = Math.min(60, 5 + n * 3), brutes = n >= 3 ? Math.min(6, Math.floor((n - 1) / 2)) : 0, runners = n >= 2 ? Math.min(total - brutes, Math.floor(total * Math.min(0.5, 0.12 * (n - 1)))) : 0;
    const out = []; for (let i = 0; i < total; i++) out.push(i < brutes ? 'brute' : i < brutes + runners ? 'runner' : 'walker'); return out;
  }
  /** Speed of a kind in wave n: a little faster each wave, to +40 %. */
  const speedIn = (kind, n) => KINDS[kind].speed * (1 + Math.min(0.4, 0.04 * (n - 1)));
  /**
   * Where a wave rises: each of `kinds` on a ring minR..maxR metres from the player, inside the square (half extents hx,
   * hz), where `ok(x, z)` allows (not in deep water). rand: () => 0..1. Returns [{ kind, x, z, hp, alive }]. A place that
   * cannot be found in 40 tries falls back to the ring's nearest point inside the square.
   */
  function spawn(kinds, player, o, rand) {
    const out = [];
    for (const kind of kinds) {
      let x = 0, z = 0, found = false;
      for (let t = 0; t < 40 && !found; t++) { const a = rand() * Math.PI * 2, r = o.minR + rand() * (o.maxR - o.minR); x = player.x + Math.cos(a) * r; z = player.z + Math.sin(a) * r; found = Math.abs(x) <= o.hx && Math.abs(z) <= o.hz && (!o.ok || o.ok(x, z)); }
      if (!found) { x = clamp(x, -o.hx, o.hx); z = clamp(z, -o.hz, o.hz); }
      out.push({ kind, x, z, hp: KINDS[kind].hp, alive: true, hitT: 0, deadT: 0, sway: rand() * 6.28 });
    }
    return out;
  }
  /**
   * One of the dead walks dt seconds toward the player, keeping off the others (a push apart inside their radii). `slow`
   * (0..1) scales its pace (water, a steep bank). Returns true when it is within arm's reach. Mutates z.
   */
  function step(z, player, dt, others, speed, slow) {
    const K = KINDS[z.kind]; let dx = player.x - z.x, dz = player.z - z.z; const d = Math.hypot(dx, dz) || 1e-6; dx /= d; dz /= d;
    let px = 0, pz = 0; for (const o of others) { if (o === z || !o.alive) continue; const ex = z.x - o.x, ez = z.z - o.z, e = Math.hypot(ex, ez), min = K.r + KINDS[o.kind].r + 0.15; if (e < min && e > 1e-6) { px += ex / e * (min - e); pz += ez / e * (min - e); } }
    const reach = REACH + K.r, move = Math.min(Math.max(0, d - reach * 0.9), speed * (slow == null ? 1 : slow) * dt);
    z.x += dx * move + px * 0.5; z.z += dz * move + pz * 0.5; z.face = Math.atan2(dx, -dz);
    return Math.hypot(player.x - z.x, player.z - z.z) <= reach;
  }
  /**
   * What a shot hits. origin [x, y, z], dir a unit [x, y, z]; each of the dead is an upright cylinder (radius r, from its feet
   * at `baseY(z)` to its height). Returns the nearest { index, t (m), head } within `range`, or null. A hit on the top
   * of the body (above 78 % of its height) is a head shot.
   */
  function rayHit(origin, dir, zombies, baseY, range) {
    let best = null;
    zombies.forEach((z, index) => {
      if (!z.alive) return; const K = KINDS[z.kind], ox = origin[0] - z.x, oz = origin[2] - z.z, a = dir[0] * dir[0] + dir[2] * dir[2]; if (a < 1e-9) return;
      const b = 2 * (ox * dir[0] + oz * dir[2]), c = ox * ox + oz * oz - K.r * K.r, disc = b * b - 4 * a * c; if (disc < 0) return;
      const s = Math.sqrt(disc), t0 = (-b - s) / (2 * a), t1 = (-b + s) / (2 * a), base = baseY(z);
      // the ray crosses the cylinder's wall between t0 and t1; it is hit where its height is within the body in that span
      for (const t of [Math.max(t0, 0), (Math.max(t0, 0) + t1) / 2, t1]) { if (t < 0 || t > (range || WEAPON.range) || t1 < 0) continue; const y = origin[1] + dir[1] * t; if (y >= base && y <= base + K.h) { if (!best || t < best.t) best = { index, t, head: y > base + K.h * HEAD_FROM }; break; } }
    });
    return best;
  }
  /** Is the ground in the way of a shot before `t` metres? heightAt(x, z): the ground. Marched every 2 m. */
  function blocked(origin, dir, t, heightAt) { for (let s = 2; s < t - 1; s += 2) if (heightAt(origin[0] + dir[0] * s, origin[2] + dir[2] * s) > origin[1] + dir[1] * s + 0.1) return true; return false; }

  function newGame() { return { score: 0, health: 100, wave: 0, kills: 0, heads: 0, shots: 0, hits: 0, ammo: WEAPON.mag, reloadT: 0, lastShot: -1 }; }
  /** Can a round be fired at time t (s)? Not while reloading, not with an empty magazine, not faster than the gun cycles. */
  const canFire = (g, t) => g.reloadT <= 0 && g.ammo > 0 && t - g.lastShot >= WEAPON.every;
  /** A round fired at time t; an empty magazine then starts its reload. */
  function fire(g, t) { g.ammo--; g.shots++; g.lastShot = t; if (g.ammo <= 0) g.reloadT = WEAPON.reload; }
  /** Start a reload (nothing to do with a full magazine or one already going). */
  function reload(g) { if (g.reloadT <= 0 && g.ammo < WEAPON.mag) g.reloadT = WEAPON.reload; }
  /** The reload's clock; the magazine is full when it runs out. */
  function tick(g, dt) { if (g.reloadT > 0) { g.reloadT -= dt; if (g.reloadT <= 0) { g.reloadT = 0; g.ammo = WEAPON.mag; } } }
  /** A hit on one of the dead: its health, and points when it falls (half as much again for a head shot). Returns { killed, points }. */
  function hit(g, z, head) {
    g.hits++; z.hp -= WEAPON.damage * (head ? WEAPON.head : 1); z.hitT = 0.12; if (z.hp > 0) return { killed: false, points: 0 };
    z.alive = false; z.deadT = 0.6; g.kills++; if (head) g.heads++; const points = Math.round(KINDS[z.kind].points * (head ? 1.5 : 1)); g.score += points; return { killed: true, points };
  }
  /** The dead at arm's reach hurt: `dps` health a second. True when that was the last of it. */
  function hurt(g, dps, dt) { g.health = Math.max(0, g.health - dps * dt); return g.health <= 0; }
  /** A wave cleared: a bonus, and some health back. */
  function clearWave(g) { g.score += 250 * g.wave; g.health = Math.min(100, g.health + 25); }
  /**
   * The threat radar's dots, north up: for each of the dead still standing, { x, y } in −1..1 (x east, y south) at `range`
   * metres to the rim, and `far` when it is beyond the range (it is then drawn ON the rim, in its direction). The world's
   * −z is north.
   */
  function radarDots(zombies, player, range) {
    const out = []; for (const z of zombies) { if (!z.alive) continue; const dx = z.x - player.x, dz = z.z - player.z, d = Math.hypot(dx, dz), far = d > range, k = far ? 1 / (d || 1) : 1 / range; out.push({ x: dx * k, y: dz * k, far, kind: z.kind }); } return out;
  }
  /**
   * The incoming list: the dead still standing, in up to three groups by how near they are (under 60 m, 60 to 90 m, beyond),
   * each { n, from, to (m, rounded: the nearest and the farthest of the group), run (true when a runner is among them) },
   * nearest group first. Empty groups are left out.
   */
  function incoming(zombies, player) {
    const bands = [[0, 60], [60, 90], [90, Infinity]].map(() => ({ n: 0, from: Infinity, to: 0, run: false }));
    for (const z of zombies) { if (!z.alive) continue; const d = Math.hypot(z.x - player.x, z.z - player.z), b = bands[d < 60 ? 0 : d < 90 ? 1 : 2]; b.n++; b.from = Math.min(b.from, d); b.to = Math.max(b.to, d); if (z.kind === 'runner') b.run = true; }
    return bands.filter((b) => b.n).map((b) => ({ n: b.n, from: Math.round(b.from), to: Math.round(b.to), run: b.run }));
  }
  const accuracy = (g) => (g.shots ? Math.round(100 * g.hits / g.shots) : 0);

  return { KINDS, WEAPON, REACH, waveOf, speedIn, spawn, step, rayHit, blocked, newGame, canFire, fire, reload, tick, hit, hurt, clearWave, accuracy, radarDots, incoming };
});

/* ===================================================================== the game in the explorer */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneZombies && typeof S !== 'undefined' && typeof gl !== 'undefined') (function () {
  'use strict';
  const Z = window.OzoneZombies, $z = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const G = { on: false, over: false, level: null, best: 0, zombies: [] };
  try { G.best = +localStorage.getItem('ozone.zombie.best') || 0; } catch (e) { /* not kept */ }
  const now = () => performance.now() / 1000, KIND_IX = { walker: 0, runner: 1, brute: 2 };
  const ground = (x, z) => heightAt(x, z), wet = (x, z) => (typeof window.ozoneWaterDepth === 'function' ? Math.max(0, window.ozoneWaterDepth(x, z)) : 0); // games/botanyblast/botany.js

  /** Where the dead stand: on the ground, or wading no more than waist deep where there is water. */
  const feet = (x, z) => { const h = ground(x, z), w = wet(x, z); return w > 1 ? h + w - 1 : h; };
  /* ---- drawing: each of the dead is an upright card that turns to face you */
  let prog = null, vao = null, inst = null, atlas = null, nInst = 0;
  const V = `#version 300 es
  precision highp float;layout(location=0) in vec2 aCorner;layout(location=1) in vec4 iPos;layout(location=2) in vec4 iInfo;
  uniform mat4 uVP;uniform vec3 uCam;uniform float uTime;out vec2 vUV;out vec4 vInfo;out float vDist;
  void main(){vec3 to=uCam-iPos.xyz;vec3 side=normalize(vec3(to.z,0.,-to.x));float h=iPos.w*iInfo.z,w=iPos.w*.62;
   float lurch=sin(uTime*3.+iInfo.w)*.05*h*(aCorner.y*.5+.5);
   vec3 p=iPos.xyz+side*(aCorner.x*w*.5+lurch)+vec3(0.,(aCorner.y*.5+.5)*h,0.);vUV=aCorner;vInfo=iInfo;vDist=length(to);
   gl_Position=uVP*vec4(p,1.);if(iPos.w<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
  const F = `#version 300 es
  precision highp float;in vec2 vUV;in vec4 vInfo;in float vDist;uniform sampler2D uAtlas;uniform float uLight;uniform vec3 uFog;out vec4 frag;
  void main(){vec2 uv=vUV*.5+.5;vec4 t=texture(uAtlas,vec2((vInfo.x+uv.x)/3.,1.-uv.y));if(t.a<.5)discard;
   float eye=step(.9,t.r)*step(t.g,.35);vec3 c=t.rgb*mix(uLight,1.6,eye);c=mix(c,vec3(1.,.9,.8),vInfo.y);
   c=mix(c,uFog,clamp((vDist-60.)/260.,0.,.6)*(1.-eye));frag=vec4(c,1.);}`;
  function makeAtlas() { // three figures, 128 × 256 each: walker, runner, brute
    const c = document.createElement('canvas'); c.width = 384; c.height = 256; const x = c.getContext('2d'); x.lineCap = x.lineJoin = 'round';
    const fig = (i, o) => { x.save(); x.translate(i * 128 + 64, 0);
      const limb = (x0, y0, x1, y1, w, col) => { x.strokeStyle = '#141a12'; x.lineWidth = w + 6; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
      limb(-12 * o.w, 150, -18 * o.w, 246, 15 * o.w, o.legs); limb(12 * o.w, 150, 20 * o.w, 246, 15 * o.w, o.legs);                 // legs
      limb(-24 * o.w, 76, -34 * o.w, 96 + o.arm, 12 * o.w, o.skin); limb(24 * o.w, 76, 40 * o.w, 80 + o.arm, 12 * o.w, o.skin);     // arms, reaching
      x.fillStyle = '#141a12'; x.beginPath(); x.roundRect(-30 * o.w - 3, 60, 60 * o.w + 6, 100, 16); x.fill(); x.fillStyle = o.shirt; x.beginPath(); x.roundRect(-30 * o.w, 63, 60 * o.w, 94, 14); x.fill();
      x.fillStyle = 'rgba(90,10,10,.75)'; x.beginPath(); x.ellipse(8 * o.w, 104, 12 * o.w, 16, 0.4, 0, 7); x.fill();                 // a stain
      x.fillStyle = '#141a12'; x.beginPath(); x.ellipse(o.lean, 34, 25 * o.hd, 28 * o.hd, 0, 0, 7); x.fill(); x.fillStyle = o.skin; x.beginPath(); x.ellipse(o.lean, 34, 22 * o.hd, 25 * o.hd, 0, 0, 7); x.fill();
      x.fillStyle = '#ff2a1a'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(o.lean + s * 9 * o.hd, 30, 4.2 * o.hd, 4.2 * o.hd, 0, 0, 7); x.fill(); }
      x.strokeStyle = '#1a0f0c'; x.lineWidth = 4; x.beginPath(); x.moveTo(o.lean - 9 * o.hd, 46); x.lineTo(o.lean + 10 * o.hd, 48); x.stroke();
      x.restore(); };
    fig(0, { w: 1, hd: 1, lean: 5, arm: 26, skin: '#7f9a6c', shirt: '#4a5a6a', legs: '#3a3a44' });
    fig(1, { w: 0.86, hd: 0.92, lean: 12, arm: 6, skin: '#9aa37a', shirt: '#7a4338', legs: '#2f3a34' });
    fig(2, { w: 1.5, hd: 1.15, lean: 0, arm: 40, skin: '#6c8a6a', shirt: '#3d4a36', legs: '#2c2c30' });
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE23); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); return t;
  }
  function initGL() {
    if (prog) return; prog = makeProgram(V, F); inst = gl.createBuffer(); atlas = makeAtlas();
    vao = gl.createVertexArray(); gl.bindVertexArray(vao); const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (const [loc, off] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1); } gl.bindVertexArray(null);
  }
  // instance: [x, y (feet), z, height] [kind, hit flash 0..1, standing 1..0 as it falls, sway phase]
  function upload() {
    const a = new Float32Array(G.zombies.length * 8); let k = 0;
    for (const z of G.zombies) { if (!z.alive && z.deadT <= 0) continue; const K = Z.KINDS[z.kind];
      a.set([z.x, feet(z.x, z.z) - 0.05, z.z, K.h, KIND_IX[z.kind], z.hitT > 0 ? 0.7 : 0, z.alive ? 1 : Math.max(0.05, z.deadT / 0.6), z.sway], k * 8); k++; }
    nInst = k; gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, a.subarray(0, k * 8), gl.DYNAMIC_DRAW);
  }
  /** How bright the dead are drawn, from the hour: full by day, dim at night (their eyes are not dimmed). */
  const lightNow = () => { const h = S.hour == null ? 12 : S.hour, d = Math.min(Math.abs(h - 12), 12); return Math.max(0.42, Math.min(1, (9.2 - d) / 2.6)); };
  function drawScene(proj, view, time) {
    if (!nInst) return; const vp = mul4(proj, view), U = (n) => gl.getUniformLocation(prog, n), blend = gl.isEnabled(gl.BLEND), cull = gl.isEnabled(gl.CULL_FACE), depth = gl.isEnabled(gl.DEPTH_TEST);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.useProgram(prog); gl.uniformMatrix4fv(U('uVP'), false, vp); const c = S.camera; gl.uniform3f(U('uCam'), c.x, c.y, c.z); gl.uniform1f(U('uTime'), time); gl.uniform1f(U('uLight'), lightNow());
    const fog = typeof getFogColor === 'function' ? getFogColor() : [0.5, 0.55, 0.6]; gl.uniform3f(U('uFog'), fog[0], fog[1], fog[2]);
    gl.activeTexture(gl.TEXTURE23); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(U('uAtlas'), 23); gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nInst); gl.bindVertexArray(null);
    if (!depth) gl.disable(gl.DEPTH_TEST); if (blend) gl.enable(gl.BLEND); if (cull) gl.enable(gl.CULL_FACE);
  }

  /* ---- the dead as a rigged, animated figure (games/deadfall/zombie.glb, read by rig.js). One model for all three kinds:
   * a walker shambles, a runner runs, a brute is the same figure 1.38 times the size at a walk. Each is posed on the CPU (23
   * joints) and skinned in the vertex shader, one draw each. Until the model is in — or if it cannot be read — the flat
   * figures above are drawn instead. */
  const MODEL = 'games/deadfall/zombie.glb', DEATH_S = 3.2;
  const LOOK = { walker: { clip: 'Shamble', pace: 2.1, scale: 1.03, tint: [1, 1, 1] }, runner: { clip: 'Run', pace: 5.0, scale: 0.98, tint: [1.18, 0.92, 0.86] }, brute: { clip: 'Walk', pace: 1.7, scale: 1.38, tint: [0.78, 0.9, 0.8] } };
  let rig = null, rigProg = null, rigVao = null, rigN = 0, rigLoading = null; const rigMats = new Float32Array(23 * 16), rigModel = new Float32Array(16);
  const RV = `#version 300 es
  precision highp float;layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNrm;layout(location=2) in vec4 aCol;layout(location=3) in vec4 aJoint;layout(location=4) in vec4 aWeight;
  uniform mat4 uVP;uniform mat4 uModel;uniform mat4 uJ[23];out vec3 vN;out vec4 vCol;out float vDist;uniform vec3 uCam;
  void main(){mat4 sk=aWeight.x*uJ[int(aJoint.x)]+aWeight.y*uJ[int(aJoint.y)]+aWeight.z*uJ[int(aJoint.z)]+aWeight.w*uJ[int(aJoint.w)];
   vec4 w=uModel*(sk*vec4(aPos,1.));vN=mat3(uModel)*(mat3(sk)*aNrm);vCol=aCol;vDist=length(uCam-w.xyz);gl_Position=uVP*w;}`;
  const RF = `#version 300 es
  precision highp float;in vec3 vN;in vec4 vCol;in float vDist;uniform float uLight;uniform float uHit;uniform vec3 uTint;uniform vec3 uFog;uniform vec3 uSun;out vec4 frag;
  void main(){vec3 n=normalize(vN);float d=max(dot(n,uSun),0.),sky=.5+.5*n.y;vec3 c=vCol.rgb*uTint*uLight*(.42+.5*d+.3*sky);
   if(vCol.a<.5)c=vec3(1.9,.22,.12);                                   // the eyes are lit from within
   c=mix(c,vec3(1.,.92,.85),uHit);c=mix(c,uFog,clamp((vDist-60.)/260.,0.,.6)*step(.5,vCol.a));frag=vec4(c,1.);}`;
  /** The model: fetched once, its colours baked per vertex (vertex colour × its material's own mean colour), then a buffer. */
  function loadRig() {
    if (rig || rigLoading || !window.OzoneRig) return rigLoading; 
    rigLoading = fetch(MODEL).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(async (buf) => {
      const g = OzoneRig.parse(buf), mean = g.materials.map(() => [1, 1, 1]);
      await Promise.all(g.images.map(async (im) => { try { const bmp = await createImageBitmap(new Blob([new Uint8Array(buf, im.offset, im.length)], { type: im.mime })), c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const lin = (v) => Math.pow(v / (64 * 255), 2.2); mean[im.material] = [lin(r), lin(gg), lin(b)]; } catch (e) { /* that material keeps its vertex colour */ } }));
      const eye = g.materials.indexOf('eye'), a = new ArrayBuffer(g.count * 48), f = new Float32Array(a), u8 = new Uint8Array(a);
      // the colours were authored for a lit, tone-mapped renderer and read dark in this one: lifted a little
      for (let v = 0; v < g.count; v++) { const o = v * 12, m = mean[g.material[v]] || [1, 1, 1]; f.set([g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2], g.normals[v * 3], g.normals[v * 3 + 1], g.normals[v * 3 + 2]], o);
        const col = [0, 1, 2].map((c) => Math.min(1, Math.pow(Math.max(0, g.colors[v * 4 + c] * (2 * m[c] + 0.5) / 1.5), 0.62) * 1.25)); u8.set([col[0] * 255, col[1] * 255, col[2] * 255, g.material[v] === eye ? 0 : 255, g.jointIndex[v * 4], g.jointIndex[v * 4 + 1], g.jointIndex[v * 4 + 2], g.jointIndex[v * 4 + 3]], v * 48 + 24);
        f.set([g.weights[v * 4], g.weights[v * 4 + 1], g.weights[v * 4 + 2], g.weights[v * 4 + 3]], o + 8); }
      rigProg = makeProgram(RV, RF); rigVao = gl.createVertexArray(); gl.bindVertexArray(rigVao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 48, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 48, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 48, 24); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 48, 28); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 48, 32);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices, gl.STATIC_DRAW); gl.bindVertexArray(null); rigN = g.indices.length; rig = g;
    }).catch((e) => { console.warn('Deadfall: the figure could not be read, the flat ones are drawn (' + e.message + ')'); });
    return rigLoading;
  }
  /** Which clip a figure plays now, and where in it. Advances its own clock. */
  function animate(z, dt, wave) {
    const L = LOOK[z.kind]; if (!z.alive) return { clip: 'Death', t: DEATH_S - z.deadT, loop: false };
    if (z.touch) { z.at = (z.at || 0) + dt; return { clip: 'Attack', t: z.at, loop: true }; }
    z.at = 0; z.wt = (z.wt == null ? z.sway : z.wt) + dt * (Z.speedIn(z.kind, wave) / L.pace) * (z.slow || 1); return { clip: L.clip, t: z.wt, loop: true };
  }
  function drawRig(proj, view, dt) {
    const vp = mul4(proj, view), U = (n) => gl.getUniformLocation(rigProg, n), blend = gl.isEnabled(gl.BLEND), cull = gl.isEnabled(gl.CULL_FACE), depth = gl.isEnabled(gl.DEPTH_TEST), c = S.camera, wave = G.game ? G.game.wave : 1;
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.useProgram(rigProg); gl.bindVertexArray(rigVao);
    gl.uniformMatrix4fv(U('uVP'), false, vp); gl.uniform3f(U('uCam'), c.x, c.y, c.z); gl.uniform1f(U('uLight'), lightNow()); gl.uniform3f(U('uSun'), 0.35, 0.8, 0.48);
    const fog = typeof getFogColor === 'function' ? getFogColor() : [0.5, 0.55, 0.6]; gl.uniform3f(U('uFog'), fog[0], fog[1], fog[2]); const uJ = U('uJ[0]'), uM = U('uModel'), uH = U('uHit'), uT = U('uTint');
    for (const z of G.zombies) {
      if (!z.alive && z.deadT <= 0) continue; const dx = z.x - c.x, dz = z.z - c.z; if (dx * dx + dz * dz > 400 * 400) continue;
      const L = LOOK[z.kind], a = animate(z, dt, wave); OzoneRig.pose(rig, a.clip, a.t, a.loop, rigMats);
      // +Z of the model is its front: turned to face the way it walks; a body sinks away over its last half second
      const yaw = Math.atan2(c.x - z.x, c.z - z.z), f = z.alive ? z.faceY = (z.faceY == null ? yaw : z.faceY + Math.atan2(Math.sin(yaw - z.faceY), Math.cos(yaw - z.faceY)) * Math.min(1, dt * 6)) : (z.faceY == null ? yaw : z.faceY), s = L.scale, cs = Math.cos(f) * s, sn = Math.sin(f) * s;
      const sink = z.alive ? 0 : Math.max(0, 0.6 - z.deadT) / 0.6 * 0.5; rigModel.set([cs, 0, -sn, 0, 0, s, 0, 0, sn, 0, cs, 0, z.x, feet(z.x, z.z) - 0.03 - sink, z.z, 1]);
      gl.uniformMatrix4fv(uM, false, rigModel); gl.uniformMatrix4fv(uJ, false, rigMats); gl.uniform1f(uH, z.hitT > 0 ? 0.55 : 0); gl.uniform3f(uT, L.tint[0], L.tint[1], L.tint[2]);
      gl.drawElements(gl.TRIANGLES, rigN, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null); if (!depth) gl.disable(gl.DEPTH_TEST); if (blend) gl.enable(gl.BLEND); if (cull) gl.enable(gl.CULL_FACE);
  }
  /* ---- the rifle in your hands: a picture (games/deadfall/rifle.webp) with the flash at its muzzle */
  const gunHtml = () => '<img src="games/deadfall/rifle.webp" alt="" draggable="false"><span class="zr-muzzle"></span>';
  /* ---- sound: a shot, a hit, a groan (quiet, and silent when the explorer is muted) */
  let actx = null;
  function sound(kind) {
    if (window.OzoneAudio && OzoneAudio.state && OzoneAudio.state.muted) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const t = actx.currentTime, g = actx.createGain(); g.connect(actx.destination);
      if (kind === 'shot' || kind === 'dry') { const n = actx.createBufferSource(), len = Math.floor(actx.sampleRate * (kind === 'dry' ? 0.03 : 0.16)), buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4); n.buffer = buf; const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'dry' ? 3000 : 1500; n.connect(f); f.connect(g); g.gain.value = kind === 'dry' ? 0.12 : 0.34; n.start(t); }
      else { const o = actx.createOscillator(); o.type = kind === 'groan' ? 'sawtooth' : 'square'; const f0 = kind === 'groan' ? 95 : kind === 'hurt' ? 140 : 320; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.25); g.gain.setValueAtTime(kind === 'groan' ? 0.05 : 0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'groan' ? 0.5 : 0.18)); o.connect(g); o.start(t); o.stop(t + 0.55); }
    } catch (e) { /* no sound */ }
  }

  /* ---- the game */
  const me = () => ({ x: S.camera.x, z: S.camera.z });
  function nextWave() {
    const g = G.game; g.wave++; const p = me(), kinds = Z.waveOf(g.wave);
    G.zombies = Z.spawn(kinds, p, { minR: 45, maxR: 95, hx: S.width * 0.47, hz: S.depth * 0.47, ok: (x, z) => wet(x, z) < 0.5 }, Math.random);
    banner('Wave ' + g.wave, kinds.length + ' of the dead'); sound('groan'); syncHud();
  }
  function start() {
    initGL(); loadRig(); buildUI(); G.game = Z.newGame(); G.zombies = []; G.on = true; G.over = false; G.breakTo = now() + 3; G.hurtT = 0;
    if (typeof setMode === 'function' && S.mode !== 'walk') setMode('walk'); S.avatar = false; if ($z('avatarToggle')) $z('avatarToggle').checked = false;
    dusk(true); $z('zrStart').hidden = true; $z('zrEnd').hidden = true; $z('zrHud').hidden = false; $z('zrCross').hidden = false; $z('zrGun').hidden = false; $z('zrThreat').hidden = false; $z('zrThreat').classList.toggle('folded', !!G.radarOff); $z('zrTouch').hidden = !touchy(); setRun(false); if (window.OzoneStick) OzoneStick.show(true); G.bob = 0; G.px = S.camera.x; G.pz = S.camera.z;
    G.paused = false; if (window.OzonePause) OzonePause.attach({ pause: () => { G.paused = true; G.firing = false; }, resume: (d) => { G.paused = false; lastT = 0; if (G.breakTo) G.breakTo += d; G.hurtT += d; G.game.lastShot += d; groanT += d; }, restart: () => start() });
    dryLand(); banner('Get ready', touchy() ? 'They are coming' : 'Click the view to aim'); syncHud();
    return true;
  }
  /** The stand begins on dry ground: if the level's start is in water, on the mapped road nearest the middle, else the nearest dry place. */
  function dryLand() {
    const c = S.camera; if (wet(c.x, c.z) < 0.05) return; let best = null, bd = Infinity; const hx = S.width * 0.45, hz = S.depth * 0.45;
    const tryAt = (x, z, bias) => { if (Math.abs(x) > hx || Math.abs(z) > hz || wet(x, z) > 0.02) return; const d = Math.hypot(x, z) + bias; if (d < bd) { bd = d; best = [x, z]; } };
    if (typeof LAYERS !== 'undefined' && LAYERS.land && Array.isArray(LAYERS.land.roads)) for (const r of LAYERS.land.roads) for (const q of r.line) tryAt(q[0], q[1], 0);
    if (!best) for (let r = 10; r < S.width && !best; r += 10) for (let a = 0; a < 6.28; a += 0.3) tryAt(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, Math.hypot(c.x, c.z) + r * 3);
    if (best) { c.x = best[0]; c.z = best[1]; c.y = ground(c.x, c.z) + 2.05; c.pitch = 0; }
  }
  /** Dusk for the game (and the hour it was, put back afterwards). */
  function dusk(on) { const s = $z('sunSlider'); if (!s) return; if (on) { if (G.hourWas == null) G.hourWas = s.value; s.value = 19.5; } else { if (G.hourWas == null) return; s.value = G.hourWas; G.hourWas = null; } s.dispatchEvent(new Event('input', { bubbles: true })); }
  function finish() {
    if (!G.on || G.over) return; if (window.OzonePause) OzonePause.detach(); G.over = true; const g = G.game, record = g.score > G.best; if (record) { G.best = g.score; try { localStorage.setItem('ozone.zombie.best', String(g.score)); } catch (e) { /* not kept */ } }
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    $z('zrEndBody').innerHTML = `<div class="zr-title">${g.health > 0 ? 'You walked away' : 'They got you'}</div><div class="zr-big">${g.score.toLocaleString()}</div><div class="zr-sub">${record ? 'A new best on this device' : 'Best on this device: ' + G.best.toLocaleString()}</div>` +
      `<div class="zr-stats"><span>wave <b>${g.wave}</b></span><span><b>${g.kills}</b> put down</span><span><b>${g.heads}</b> head shots</span><span><b>${Z.accuracy(g)}%</b> of shots hit</span></div>`;
    $z('zrEnd').hidden = false; $z('zrCross').hidden = true; $z('zrGun').hidden = true; $z('zrThreat').hidden = true; $z('zrTouch').hidden = true; setRun(false); if (window.OzoneStick) OzoneStick.show(false); banner('');
  }
  function quit() { if (G.on && window.OzonePause) OzonePause.detach(); if (G.on) { setRun(false); if (window.OzoneStick) OzoneStick.show(false); } G.on = false; G.over = false; G.zombies = []; nInst = 0; dusk(false); for (const id of ['zrHud', 'zrStart', 'zrEnd', 'zrCross', 'zrTouch', 'zrBanner', 'zrVig', 'zrGun', 'zrThreat']) if ($z(id)) $z(id).hidden = true; }
  function banner(text, sub) { const b = $z('zrBanner'); if (!b) return; b.innerHTML = text ? `<b>${esc(text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}` : ''; b.hidden = !text; clearTimeout(b._t); if (text) b._t = setTimeout(() => { b.hidden = true; }, 2400); }

  function shoot() {
    if (!G.on || G.over || G.paused) return; const g = G.game, t = now();
    if (g.reloadT > 0) return; if (g.ammo <= 0) { sound('dry'); return; } if (!Z.canFire(g, t)) return;
    Z.fire(g, t); sound('shot'); flash();
    const c = S.camera, origin = [c.x, c.y, c.z], dir = forwardVector(), h = Z.rayHit(origin, dir, G.zombies, (z) => feet(z.x, z.z), Z.WEAPON.range);
    if (h && !Z.blocked(origin, dir, h.t, ground)) { const zz = G.zombies[h.index], r = Z.hit(g, zz, h.head); mark(h.head, r.killed); if (r.killed) { sound('hit'); if (rig) zz.deadT = DEATH_S; } }
    syncHud();
  }
  function flash() { const f = $z('zrGun'); if (!f) return; f.classList.remove('fire'); void f.offsetWidth; f.classList.add('fire'); }
  function mark(head, killed) { const m = $z('zrCross'); m.classList.remove('hit', 'head', 'kill'); void m.offsetWidth; m.classList.add(killed ? 'kill' : head ? 'head' : 'hit'); }
  let lastT = 0, hudT = 0, groanT = 0;
  window.drawZombies = function (proj, view, time) {
    if (!G.on || !prog) return; if (typeof SHADOW !== 'undefined' && SHADOW.pass) return;
    const t = now(), dt = Math.min(0.06, lastT ? t - lastT : 0.016); lastT = t;
    if (!G.over && !G.paused) {
      const g = G.game, p = me(); Z.tick(g, dt); if (G.firing) shoot();
      { const sp = Math.hypot(p.x - G.px, p.z - G.pz) / Math.max(dt, 1e-3); G.px = p.x; G.pz = p.z; G.bob += dt * Math.min(sp, 14) * 1.5; const amp = Math.min(1, sp / 5), el = $z('zrGun').firstChild;
        el.style.transform = `translate(${(Math.sin(G.bob) * 7 * amp).toFixed(1)}px,${(Math.abs(Math.cos(G.bob)) * 9 * amp + (g.reloadT > 0 ? 70 : 0)).toFixed(1)}px) rotate(${g.reloadT > 0 ? 9 : 0}deg)`; $z('zrGun').classList.toggle('run', sp > 7); }
      let dps = 0, alive = 0;
      for (const z of G.zombies) {
        if (z.hitT > 0) z.hitT -= dt; if (!z.alive) { if (z.deadT > 0) z.deadT -= dt; continue; } alive++;
        const w = wet(z.x, z.z), touching = Z.step(z, p, dt, G.zombies, Z.speedIn(z.kind, g.wave), w > 0.3 ? 0.45 : 1); z.touch = touching; z.slow = w > 0.3 ? 0.45 : 1;
        z.x = Math.max(-S.width * 0.485, Math.min(S.width * 0.485, z.x)); z.z = Math.max(-S.depth * 0.485, Math.min(S.depth * 0.485, z.z));
        if (touching && Math.abs(feet(z.x, z.z) - (S.camera.y - 2)) < 3.5) dps += Z.KINDS[z.kind].dps;
      }
      G.alive = alive;
      if (dps > 0) { if (t - G.hurtT > 0.5) { G.hurtT = t; sound('hurt'); vignette(); } if (Z.hurt(g, dps, dt)) finish(); }
      if (!G.over && !alive) {
        if (!G.breakTo) { if (g.wave > 0) { Z.clearWave(g); banner('Wave ' + g.wave + ' cleared', '+' + (250 * g.wave) + ' · health restored a little'); } G.breakTo = t + 5; }
        else if (t >= G.breakTo) { G.breakTo = 0; nextWave(); }
      }
      if (alive && t - groanT > 6 + Math.random() * 5) { groanT = t; sound('groan'); }
    }
    if (rig) drawRig(proj, view, G.paused ? 0 : dt); else { upload(); drawScene(proj, view, time); }
    if (t - hudT > 0.12) { hudT = t; syncHud(); syncRadar(); }
  };

  /* ---- controls */
  const touchy = () => matchMedia('(pointer: coarse)').matches;
  // Esc lets the pointer go before any key reaches the page: losing it mid-game pauses, as in any shooter
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas && G.on && !G.over && !G.paused && window.OzonePause) OzonePause.pause(); });
  canvas.addEventListener('mousedown', (e) => { if (!G.on || G.over || G.paused || e.button !== 0) return; if (document.pointerLockElement === canvas || touchy()) { G.firing = true; shoot(); } });
  window.addEventListener('mouseup', () => { G.firing = false; });
  window.addEventListener('keydown', (e) => {
    if (!G.on || G.over || e.ctrlKey || e.metaKey || e.altKey) return; const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase();
    if (k === 'm') { e.preventDefault(); setRadar(G.radarOff); }
    else if (k === 'r') { e.preventDefault(); e.stopImmediatePropagation(); Z.reload(G.game); syncHud(); }            // not cruise control
    else if (['1', '2', '3', '4', 'v'].includes(k)) { e.preventDefault(); e.stopImmediatePropagation(); }          // on foot, in first person, for the whole game
  }, true);

  /* ---- the read-out, the cards */
  function buildUI() {
    if ($z('zrHud')) return; const host = ($z('driveHud') && $z('driveHud').parentElement) || $z('app');
    const mk = (id, cls, html) => { const d = document.createElement('div'); d.id = id; d.className = cls; d.hidden = true; d.innerHTML = html; host.append(d); return d; };
    mk('zrVig', 'zr-vig', ''); mk('zrGun', 'zr-gun', '<div class="zr-gun-in">' + gunHtml() + '</div>');
    mk('zrCross', 'zr-cross', '<i></i><i></i><i></i><i></i>');
    mk('zrHud', 'zr-hud', '<div class="zr-health"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/></svg><b id="zrHealthN">100</b><div class="zr-bar"><i id="zrHealth"></i></div></div>' +
      '<div class="zr-mid"><b id="zrWave">Wave 1</b><small id="zrLeft"></small><span class="zr-near" id="zrNear"><span id="zrArrow">▲</span><span id="zrNearT"></span></span></div>' +
      '<div class="zr-top"><div class="zr-score"><small>SCORE</small><b id="zrScore">0</b></div><button type="button" id="zrEndBtn" class="zr-endbtn" title="End this game and see the score">End</button></div>' +
      '<div class="zr-ammo"><b id="zrAmmo">12</b><span>/ ' + Z.WEAPON.mag + '</span><small id="zrAmmoS">ROUNDS</small></div>');
    mk('zrBanner', 'zr-banner', '');
    // the threat radar (north up) and the incoming list: one switch folds both away (M, or a tap on either)
    const ring = (m) => `<circle r="${(m / RADAR_M * 90).toFixed(1)}" class="zr-ring"/><text x="3" y="${(-m / RADAR_M * 90 + 9).toFixed(1)}" class="zr-rl">${m} m</text>`;
    mk('zrThreat', 'zr-threat', '<button type="button" class="zr-inc" id="zrInc" title="Fold the threat radar and this list away (M)" aria-expanded="true"><b id="zrIncN">INCOMING (0)</b><span id="zrIncRows"></span></button>' +
      '<button type="button" class="zr-radar" id="zrRadar" title="Threat radar, north up: tap to fold it away (M)" aria-expanded="true"><svg viewBox="-110 -110 220 220" aria-hidden="true"><circle r="90" class="zr-disc"/>' +
      '<g id="zrCone"><path d="M0 0L-63.6 -63.6A90 90 0 0 1 63.6 -63.6Z" class="zr-cone"/></g>' + [25, 50, 75, 100].map(ring).join('') + `<text x="3" y="-81" class="zr-rl">${RADAR_M} m</text>` +
      '<path d="M-90 0H90M0 -90V90" class="zr-axis"/><circle r="90" class="zr-rim"/><text y="-96" class="zr-nesw">N</text><text y="106" class="zr-nesw">S</text><text x="-101" y="4" class="zr-nesw">W</text><text x="101" y="4" class="zr-nesw">E</text>' +
      '<g id="zrDots"></g><path id="zrMe" d="M0 -9L6.5 7L0 3.5L-6.5 7Z" class="zr-me"/></svg></button>' +
      '<button type="button" class="zr-threat-chip" id="zrThreatChip" title="Show the threat radar (M)"><svg viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true"><circle r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><circle r="4.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="4" cy="-5" r="2" fill="#ff4a36"/></svg><b id="zrChipN">0</b></button>');
    for (const id of ['zrInc', 'zrRadar', 'zrThreatChip']) $z(id).addEventListener('click', () => setRadar(G.radarOff));
    mk('zrTouch', 'zr-touch', '<button type="button" id="zrRunBtn" aria-pressed="false">RUN</button><button type="button" id="zrReloadBtn">RELOAD</button><button type="button" id="zrFireBtn" aria-label="Fire"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg></button>');
    mk('zrStart', 'zr-card panel', '');
    mk('zrEnd', 'zr-card panel', '<div id="zrEndBody"></div><div class="zr-btns"><button type="button" id="zrAgain" class="zr-go">Play again</button><button type="button" id="zrNew" class="zr-play-only">Another level</button><button type="button" id="zrQuit">Close the game</button></div>');
    const fb = $z('zrFireBtn'); fb.addEventListener('pointerdown', (e) => { e.preventDefault(); G.firing = true; shoot(); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) fb.addEventListener(ev, () => { G.firing = false; });
    $z('zrRunBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); setRun(!G.run); });
    $z('zrReloadBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (G.on) { Z.reload(G.game); syncHud(); } });
    let asked = 0; $z('zrEndBtn').addEventListener('click', () => { if (G.over) { $z('zrEnd').hidden = false; return; } if (now() - asked > 3) { asked = now(); $z('zrEndBtn').textContent = 'End?'; setTimeout(() => { $z('zrEndBtn').textContent = 'End'; }, 3000); return; } finish(); });
    $z('zrAgain').addEventListener('click', start);
    $z('zrQuit').addEventListener('click', () => (playing() && window.OzoneLaunchUI ? OzoneLaunchUI.leave() : quit()));
    $z('zrNew').addEventListener('click', () => { quit(); if (window.OzoneLaunchUI) { OzoneLaunchUI.open(); OzoneLaunchUI.levels('deadfall'); } });
  }
  const playing = () => !!document.body.dataset.play, RADAR_M = 125;
  try { G.radarOff = localStorage.getItem('ozone.zombie.radar') === 'off'; } catch (e) { /* shown */ }
  /** The threat radar and the incoming list, shown or folded to a chip (kept for next time). */
  function setRadar(on) { G.radarOff = !on; try { localStorage.setItem('ozone.zombie.radar', on ? 'on' : 'off'); } catch (e) { /* not kept */ } const t = $z('zrThreat'); if (t) t.classList.toggle('folded', !on); syncRadar(); }
  function syncRadar() {
    const t = $z('zrThreat'); if (!t || t.hidden) return; const p = me(), alive = G.zombies.filter((z) => z.alive).length; $z('zrChipN').textContent = alive; if (G.radarOff) return;
    const yaw = S.camera.yaw * 180 / Math.PI; $z('zrCone').setAttribute('transform', `rotate(${yaw.toFixed(1)})`); $z('zrMe').setAttribute('transform', `rotate(${yaw.toFixed(1)})`);
    $z('zrDots').innerHTML = Z.radarDots(G.zombies, p, RADAR_M).map((d) => `<circle cx="${(d.x * 90).toFixed(1)}" cy="${(d.y * 90).toFixed(1)}" r="${d.kind === 'brute' ? 6 : 4.2}" class="zr-dot${d.far ? ' far' : ''}${d.kind === 'runner' ? ' run' : ''}"/>`).join('');
    const rows = Z.incoming(G.zombies, p); $z('zrIncN').textContent = `INCOMING (${alive})`;
    $z('zrIncRows').innerHTML = rows.map((r) => `<span class="zr-inc-row${r.run ? ' run' : ''}"><i></i>${r.n} @ ${r.from === r.to ? r.from : r.from + '–' + r.to} m</span>`).join('') || '<span class="zr-inc-row none">All clear</span>';
  }
  /** Run held on (the touch RUN button): the engine's own sprint, as Shift is on a keyboard. */
  function setRun(on) { G.run = !!on; if (G.run) S.keys.add('shift'); else S.keys.delete('shift'); const b = $z('zrRunBtn'); if (b) { b.classList.toggle('on', G.run); b.setAttribute('aria-pressed', G.run ? 'true' : 'false'); } }
  function vignette() { const v = $z('zrVig'); v.hidden = false; v.classList.remove('on'); void v.offsetWidth; v.classList.add('on'); }
  function syncHud() {
    if (!$z('zrHud') || !G.game) return; const g = G.game;
    $z('zrHealth').style.width = g.health + '%'; $z('zrAmmo').classList.toggle('low', g.ammo <= 3 && g.reloadT <= 0); $z('zrHealthN').textContent = Math.ceil(g.health); $z('zrHud').classList.toggle('low', g.health < 30);
    $z('zrAmmo').textContent = g.reloadT > 0 ? '…' : g.ammo; $z('zrAmmoS').textContent = g.reloadT > 0 ? 'RELOADING' : g.ammo === 0 ? 'EMPTY · R' : 'ROUNDS'; $z('zrScore').textContent = g.score.toLocaleString();
    $z('zrWave').textContent = g.wave ? 'Wave ' + g.wave : 'Get ready'; const left = G.alive || 0; $z('zrLeft').textContent = g.wave ? (left ? left + ' left' : 'next wave soon') : '';
    // the nearest of the dead: which way, how far
    let best = null, bd = 1e18; const p = me(); for (const z of G.zombies) { if (!z.alive) continue; const d = (z.x - p.x) ** 2 + (z.z - p.z) ** 2; if (d < bd) { bd = d; best = z; } }
    $z('zrNear').hidden = !best; if (best) { $z('zrArrow').style.transform = `rotate(${Math.atan2(best.x - p.x, -(best.z - p.z)) - S.camera.yaw}rad)`; $z('zrNearT').textContent = Math.round(Math.sqrt(bd)) + ' m'; }
  }
  /** The start card. A level (games/levelkit.js) gives its name; with none the square is played as it is. */
  function open(level) {
    G.level = level && level.name ? { name: level.name } : null; buildUI(); const s = $z('zrStart');
    s.innerHTML = `<button type="button" class="zr-x" id="zrStartX" aria-label="Close">×</button><img class="zr-logo" src="games/deadfall/logo.webp" alt=""><div class="zr-title">Deadfall${G.level ? ' · ' + esc(G.level.name) : ''}</div>` +
      '<p>Dusk. The dead are coming over the ground toward you, wave after wave. Put them down before they reach you. A <b>head shot</b> does three times the damage. Twelve rounds to a magazine.</p>' +
      (touchy() ? '<p>Slide your left thumb to walk (push to the rim to run, or tap <b>RUN</b> to keep running). Drag anywhere else to look. <b>Fire</b> and <b>RELOAD</b> are on the right.</p>' : '<p><b>WASD</b> walk · <b>mouse</b> look (click the view to take the pointer, Esc lets it go) · <b>click</b> fire · <b>R</b> reload · <b>F</b> torch · hold <b>Shift</b> to run · <b>M</b> threat radar.</p>') +
      '<div class="zr-crew"><span><b>Walkers</b> slow, three hits</span><span><b>Runners</b> fast, two hits</span><span><b>Brutes</b> big, nine hits, and they hurt</span></div>' +
      '<div class="zr-btns"><button type="button" id="zrGo" class="zr-go">Start</button><button type="button" class="zr-play-only" id="zrStartLeave">Leave the game</button></div>';
    $z('zrStartX').addEventListener('click', () => { s.hidden = true; }); $z('zrGo').addEventListener('click', start);
    $z('zrStartLeave').addEventListener('click', () => { s.hidden = true; if (window.OzoneLaunchUI) OzoneLaunchUI.leave(); });
    s.hidden = false; $z('zrEnd').hidden = true;
  }
  window.ZombieRidge = { state: G, open, start, finish, quit, shoot, model: () => !!rig };
})();
