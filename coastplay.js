/* OZONE — A COAST TO BE IN (coastplay.js): the tide, the weather and a boat, for a region with `coast` in the Island renderer.
 *
 * islandflight.js open() asks for this where the ground it is given is a made coast's (coast.js field(), coastsea.js):
 *
 *   OzoneCoastPlay.of(g, play)          whether it has a live sea: it has a coast, and is not a game's that has not asked for one (play.sea)
 *   OzoneCoastPlay.open(o) → P          o: { g, surface, s, d (the dialog), render() }
 *     P.sea                             coastsea.js live(): the level now, and what stands at a place
 *     P.frame(dt, time)                 once a frame, before one moves: the tide's clock, the weather and the waves it raises, the boat
 *     P.draw(V)                         the sea and what grows in it, after the land
 *     P.boat(on?)                       into the dory, or out of it
 *
 * TIDE     runs by its own clock: held, as it is, sixty or six hundred times as fast. The harmonics are coasttide.js's.
 * WEATHER  weather.js's, held or as it comes. Wind raises the sea toward what it can over minutes, and the swell is always there under it.
 * SWIMMING is walking where the water is too deep to stand in: the head stays over it, and it goes up and down with the waves.
 * THE DORY goes where there is a foot and a half of water, turns as a boat does, rides the waves, and is left where one gets out of it. */
