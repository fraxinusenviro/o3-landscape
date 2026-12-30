/* OZONE — the ground beyond the square, streamed (classic script after app.js; shares the explorer's globals: gl, S,
 * canvas, commonFrag, makeProgram, commonUniforms, terrainMesh, surfaceGrid, syntheticHeight). The tiles are rings.js's.
 *
 * The square used to end in the sky. Here the ground carries on to the horizon as coarse tiles in nested rings round the
 * viewer (rings.js): 65 × 65 heights each, the size of the square in the first ring, three times that in the next, nine
 * in the last. Each frame the tiles wanted for where the viewer is are looked up; those not yet held are ASKED FOR — a
 * ring's missing tiles together, as one raster, the horizon first — and those not wanted for a quarter of a minute are
 * DROPPED. Flying out of the square moves the rings with you.
 *
 * Where the heights come from:
 *   demonstration terrain   the same function the demonstration square is made from, so it joins exactly
 *   HRDEM from the map      the NRCan HRDEM, asked for at the tile's own coarse resolution (WCS, then the STAC mosaic) — the
 *                           same sources and the same local plane as the square. A tile with no LiDAR coverage is left out
 *   a generated world       the world's own function (procworld.js), which has no edge; its lakes and sea carry on as water
 *   an imported file        nothing: a file says nothing about the ground round it
 *
 * WHAT THIS IS, AND IS NOT. It is terrain to look at: shaded relief in a forest's colours, lit and hazed like the rest of
 * the scene. Nothing grows on it, nothing is analysed on it (no hydrology, no layers, no design), it casts no shadow into the
 * square, and only flight leaves the square — you cannot walk or drive on it. The square is still the only ground the tools
 * know. Loading a different area is still the way to work somewhere else. */