(function (root, factory) { const node = typeof module === 'object' && module.exports, need = (f, n) => (node ? require(f) : root[n]), M = factory(root, need('./coastkit', 'OzoneCoastKit'), need('./coasttide', 'OzoneCoastTide'), need('./coastwaves', 'OzoneCoastWaves'), need('./coastsea', 'OzoneCoastSea'), need('./weather', 'OzoneWeather'), () => need('./cityworks', 'OzoneCityWorks'), () => need('./buildings', 'OzoneBuildings')); if (node) module.exports = M; else root.OzoneCoastPlay = M; })(typeof self !== 'undefined' ? self : this, function (root, K, Tide, W, Sea, WX, works, builds) {
  'use strict';
  const { clamp, lerp, sm } = K, EYE = 1.7, CLOCKS = [[0, 'Held'], [1, 'Real time'], [60, '60 × faster'], [600, '600 × faster']], SKIES = ['', 'clear', 'fair', 'cloudy', 'overcast', 'drizzle', 'rain', 'storm', 'fog'], DRAUGHT = .42, FREE = 1.38;
  const of = (g, play) => !!(g && g.coast && (!play || play.sea));

  /** What the wind makes of the sea the coast is known for: { height, period, from }. base: that sea; w: { speed m/s, dir ° it blows from }. */
  function sea(base, w) {
    const on = Math.max(0, Math.cos((w.dir - 180) * Math.PI / 180)), raised = base.height * (.62 + .1 * w.speed * (.25 + .75 * on)), h = clamp(raised, .15, base.height * 2.3 + .4), turn = clamp(((w.dir - base.from + 540) % 360) - 180, -40, 40) * on * clamp(w.speed / 14, 0, .8);
    return { height: h, period: clamp(base.period * (.9 + .12 * (h / Math.max(.3, base.height) - .8)), 3, 16), from: base.from + turn };
  }

  /** The dory: 5.2 m, flat-bottomed, flared, its bow to +z, its waterline at y = 0, an outboard on the transom. */
  function dory() {
    const WK = works(), BK = builds(); if (!WK || !BK) return null; const M = WK.maker(), S = BK.SKIN, out = [.80, .66, .20], band = [.16, .33, .24], wood = [.55, .41, .26], dark = [.10, .10, .11]; M.at(0, 0, 0, 0);
    // Stations from the stern forward: [z, half-breadth at the bottom, at the gunwale, height of the bottom, of the gunwale].
    const T = [[-2.35, .44, .66, -.16, .42], [-1.4, .58, .84, -.2, .38], [-.2, .62, .93, -.22, .38], [1, .52, .85, -.2, .46], [1.95, .28, .55, -.13, .62], [2.75, .015, .05, .02, .86]], at = (s, side, t) => [side * lerp(s[1], s[2], t), lerp(s[3], s[4], t), s[0]];
    for (let i = 1; i < T.length; i++) { const a = T[i - 1], b = T[i]; for (const q of [-1, 1]) { for (const [t0, t1, c] of [[0, .78, out], [.78, 1, band]]) { const P = [at(a, q, t0), at(b, q, t0), at(b, q, t1), at(a, q, t1)]; M.face(P, c, S.paint, [0, .35, 1], [q, .1, 0]); M.face(P.map((p) => [p[0] - q * .03, p[1], p[2]]), wood, S.wood, [0, .3, 1], [-q, .3, 0]); } M.bar([q * (a[2] + .01), a[4], a[0]], [q * (b[2] + .01), b[4], b[0]], .055, wood, S.wood); }
      M.face([[-a[1], a[3], a[0]], [a[1], a[3], a[0]], [b[1], b[3], b[0]], [-b[1], b[3], b[0]]], out, S.paint, [0, .2, 1], [0, -1, 0]); M.face([[-a[1], a[3] + .05, a[0]], [a[1], a[3] + .05, a[0]], [b[1], b[3] + .05, b[0]], [-b[1], b[3] + .05, b[0]]], wood, S.wood, [0, .3, 1], [0, 1, 0]); }
    M.bar([0, -.14, 2.72], [0, .92, 2.8], .09, wood, S.wood); { const s = T[0], P = [at(s, -1, 0), at(s, 1, 0), at(s, 1, 1), at(s, -1, 1)]; M.face(P, band, S.paint, [0, .3, 1], [0, 0, -1]); M.face(P.map((p) => [p[0], p[1], p[2] + .05]), wood, S.wood, [0, .3, 1], [0, 0, 1]); }
    for (const [z, w] of [[-1.35, .72], [-.1, .8], [1.15, .7]]) M.box(-w, w, .14, .19, z - .14, z + .14, wood, S.wood, [0, .4, 1], true);
    M.box(-.16, .16, .30, .78, -2.78, -2.38, dark, S.enamel, [0, .4, 1], true); M.box(-.06, .06, -.55, .32, -2.66, -2.5, [.5, .52, .54], S.steel, [0, .3, 1]); M.bar([0, .6, -2.4], [.12, .66, -1.75], .03, dark, S.rubber);
    for (const q of [-1, 1]) M.bar([q * .5, .24, -1.1], [q * .36, .28, 1.5], .04, wood, S.wood); return M.mesh();
  }

  /** How a boat goes: b { x, z, yaw, v, slip, turn } on by dt with i { forward, side, brake, fast }. Pure. */
  function steer(b, i, dt) {
    const top = i.fast ? 11 : 6.5, want = i.brake ? 0 : (i.forward || 0) * (i.forward < 0 ? 2 : top), k = i.brake ? 1.4 : Math.abs(want) > Math.abs(b.v) ? .75 : .42; b.v += (want - b.v) * (1 - Math.exp(-k * dt));
    const bite = clamp(Math.abs(b.v) / 2.6, 0, 1) * (1 - .35 * sm(5, 11, Math.abs(b.v))) + (i.forward ? .25 : .06), rate = (i.side || 0) * .85 * bite * (b.v < -.2 ? -1 : 1); b.turn += (rate - b.turn) * (1 - Math.exp(-2.4 * dt)); const d = b.turn * dt; b.yaw += d;
    b.slip = (b.slip - b.v * Math.sin(d)) * Math.exp(-3 * dt); return b;
  }

  function open(o) {
    const { g, surface, s, d, play } = o, C = g.coast, base = { height: C.hs, period: C.period, from: C.from }, L = Sea.live(g, { eta: 0 }), T = Tide.of({ tide: C.tide, regime: C.regime }), seed = Math.abs(hashOf(C.code)) % 9973, zero = C.level;
    const P = { sea: L, clock: 60, hours: 0, hold: 'fair', t: 0, weather: WX.of('fair'), frame, draw, boat, panel: null, boarded: null, say: '' };
    // It begins where the tide stood when the coast was handed over, on its way up.
    { const want = Number.isFinite(C.start) ? C.start : zero; let best = 1e9; for (let h = 0; h < 25; h += .05) { const q = level(h), e = Math.abs(q[0] - want) + (q[1] < 0 ? .15 : 0); if (e < best) { best = e; P.hours = h; } } }
    function level(h) { const e = Tide.sea(T, h), f = Tide.sea(T, h + .05), E = (q) => (typeof q === 'number' ? q : q.eta); return [E(e), (E(f) - E(e)) / .05]; }
    const now = () => { const q = level(P.hours); L.set(q[0] - zero, q[1]); }; now(); L.tick(0);
    const G = WX.ground(), R = { amount: 0, snow: false, fall: [0, -8, 0], vel: [0, 0, 0], centre: [0, 0, 0] }; let V = { wet: 0, puddle: 0, snow: 0, raining: 0, cover: 0, fog: 0, blow: 1.1, lights: new Float32Array(12), sound: { rain: 0, wind: .3 }, rain: null, fires: [], scars: [], wind: [0, 0], hose: null, rainbow: null, bolt: null }; const dry = V; let skyT = 9, own = null, mine = null, struck = -1, swell = { ...base }, mesh, mover = null, graphics = null, lastEye = null, top = null;
    surface.tide = { top: (x, z, h) => L.top(x, z, h), still: (x, z) => L.still(x, z), level: () => L.eta, get swims() { return s.mode === 'walk'; } };

    function frame(dt, time) {
      dt = Math.min(dt, .1); P.t += dt; if (P.clock) P.hours += dt * P.clock / 3600; now();
      // The weather: held still, or as it comes, and never a jump from one to another.
      const blown = play && o.render() && o.render().weather && o.render().weather.wind, to = blown ? { ...WX.of('fair'), wind: { speed: Math.hypot(blown[0], blown[1]), dir: (Math.atan2(-blown[0], blown[1]) * 180 / Math.PI + 360) % 360, gust: 0 } } : P.hold ? { ...WX.of(P.hold), wind: { ...WX.at(seed, P.t).wind, speed: WX.KINDS[P.hold].wind * 1.15 } } : WX.at(seed, P.t), w = P.weather, k = 1 - Math.exp(-dt / 5); for (const f of ['cover', 'rain', 'storm', 'fog', 'snow']) w[f] = lerp(w[f] || 0, to[f] || 0, k); const a = { ...to.wind, dir: C.from + (((to.wind.dir - C.from + 540) % 360) - 180) * .38 }; w.wind = w.wind && Number.isFinite(w.wind.speed) ? { ...a, speed: lerp(w.wind.speed, a.speed, k), dir: w.wind.dir + clamp(((a.dir - w.wind.dir + 540) % 360) - 180, -20, 20) * k } : { ...a }; { const r = w.wind.dir * Math.PI / 180; w.wind.x = -Math.sin(r) * w.wind.speed; w.wind.z = Math.cos(r) * w.wind.speed; } w.label = to.label;
      WX.soak(G, w, dt, .6); const goal = sea(base, w.wind), j = 1 - Math.exp(-dt / 24); for (const f of ['height', 'period', 'from']) swell[f] = lerp(swell[f], goal[f], j); L.wave = { height: swell.height, period: L.now ? L.wave.period : swell.period, from: swell.from }; if (Math.abs(swell.period - L.wave.period) > .8) L.wave.period = Math.round(swell.period * 2) / 2; L.wind = [w.wind.dir, w.wind.speed]; L.tick(dt); L.run = .25 + .22 * L.wave.height;
      if (play) { float_(dt); const r = o.render(); if (r) { r.sea = P; V = r.weather || dry; } return; } // a game's sky and weather are its own: only the sea is ours
      const calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches; let fl = 0; const st = WX.strike(seed, P.t, w.storm); if (st && st.n !== struck && P.t - st.t < 1) { struck = st.n; const A = root.OzoneAudio; if (A && A.effect) A.effect('thunder', { delay: st.delay, gain: clamp(1.15 - st.dist / 4800, .25, 1) }); } if (!calm) fl = WX.flash(seed, P.t, w.storm);
      const F = WX.fall(w, R.vel), eye = [s.x, s.y, s.z]; if (lastEye && dt > 0) for (let i = 0; i < 3; i++) R.vel[i] = lerp(R.vel[i], clamp((eye[i] - lastEye[i]) / dt, -40, 40), .2); lastEye = eye; R.amount = Math.max(w.rain, w.snow); R.snow = F.snow; R.fall = F.v; R.centre = eye; V.rain = R.amount > .01 ? R : null; V.wet = G.wet; V.puddle = G.puddle * .5; V.raining = w.rain; V.cover = w.cover; V.fog = w.fog; V.blow = clamp(w.wind.speed * .3, .4, 4); V.wind[0] = w.wind.x; V.wind[1] = w.wind.z; V.sound.rain = w.rain > .03 ? clamp(w.rain * 1.4, .12, 1.3) : 0; V.sound.wind = clamp(.1 + w.wind.speed / 13, 0, 1);
      sky(w, dt, fl); float_(dt); const r = o.render(); if (r) { r.weather = V; r.sea = P; if (r.wfx && !top) { top = new Float32Array(4).fill(-1e9); r.wfx.top(top, 2, s.x - 5e4, s.z - 5e4, 1e5); } } if (time && P.panel && !(Math.floor(time / 250) === P.told)) { P.told = Math.floor(time / 250); tell(); }
    }
    /** The sky the weather lays over the one that is chosen. */
    function sky(w, dt, fl) {
      const A = root.OzoneAtmosphere; if (!A || !A.blend) return; if (s.sky !== mine) { own = s.sky; skyT = 9; } skyT += dt; const plain = P.hold === 'fair' && w.cover < .45 && w.fog < .1; if (skyT < .5 && !(fl > 0)) return; skyT = 0; const bottom = own || root.AtmosphereStudio && root.AtmosphereStudio.current && root.AtmosphereStudio.current(); const under = bottom || A.compute('cumulus', null, 14); if (!under) return; if (plain && !(fl > 0)) { s.sky = mine = own; return; }
      let q = under; for (const [id, k, p] of WX.sky(w)) { const to = A.compute(id, p, q.hour, { flash: fl }); if (to) q = A.blend(q, to, k); } if (q === under) q = { ...under }; q.windDir = w.wind.dir; q.cloudSpeed = clamp(w.wind.speed * 1.6, 1, 26); if (fl > 0) q.flash = fl; s.sky = mine = q;
    }

    /* ---- the dory */
    const depth = (x, z) => L.still(x, z) - surface.height(x, z);
    const fits = (x, z, yaw) => { if (Math.max(Math.abs(x), Math.abs(z)) > surface.limit) return false; const a = Math.sin(yaw), b = -Math.cos(yaw); for (const t of [-1.9, 0, 2.3]) if (!(depth(x + a * t, z + b * t) > DRAUGHT)) return false; return !surface.blocked(x, z, 1.1) && !(surface.solids && surface.solids(x, z, 1)); };
    function float_(dt) {
      const B = P.dory; if (!B) return; const a = Math.sin(B.yaw), b = -Math.cos(B.yaw), at = (f, r) => { const x = B.x + a * f - b * r, z = B.z + b * f + a * r, h = surface.height(x, z), t = L.top(x, z, h); return Math.max(h + .2, t ? t.y : -1e9); };
      const bow = at(2, 0), aft = at(-2, 0), l = at(0, -.8), r = at(0, .8), k = 1 - Math.exp(-dt * 5); B.y = lerp(B.y ?? (bow + aft) / 2, (bow + aft + l + r) / 4, 1 - Math.exp(-dt * 9)); B.tip = lerp(B.tip || 0, clamp(Math.atan2(bow - aft, 4) + clamp(B.v, 0, 11) * .009, -.4, .4), k); B.roll = lerp(B.roll || 0, clamp(Math.atan2(l - r, 1.6) - B.turn * B.v * .03, -.5, .5), k);
      if (P.boarded !== B) B.v *= Math.exp(-dt); if (mover) { mover.x = B.x; mover.y = B.y; mover.z = B.z; mover.yaw = B.yaw; mover.tip = -B.tip; mover.roll = B.roll; const R_ = o.render(); if (R_) { R_.movers = R_.movers || []; if (!R_.movers.includes(mover)) R_.movers.push(mover); } }
    }
    function ride(input, dt) {
      const B = P.boarded; if (!B || s.mode !== 'walk') return leave(); if (s.fall) s.fall = null; const was = B.yaw; steer(B, input, dt); if (input.turn) s.yaw += input.turn * dt * 1.65; s.yaw += B.yaw - was;
      const gone = () => [B.x + (Math.sin(B.yaw) * B.v + Math.cos(B.yaw) * B.slip) * dt, B.z + (-Math.cos(B.yaw) * B.v + Math.sin(B.yaw) * B.slip) * dt]; let [x, z] = gone(); P.say = '';
      if (!fits(x, z, B.yaw)) { if (!fits(B.x, B.z, B.yaw) && B.v < 0) { /* backed off the ground it was left on by the tide */ } else { P.say = fits(B.x, B.z, was) ? 'Aground' : 'Aground: wait for the tide, or back off'; B.v *= -.15; B.slip = 0; B.yaw = was; B.turn = 0; x = B.x; z = B.z; } }
      B.x = x; B.z = z; const e = [x - Math.sin(B.yaw) * .75, z + Math.cos(B.yaw) * .75], dx = e[0] - s.x, dz = e[1] - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); s.speed = dt > 0 ? clamp((dx * n - dz * c) / dt, -16, 16) : 0; s.rideSlip = dt > 0 ? clamp((dx * c + dz * n) / dt, -16, 16) : 0; s.message = P.say;
    }
    const perch = surface.perch; surface.perch = (x, z, feet) => { const B = P.boarded; if (B) return { y: B.y + FREE - EYE + .05, vx: 0, vz: 0 }; return perch ? perch(x, z, feet) : null; };
    function leave() { const B = P.boarded; P.boarded = null; if (s.ride === ride) s.ride = null; s.rideSlip = 0; s.afloat = false; if (B) { B.v *= .3; s.speed = 0; } tell(); return false; }
    /** Into the dory (it is brought to the nearest water that floats it), or out of it. */
    function boat(on) {
      if (on === undefined) on = !P.boarded; if (!on) { leave(); return true; } let best = null;
      if (P.dory && Math.hypot(P.dory.x - s.x, P.dory.z - s.z) < 6) best = [P.dory.x, P.dory.z, P.dory.yaw];
      for (let r = 0; r <= 900 && !best; r += r < 60 ? 4 : 15) for (let i = 0; i < 24 && !best; i++) { const a = i / 24 * 6.2832 + r, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, y = Math.atan2(x - s.x, -(z - s.z)); if (depth(x, z) > .8 && fits(x, z, r ? y : s.yaw)) best = [x, z, r ? y : s.yaw]; }
      if (!best) { P.say = 'No water within reach will float a boat'; tell(); return false; } if (s.mode !== 'walk') o.mode('walk'); if (mesh === undefined) mesh = dory(); if (mesh && !mover) mover = { mesh, x: 0, y: 0, z: 0, yaw: 0, tip: 0, roll: 0, scale: 1, clean: true };
      const B = P.dory = P.dory || { v: 0, slip: 0, turn: 0 }; B.x = best[0]; B.z = best[1]; B.yaw = best[2]; B.v = B.slip = B.turn = 0; B.y = undefined; P.boarded = B; float_(.02); s.x = B.x - Math.sin(B.yaw) * .75; s.z = B.z + Math.cos(B.yaw) * .75; s.yaw = B.yaw; s.pitch = -.06; s.fall = null; s.eyeY = null; s.y = B.y + FREE + .05; s.ride = ride; s.afloat = true; P.say = ''; tell(); return true;
    }

    function draw(Q) { if (graphics === false) return false; if (!graphics) try { graphics = Sea.create(Q.gl, L, (x, z) => surface.height(x, z)); P.graphics = graphics; } catch (e) { console.warn('The live sea is not drawn', e); graphics = false; return false; } return graphics.draw({ ...Q, W: V, boat: P.dory }); }

    /* ---- what it says, and what is asked of it */
    let box = null; function tell() { if (!box) return; const e = L.eta + zero, r = L.rate, lo = T.lat, hi = T.hat; box.q('.ct-level').textContent = (e < 0 ? '−' : '') + Math.abs(e).toFixed(1) + ' m, ' + (Math.abs(r) < .03 * C.tide ? 'slack' : r > 0 ? 'rising' : 'falling'); box.q('.ct-wave').textContent = L.wave.height.toFixed(1) + ' m every ' + L.wave.period.toFixed(0) + ' s'; if (root.document.activeElement !== box.range) box.range.value = String(Math.round(1000 * clamp((e - lo) / Math.max(.01, hi - lo), 0, 1))); box.boat.textContent = P.boarded ? 'Leave the boat' : 'Take a boat'; box.boat.setAttribute('aria-pressed', String(!!P.boarded)); box.q('.ct-say').textContent = P.say || ''; }
    if (d && root.document) {
      const e = root.document.createElement('details'); e.className = 'coast-tide'; e.open = !(root.matchMedia && root.matchMedia('(max-width:700px)').matches);
      e.innerHTML = '<style>.coast-tide{position:absolute;left:14px;top:74px;z-index:5;width:214px;background:#10201bdd;color:#e8f2ec;border:1px solid #ffffff24;border-radius:8px;font:13px/1.35 system-ui,sans-serif}.coast-tide summary{cursor:pointer;padding:9px 12px;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:8px}.coast-tide summary::-webkit-details-marker{display:none}.coast-tide summary span{font-weight:400;color:#b9d2c6}.coast-tide .ct-in{display:grid;gap:8px;padding:2px 12px 12px}.coast-tide label{display:grid;grid-template-columns:62px 1fr;align-items:center;gap:8px;color:#b9d2c6}.coast-tide select,.coast-tide input{width:100%;min-width:0;margin:0}.coast-tide select{height:30px;background:#1c302a;color:#e8f2ec;border:1px solid #ffffff2e;border-radius:5px;font:inherit}.coast-tide button{height:34px;background:#1f5d48;color:#fff;border:0;border-radius:6px;font:inherit;cursor:pointer}.coast-tide button:hover{background:#27705a}.coast-tide :focus-visible{outline:2px solid #8fe0bd;outline-offset:1px}.coast-tide p{margin:0;color:#b9d2c6}.coast-tide .ct-say:empty{display:none}@media(max-height:510px){.coast-tide{top:58px}}.is-trip.talking .coast-tide{display:none}</style><summary>Tide <span class="ct-level"></span></summary><div class="ct-in"><label>Level <input class="ct-range" type="range" min="0" max="1000" step="1" aria-label="The level of the tide, from the lowest to the highest"></label><label>Clock <select class="ct-clock"></select></label><label>Weather <select class="ct-sky"></select></label><p>Waves <span class="ct-wave"></span></p><button type="button" class="ct-boat">Take a boat</button><p class="ct-say" role="status"></p></div>';
      const q = (c) => e.querySelector(c); d.append(e); box = { e, q, range: q('.ct-range'), boat: q('.ct-boat') }; P.panel = e; for (const [v, n] of CLOCKS) q('.ct-clock').add(new root.Option(n, v)); q('.ct-clock').value = String(P.clock); for (const k of SKIES) q('.ct-sky').add(new root.Option(k ? WX.KINDS[k].label : 'As it comes', k)); q('.ct-sky').value = P.hold;
      const back = () => { const c = d.querySelector('.scene'); if (c) c.focus({ preventScroll: true }); };
      q('.ct-clock').onchange = (v) => { P.clock = +v.target.value; back(); }; q('.ct-sky').onchange = (v) => { P.hold = v.target.value; back(); }; box.boat.onclick = () => { boat(); back(); };
      // The level is set by hand: the clock goes to when it next stands there, and is held.
      box.range.oninput = () => { const want = lerp(T.lat, T.hat, box.range.value / 1000); let best = 1e9, at = P.hours; for (let h = 0; h < 380; h += .1) { const e_ = Math.abs(level(P.hours + h)[0] - want) + h * 1e-4; if (e_ < best) { best = e_; at = P.hours + h; } } P.hours = at; P.clock = 0; q('.ct-clock').value = '0'; now(); tell(); };
      for (const n of ['keydown', 'pointerdown']) e.addEventListener(n, (v) => v.stopPropagation()); tell();
    }
    P.tell = tell; return P;
  }
  const hashOf = (t) => { let h = 7; for (const c of String(t)) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };
  return { of, open, sea, steer, dory, CLOCKS, SKIES, DRAUGHT };
});