const SURROUND = { on: true, n: 65, tiles: new Map(), busy: 0, ident: '', want: [], ready: 0, failed: 0, empty: 0, note: '', skirt: null, skirtOf: null };
(function () {
  const R = window.TerrainRings; if (!R || typeof gl === 'undefined') return;
  try { SURROUND.on = localStorage.getItem('ozone.surround') !== '0'; } catch (e) { /* no storage */ }
  const V = `#version 300 es
in vec3 aPos;in vec3 aNorm;uniform mat4 uProjection;uniform mat4 uView;uniform float uVE;uniform float uZRef;
out vec3 vWorld;out vec3 vNorm;out float vRaw;
void main(){vRaw=aPos.y;vWorld=vec3(aPos.x,uZRef+(aPos.y-uZRef)*uVE,aPos.z);vNorm=vec3(aNorm.x*uVE,aNorm.y,aNorm.z*uVE);gl_Position=uProjection*uView*vec4(vWorld,1.);}`;
  // Forest seen from far off: mottled greens, darker conifer patches, rock where it is steep; crowns hinted in the shading
  // near by. uHoleA is the square, uHoleB the finer ring over this tile (x0, z0, x1, z1; x1 < x0 = none): not drawn there.
  const F = `#version 300 es
${commonFrag}
uniform vec4 uHoleA;uniform vec4 uHoleB;uniform float uBare;uniform float uSnow;uniform float uWater;in float vRaw;
void main(){vec2 p=vWorld.xz;
 if(p.x>uHoleA.x+.02&&p.x<uHoleA.z-.02&&p.y>uHoleA.y+.02&&p.y<uHoleA.w-.02)discard;
 if(uHoleB.z>uHoleB.x&&p.x>uHoleB.x&&p.x<uHoleB.z&&p.y>uHoleB.y&&p.y<uHoleB.w)discard;
 vec3 n=normalize(vNorm),L=normalize(uSunDir);float dist=length(vWorld-uCamera),slope=1.-n.y;
 float a=groundNoise(p*.0045),b=groundNoise(p*.021+11.),c2=groundNoise(p*.09+3.);
 vec3 base=mix(vec3(.17,.27,.09),vec3(.27,.37,.12),b);base=mix(base,vec3(.085,.165,.09),smoothstep(.5,.85,a)*.75);
 base*=.86+.28*c2;base=mix(base,vec3(.37,.36,.34)*(.8+.3*b),smoothstep(.32,.6,slope));
 if(uBare>.5)base=vec3(.74,.72,.66);
 else if(vRaw<uWater+.03){base=vec3(.07,.16,.2)*(.9+.2*b);n=vec3(0.,1.,0.);}
 else{float k=1.-smoothstep(120.,700.,dist);n=normalize(n+vec3(groundNoise(p*.23)-.5,0.,groundNoise(p*.23+7.)-.5)*.55*k);}
 if(uSnow>0.&&uBare<.5&&vRaw>=uWater+.03)base=mix(base,vec3(.80,.84,.90)*(.93+.1*b),uSnow*(1.-.55*smoothstep(.5,.85,a))); // woods stay darker (wetlandscene.js)
 vec3 col=base*ozLight(n,max(dot(n,L),0.),atSky(vWorld,L),1.);
 frag=vec4(addFog(col),1.);}`;
  let prog = null, failed = false;
  const U = (n) => gl.getUniformLocation(prog, n);
  function program() { if (prog || failed) return prog; try { prog = makeProgram(V, F); } catch (e) { failed = true; console.warn('[surround] shader', e.message); } return prog; }
  function upload(m) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    for (const [name, off] of [['aPos', 0], ['aNorm', 12]]) { const loc = gl.getAttribLocation(prog, name); if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, off); } }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, vb, ib, count: m.indices.length };
  }
  const free = (g) => { if (!g) return; gl.deleteVertexArray(g.vao); gl.deleteBuffer(g.vb); gl.deleteBuffer(g.ib); };
  function clear() { for (const t of SURROUND.tiles.values()) { free(t.gl); if (t.abort) t.abort.abort(); } SURROUND.tiles.clear(); SURROUND.busy = 0; free(SURROUND.skirt); SURROUND.skirt = null; SURROUND.skirtOf = null; }

  /* ------------------------------------------------------------------ where the heights come from */
  // → null (none for this terrain), or { sync, get(rect, signal) → heights | Promise<{ h } | { empty: true }> }
  function provider() {
    if (S.source === 'demo' && typeof syntheticHeight === 'function') return { sync: true, name: 'the demonstration terrain', get: (r) => R.sample(SURROUND.n, r, syntheticHeight) };
    if (S.proc && S.proc.surface) return { sync: true, name: 'the generated world', get: (r) => R.sample(SURROUND.n, r, S.proc.surface) };
    if (S.georef && S.origin && window.HRDEMMapLoader && HRDEMMapLoader.tile) return { sync: false, name: 'NRCan HRDEM', get: (r, signal, nx, nz) => HRDEMMapLoader.tile(R.geoBox(r, nx, S.origin, HRDEMMapLoader.metresPerDeg(S.origin[0]), nz), nx, signal, nz) };
    return null;
  }
  const identOf = () => S.source + '|' + (S.origin || []).join(',') + '|' + S.width + 'x' + S.depth + '|' + (S.georef ? 1 : 0);
  const levels = () => R.levelsFor(S.width, S.depth);
  /** How far the rings reach from the square's centre (m); 0 when there are none. app.js sets the far plane and the flight limit by it. */
  window.surroundReach = () => (SURROUND.on && provider() ? R.reach(S.width, S.depth, levels()) : 0);
  /** The DISPLAY height of the ground at a point outside the square, from the finest tile held there; null if none is. */
  window.surroundGround = function (x, z) {
    let best = null; for (const t of SURROUND.tiles.values()) if (t.state === 'ready' && (!best || t.r.k < best.r.k) && x >= t.r.x0 && x <= t.r.x0 + t.r.sx && z >= t.r.z0 && z <= t.r.z0 + t.r.sz) best = t;
    if (!best) return null; const y = R.heightIn(best.h, SURROUND.n, best.r, x, z); return y == null ? null : S.min + (y - S.min) * S.ve;
  };
  function arrived(t, h) {
    if (!SURROUND.tiles.has(t.r.key) || SURROUND.tiles.get(t.r.key) !== t) return; // dropped while it was on its way
    if (!h) { t.state = 'empty'; return; }
    if (!program()) { t.state = 'failed'; return; }
    const cell = Math.max(t.r.sx, t.r.sz) / (SURROUND.n - 1), m = R.mesh(h, SURROUND.n, t.r, Math.max(12, cell * 3));
    t.h = h; t.ymin = m.ymin; t.ymax = m.ymax; t.gl = upload(m); t.state = 'ready';
  }
  // Ask for tiles: one at a time from a source that answers at once; from a service, a level's missing tiles as ONE raster
  // (a request to it takes seconds whatever its size), cut into the tiles when it arrives.
  function ask(tiles, P) {
    for (const t of tiles) t.state = 'loading';
    if (P.sync) { for (const t of tiles) arrived(t, P.get(t.r)); return; }
    const g = R.group(tiles.map((t) => t.r), SURROUND.n), abort = new AbortController(); SURROUND.busy++; for (const t of tiles) t.abort = abort;
    Promise.resolve(P.get(g.r, abort.signal, g.nx, g.nz)).then((res) => { for (const t of tiles) arrived(t, res && !res.empty ? R.cut(res.h, g, t.r, SURROUND.n) : null); })
      .catch((e) => { if (abort.signal.aborted) return; const now = performance.now(); for (const t of tiles) { t.tries = (t.tries || 0) + 1; t.state = 'failed'; t.retryAt = now + 20000 * t.tries; } console.warn('[surround] level ' + tiles[0].r.k + ' tiles', e.message || e); })
      .finally(() => { SURROUND.busy = Math.max(0, SURROUND.busy - 1); for (const t of tiles) if (t.abort === abort) t.abort = null; });
  }
  // The wall hanging from the square's own rim, so the join with the first ring never shows sky.
  function squareSkirt() {
    const m = typeof terrainMesh !== 'undefined' ? terrainMesh : null; if (!m || !m.verts) return null;
    if (SURROUND.skirtOf === m.verts && SURROUND.skirt) return SURROUND.skirt;
    free(SURROUND.skirt); SURROUND.skirt = null; if (!program()) return null;
    const g = surfaceGrid(), w = g.w, h = g.h, v = g.values, ring = [];
    for (let i = 0; i < w - 1; i++) ring.push([i, 0]); for (let j = 0; j < h - 1; j++) ring.push([w - 1, j]); for (let i = w - 1; i > 0; i--) ring.push([i, h - 1]); for (let j = h - 1; j > 0; j--) ring.push([0, j]);
    const n = ring.length, verts = new Float32Array(n * 2 * 6), idx = new Uint32Array(n * 6); let o = 0, q = 0;
    for (let pass = 0; pass < 2; pass++) for (const [i, j] of ring) { verts[o++] = (i / (w - 1) - 0.5) * S.width; verts[o++] = v[j * w + i] - (pass ? 30 : 0); verts[o++] = (j / (h - 1) - 0.5) * S.depth; verts[o++] = 0; verts[o++] = 1; verts[o++] = 0; }
    for (let t = 0; t < n; t++) { const a = t, b = (t + 1) % n; idx[q++] = a; idx[q++] = n + a; idx[q++] = b; idx[q++] = b; idx[q++] = n + a; idx[q++] = n + b; }
    SURROUND.skirt = upload({ verts, indices: idx }); SURROUND.skirtOf = m.verts; return SURROUND.skirt;
  }

  /* ------------------------------------------------------------------ each frame */
  const AHEAD = { track: null, at: 0, p: [0, 0, 0], key: '', want: [] };
  function stream() {
    const P = provider(), id = identOf();
    if (id !== SURROUND.ident) { clear(); SURROUND.ident = id; }
    if (!P) { SURROUND.want = []; return null; }
    const c = S.camera, now = performance.now(), want = R.wanted(c.x, c.z, S.width, S.depth, levels()); SURROUND.want = want;
    let started = 0, ready = 0, failedN = 0, empty = 0; const missing = new Map();
    for (const r of want) {
      let t = SURROUND.tiles.get(r.key); if (!t) { t = { r, state: 'new' }; SURROUND.tiles.set(r.key, t); }
      t.seen = now;
      if (t.state === 'ready') ready++; else if (t.state === 'empty') empty++; else if (t.state === 'failed') failedN++;
      const again = t.state === 'failed' && (t.tries || 0) < 3 && now > (t.retryAt || 0);
      if (t.state === 'new' || again) { if (P.sync) { if (started < 2) { ask([t], P); started++; } } else { if (!missing.has(r.k)) missing.set(r.k, []); missing.get(r.k).push(t); } }
    }
    for (const list of missing.values()) if (SURROUND.busy < 3) ask(list, P); // coarsest level first: `want` is in that order
    // Predictive streaming (stream.js): in flight, the blocks round where the viewer WILL be in a few seconds are asked for
    // now, after what is wanted here, so the ground is there on arrival. They are held, not drawn, until they are wanted
    // (drawSurround draws `want` only). At rest, or without stream.js, nothing is asked ahead.
    const ST = window.OzoneStream;
    if (ST) {
      const T = AHEAD.track || (AHEAD.track = ST.tracker()); T.update(c.x, 0, c.z, AHEAD.at ? (now - AHEAD.at) / 1000 : 0, 500); AHEAD.at = now;
      if (T.speed >= 3) {
        ST.ahead(AHEAD.p, c.x, 0, c.z, T, 4, Math.max(S.width, S.depth) * 1.5); const key = id + '|' + Math.round(AHEAD.p[0] / (S.width / 2)) + ',' + Math.round(AHEAD.p[2] / (S.depth / 2));
        if (key !== AHEAD.key) { AHEAD.key = key; AHEAD.want = R.wanted(AHEAD.p[0], AHEAD.p[2], S.width, S.depth, levels()); }
        const more = new Map();
        for (const r of AHEAD.want) {
          let t = SURROUND.tiles.get(r.key); if (!t) { t = { r, state: 'new' }; SURROUND.tiles.set(r.key, t); }
          t.seen = now; if (t.state !== 'new') continue;
          if (P.sync) { if (started < 2) { ask([t], P); started++; } } else { if (!more.has(r.k)) more.set(r.k, []); more.get(r.k).push(t); }
        }
        for (const list of more.values()) if (SURROUND.busy < 3) ask(list, P);
      } else if (AHEAD.want.length) { AHEAD.want = []; AHEAD.key = ''; }
    }
    for (const [k, t] of SURROUND.tiles) if (now - t.seen > 15000) { if (t.state !== 'loading') { free(t.gl); SURROUND.tiles.delete(k); } } // one on its way stays until it lands: its request is shared
    SURROUND.ready = ready; SURROUND.failed = failedN; SURROUND.empty = empty; return P;
  }
  let noteAt = 0;
  function say(P) {
    const el = document.getElementById('surroundNote'); if (!el) return; const now = performance.now(); if (now - noteAt < 700) return; noteAt = now;
    let s;
    if (!SURROUND.on) s = 'Off: the terrain ends at the edge of the square.';
    else if (!P) s = S.source === 'demo' ? '' : 'Not available: an imported file says nothing about the terrain round it.';
    else { const n = SURROUND.want.length, km = (R.reach(S.width, S.depth, levels()) / 1000).toFixed(1);
      s = (SURROUND.ready + SURROUND.empty < n ? `Loading the terrain round the square from ${P.name}: ${SURROUND.ready + SURROUND.empty} of ${n} tiles` : `Ground out to about ${km} km from ${P.name} (${SURROUND.ready} tiles)`)
        + (SURROUND.empty ? ` · ${SURROUND.empty} with no coverage, left out` : '') + (SURROUND.failed ? ` · ${SURROUND.failed} could not be read` : '') + '. To look at only: nothing grows or is analysed there.'; }
    if (s !== SURROUND.note) { SURROUND.note = s; el.textContent = s; }
  }
  /** Draw the rings (app.js calls this after the square's own terrain). */
  window.drawSurround = function (proj, view, time) {
    const P = SURROUND.on ? stream() : (SURROUND.tiles.size && clear(), null); say(P);
    if (!P || S.hillshade || !program()) return;
    const n = SURROUND.n, tx = S.width, tz = S.depth, c = S.camera, planes = TerrainLOD.planes(mul4(proj, view)), ve = S.ve, zr = S.min;
    // a level's block may be cut out of the level above once every tile of it is held (the square counts as held)
    const whole = []; for (let k = 0; k < levels(); k++) whole[k] = SURROUND.want.filter((r) => r.k === k).every((r) => { const t = SURROUND.tiles.get(r.key); return t && (t.state === 'ready'); });
    commonUniforms(prog, proj, view, time); gl.uniform1f(U('uVE'), ve); gl.uniform1f(U('uZRef'), zr); gl.uniform1f(U('uBare'), S.bare ? 1 : 0); gl.uniform1f(U('uWater'), S.proc && S.proc.level != null ? S.proc.level : -1e9);
    gl.uniform4f(U('uHoleA'), -tx / 2, -tz / 2, tx / 2, tz / 2); gl.disable(gl.CULL_FACE);
    let lastK = -1, drawn = 0;
    for (const r of SURROUND.want) {
      const t = SURROUND.tiles.get(r.key); if (!t || t.state !== 'ready') continue;
      const y0 = zr + (t.ymin - zr) * ve - 40, y1 = zr + (t.ymax - zr) * ve + 1; if (!TerrainLOD.boxInside(planes, r.x0, y0, r.z0, r.x0 + r.sx, y1, r.z0 + r.sz)) continue;
      if (r.k !== lastK) { lastK = r.k;
        if (r.k > 0 && whole[r.k - 1]) { const b = R.block(r.k - 1, c.x, c.z, tx, tz), m = Math.max(tx, tz) * Math.pow(3, r.k - 1) / (n - 1) * 1.5; gl.uniform4f(U('uHoleB'), b.x0 + m, b.z0 + m, b.x1 - m, b.z1 - m); }
        else gl.uniform4f(U('uHoleB'), 0, 0, -1, 0); }
      gl.bindVertexArray(t.gl.vao); gl.drawElements(gl.TRIANGLES, t.gl.count, gl.UNSIGNED_INT, 0); drawn++;
    }
    const sk = squareSkirt(); if (sk) { gl.uniform4f(U('uHoleB'), 0, 0, -1, 0); gl.bindVertexArray(sk.vao); gl.drawElements(gl.TRIANGLES, sk.count, gl.UNSIGNED_INT, 0); }
    SURROUND.drawn = drawn; gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  };

  /* ------------------------------------------------------------------ the control (Terrain ▸ Surrounding terrain) */
  const tg = document.getElementById('surroundToggle');
  if (tg) { tg.checked = SURROUND.on; tg.addEventListener('change', (e) => { SURROUND.on = e.target.checked; try { localStorage.setItem('ozone.surround', SURROUND.on ? '1' : '0'); } catch (_) { /* no storage */ } if (!SURROUND.on) clear(); }); }
})();
