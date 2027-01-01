/* PIGEON CITY — THE WEATHER, AND FIRE (4.7). The sky over the city changes as the game goes on (weather.js): cloud builds, it rains, a storm
 * passes with its lightning and thunder, fog lies some mornings, and in a cold city it snows. The ground gets wet, pools and dries; tyres hold
 * less; people put up umbrellas and stay in. And things burn (fire.js): what the player sets light to (the furniture of the street, a parked car,
 * dry grass, a ground-floor window), and a car after a hard enough crash;
 * it spreads to what stands near and down the wind, the rain holds it down, a broken hydrant puts it out, and so does the engine that comes.
 *   const E = PigeonElements.create(o)   o: what play.js lends it: { g, seed, movers, rnd, el, y, note, pay, saved, s, render, surface, busy, push }
 *   E.tick(dt, inside) · E.key(e) → taken (T: set light to what is before you; Y: hold another weather, for a look at it; U: night, or day) · E.attach(d) ·
 *   E.sky, E.paintSky(id | null) → the kind of sky the player has chosen (4.10), or null: the game's own · SKIES() → [[id, name]] to choose from
 *   E.light() · E.next() · E.hits(list, by) · E.pack() → what is saved · E.reset() · E.w (the weather now), E.G (the ground), E.fire
 *   PigeonElements.approach(roads, x, z) → the way an engine comes to a place along the nearest street; price(kind, how); CYCLE: pure, tested */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('../../weather.js') : root.OzoneWeather, node ? require('../../fire.js') : root.OzoneFire, node ? require('../../weatherfx.js') : root.OzoneWeatherFx, node ? require('../../cityworks.js') : root.OzoneCityWorks, node ? require('../../buildings.js') : root.OzoneBuildings); if (node) module.exports = api; else root.PigeonElements = api; })(typeof self === 'object' ? self : this, function (root, WX, FR, WF, WK, BK) {
  'use strict';
  const TAU = Math.PI * 2, K = BK.SKIN, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
  /** What a debug key holds the weather at, in turn; null: as it comes. */
  const CYCLE = [null, 'rain', 'storm', 'fog', 'snow', 'overcast', 'clear'];
  /* THE CLOCK (4.7.1). The day goes by: an hour of it in a minute, so a day and a night in twenty-four. It can be stopped, and turned at once to
   * night or to day, which it does by running the hours through in a few seconds. c: { h (0–24), run, to (the hour it is being turned to, or null) }. */
  const DAY = 1 / 60, SWEEP = 2.4, DAWN = 6, DUSK = 19.5;
  const sunUp = (h) => h >= DAWN && h < DUSK;
  /** c after dt seconds → whether it is still being turned. */
  function advance(c, dt) {
    if (c.to != null) { const left = ((c.to - c.h) % 24 + 24) % 24, d = SWEEP * dt; if (d >= left) { c.h = c.to; c.to = null; } else c.h = (c.h + d) % 24; return c.to != null; }
    if (c.run) c.h = (c.h + DAY * dt) % 24; return false;
  }
  /** What the clock's face says at h: { text '14:05', k: 'dawn' | 'day' | 'dusk' | 'night', part: how far through the day or the night 0–1 }. */
  function face(h) {
    h = ((h % 24) + 24) % 24; const m = Math.floor(h * 60 + 1e-6), text = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), d = sunUp(h);
    return { text, k: h >= DAWN - 1 && h < DAWN + 1.5 ? 'dawn' : h >= DUSK - 1.5 && h < DUSK + 1 ? 'dusk' : d ? 'day' : 'night', part: d ? (h - DAWN) / (DUSK - DAWN) : ((h - DUSK + 24) % 24) / (24 - DUSK + DAWN) };
  }
  /** What setting light to a thing pays (score.js: mayhem), and what its catching from another pays: half. */
  const PRICE = { grass: 10, litter: 10, bags: 20, planter: 20, bin: 30, wheelie: 30, newsbox: 30, crate: 30, fence: 30, bench: 40, picnic: 40, pallets: 40, drum: 40, lumber: 50, junk: 50, tyres: 60, tree: 60, dumpster: 70, shed: 90, window: 100, car: 150 };
  const NAME = { grass: 'Dry grass', litter: 'Litter', bags: 'Garbage', planter: 'Planter', bin: 'Litter bin', wheelie: 'Wheelie bin', newsbox: 'News box', crate: 'Crate', fence: 'Fence', bench: 'Bench', picnic: 'Picnic table', pallets: 'Pallets', drum: 'Drum', lumber: 'Lumber', junk: 'Junk', tyres: 'Tyres', tree: 'Tree', dumpster: 'Dumpster', shed: 'Shed', window: 'Window', car: 'Car' };
  const price = (kind, how) => { const p = PRICE[FR.fuelOf(kind)] || 0; return how === 'spread' || how === 'spot' ? Math.max(5, Math.round(p / 10) * 5) : p; };
  const HOT = ['Too hot. Step back.', 'That is what fire is like.', 'Your eyebrows will grow back.'], BARREN = /beach|dune|desert|mudflat|outcrop|bare|wavecut|erg|reg|plowed|marsh|bog|fen|swamp|tundra|lichen/;

  /* ------------------------------------------------------------------------------------------------ how an engine comes */
  /** Along the street nearest to (x, z): from up to `far` m away to `short` m before it, on the right of the road. roads: [{ line: [[x, z]], half }].
   *  → { from, to, end (metres along it; it goes on to `end` afterwards), dir (±1), at(s) → [x, z, yaw] } or null where no street is within 70 m. */
  function approach(roads, x, z, o = {}) {
    const far = o.far || 170, short = o.short || 10; let best = null, bd = 70;
    for (const r of roads || []) { const L = r.line; if (!L || L.length < 2 || r.rail) continue; let s = 0; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], dx = L[i][0] - ax, dz = L[i][1] - az, l = Math.hypot(dx, dz) || 1e-6, t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; best = { r, s: s + t * l }; } s += l; } }
    if (!best) return null; const L = best.r.line, cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    const len = cum[cum.length - 1], dir = best.s >= len - best.s ? 1 : -1, from = dir > 0 ? Math.max(0, best.s - far) : Math.min(len, best.s + far), to = dir > 0 ? Math.max(from, best.s - short) : Math.min(from, best.s + short), end = dir > 0 ? Math.min(len, best.s + 140) : Math.max(0, best.s - 140), side = Math.min(2.2, (best.r.half || 4) * .45);
    const at = (s) => { s = clamp(s, 0, len); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const l = Math.max(1e-6, cum[i] - cum[i - 1]), u = (s - cum[i - 1]) / l, dx = (L[i][0] - L[i - 1][0]) / l * dir, dz = (L[i][1] - L[i - 1][1]) / l * dir; return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * u - dz * side, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * u + dx * side, Math.atan2(dx, -dz)]; };
    return { from, to, end, dir, len, off: bd, near: best.s, at };
  }

  /* ------------------------------------------------------------------------------------------------ what is seen of it */
  const once = (f) => { let v = null; return () => v || (v = f()); };
  const ENGINE = 17, DECK = [-.6, 3.25]; // cityactivity.js CARS: the fire engine; where on it the water comes from: along it, and how high
  /** The fire brigade's engine where the photographed ones (carpack.js) have not been read: 8 m of it, its front to +z. */
  const engine = () => { const M = WK.maker(), red = [.74, .05, .04], dark = [.07, .07, .075], white = [.93, .93, .9], steel = [.7, .71, .74]; M.at(0, 0, 0, 0);
    M.box(-1.15, 1.15, .42, .95, -4, 4, dark, K.steel, [0, .3, 1], true); M.box(-1.25, 1.25, .95, 3, -4, 1.2, red, K.paint, [0, .7, 1]); M.box(-1.25, 1.25, .95, 2.62, 1.2, 4, red, K.paint, [0, .7, 1]);
    M.box(-1.27, 1.27, 1.38, 1.56, -4.02, 4.02, white, K.paint, [0, .5, 1]); M.box(-1.1, 1.1, 1.72, 2.42, 4, 4.03, [.1, .14, .18], K.glass); for (const x of [-1, 1]) { M.box(x * 1.255 - .01, x * 1.255 + .01, 1.72, 2.4, 1.5, 3.7, [.1, .14, .18], K.glass); for (const z of [-3, -1.7, -.4]) M.box(x * 1.26 - .01, x * 1.26 + .01, 1.7, 2.8, z - .5, z + .5, steel, K.corrugated, [0, .4, 1]); for (const z of [-2.7, 2.75]) M.box(x * 1.02 - .16, x * 1.02 + .16, 0, 1, z - .5, z + .5, [.035, .035, .04], K.paint, [0, .1, 1]); }
    for (const x of [-.4, .4]) M.bar([x, 3.12, -3.9], [x, 3.12, 2.3], .05, steel, K.steel); for (let i = 0; i < 13; i++) M.bar([-.4, 3.12, -3.8 + i * .5], [.4, 3.12, -3.8 + i * .5], .035, steel, K.steel);
    M.box(-.14, .14, 3, 3.4, .55, .85, steel, K.steel); M.bar([0, 3.35, .7], [0, 3.6, 1.5], .07, steel, K.steel); for (const [x, k] of [[-.7, 0], [.7, .5]]) M.turned(x, 2.9, [[.12, 2.62], [.2, 2.8], [.1, 3]], 8, [1, .1, .07], K.lamp, [2.4, .55, k]);
    for (const x of [-.8, .8]) M.box(x - .16, x + .16, 1.05, 1.25, 4, 4.04, [1, .95, .8], K.lamp, [1.6, 0, 0]); return M.mesh(); };
  /** What is left of a car that has burnt: its shell, black. */
  const hulk = () => { const M = WK.maker(), c = [.05, .046, .042], r = [.2, .09, .04]; M.at(0, 0, 0, 0); M.box(-.86, .86, .28, .82, -2.1, 2.1, c, K.steel, [0, .1, 1], true); M.box(-.8, .8, .82, .9, -2.05, -.9, r, K.steel, [0, .1, 1]); M.box(-.8, .8, .82, .9, 1, 2.05, r, K.steel, [0, .1, 1]);
    for (const [x, z] of [[-.74, -.85], [.74, -.85], [-.7, .9], [.7, .9]]) M.bar([x, .82, z], [x * .9, 1.36, z + (z < 0 ? .25 : -.3)], .045, c, K.steel); M.box(-.68, .68, 1.34, 1.4, -.62, .62, c, K.steel, [0, .1, 1], true);
    for (const x of [-1, 1]) for (const z of [-1.35, 1.35]) M.box(x * .8 - .1, x * .8 + .1, 0, .5, z - .27, z + .27, [.11, .11, .11], K.steel, [0, .1, 1]); return M.mesh(); };
  /** What is left of anything else: a low black heap, a few sticks standing out of it. One metre across; it is scaled. */
  const heap = () => { const M = WK.maker(), c = [.045, .042, .04]; M.at(0, 0, 0, 0); M.turned(0, 0, [[.52, 0], [.4, .1], [.2, .19], [.02, .22]], 9, c, K.gravel, [0, .1, 1]); M.turned(.2, .12, [[.2, 0], [.1, .12], [.01, .14]], 7, [.07, .065, .06], K.gravel, [0, .1, 1]);
    M.bar([-.25, .05, .1], [-.05, .5, .22], .03, c, K.wood); M.bar([.1, .05, -.25], [.3, .38, -.12], .025, c, K.wood); M.bar([-.4, .04, -.2], [.25, .1, .3], .03, [.08, .07, .06], K.wood); return M.mesh(); };
  /** An umbrella held up: its top a little over two metres. */
  const umbrella = (col) => () => { const M = WK.maker(), n = 8, R = .58; M.at(0, 0, 0, 0); for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2, P = [[.2, 2.2, .1], [.2 + R * Math.cos(a), 1.98, .1 + R * Math.sin(a)], [.2 + R * Math.cos(b), 1.98, .1 + R * Math.sin(b)]], c = col.map((v) => v * (i % 2 ? 1 : .86)); M.face(P, c, K.paint, [0, .3, 1], [Math.cos(m), 2, Math.sin(m)]); M.face([P[0], P[2], P[1]], c.map((v) => v * .6), K.paint, [0, .1, 1], [-Math.cos(m), -2, -Math.sin(m)]); }
    M.bar([.2, 1.22, .1], [.2, 2.2, .1], .012, [.2, .2, .21], K.steel); return M.mesh(); };
  const MESH = { engine: once(engine), hulk: once(hulk), heap: once(heap), umbrella: [[.05, .05, .06], [.08, .12, .3], [.62, .08, .08], [.85, .68, .1], [.12, .32, .2], [.5, .5, .52]].map((c) => once(umbrella(c))) };

  /** The skies a player may have over the city (atmosphere.js): all of them but the one under water and the plain engine's. */
  const SKIES = () => { const A = root.OzoneAtmosphere; return A ? A.SKIES.filter((q) => !q.engine && q.id !== 'underwater').map((q) => [q.id, q.name]) : []; };
  function create(o) {
    const { g, movers, rnd, note, pay } = o, seed = o.seed || 1, A = () => root.OzoneAudio, sound = (n, q) => { const a = A(); if (a && a.effect) a.effect(n, q); }, calm = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches);
    const add = (m) => { movers.push(m); return m; }, drop = (m) => { const i = movers.indexOf(m); if (i >= 0) movers.splice(i, 1); };
    const fire = FR.create({ rnd }), G = WX.ground(), E = { clock: { h: o.saved && Number.isFinite(o.saved.hour) ? o.saved.hour : null, run: !(o.saved && o.saved.run === false), to: null }, flip, pause, t: o.saved && o.saved.t || 0, hold: o.saved && CYCLE.includes(o.saved.hold) ? o.saved.hold : null, w: WX.at(seed, 0), G, fire, sky: o.saved && typeof o.saved.sky === 'string' ? o.saved.sky : null, paintSky, tick, key, attach, reset, pack, hits, light, next, CYCLE };
    // What the picture is given of it (islandflight.js render.weather; weatherfx.js draws the rest): kept, and changed each frame.
    const R = { amount: 0, snow: false, fall: [0, -8, 0], vel: [0, 0, 0], centre: [0, 0, 0] }, V = { wet: 0, puddle: 0, snow: 0, raining: 0, blow: 1.1, lights: new Float32Array(12), sound: { rain: 0, wind: .3 }, rain: null, fires: fire.fires, scars: fire.scars, wind: [0, 0], hose: null, rainbow: null, bolt: null };
    const HOSE = { from: [0, 0, 0], to: [0, 0, 0] }, BOW = { k: 0, sun: [0, 1, 0] }, BOLT = { x: 0, y: 0, z: 0, k: 0, seed: 0, high: 900 }, jets = [], env = { wind: V.wind, rain: 0, wet: 0, fuels: null, jets, base: null };
    let skyH = null, U = null, hk = E.hold ? 1 : 0, held = E.hold, struck = -1, skyOn = false, skyAsk = null, wrapped = null, wrapOf = null, eye = null, thin = 1, hot = 0, pop = 0, lit = 0, told = 0, cars = 0, crash = 0, tried = -9, mine = null, keep = null, grass = 0, hour0 = null, flee = 0, coverAt = null, pending = null, row = 0, under = false;
    const N = 44, SIZE = 55, map = new Float32Array(N * N), next_ = new Float32Array(N * N), probe = {};
    const remains = [], brollies = MESH.umbrella.map((m, i) => []), luck = new WeakMap(), ids = new WeakMap(), near_ = new WeakMap(); let idn = 0, truck = null, path = null;
    const idOf = (q) => { let k = ids.get(q); if (!k) ids.set(q, k = ++idn); return k; };

    /* ---- the sky */
    /** What the weather lays over the sky. Over one the player has chosen, cloud alone does not hide it: only what falls, or a fog, does. */
    function layers(w) { const L = WX.sky(w); if (!E.sky || E.hold) return L; const k = clamp(Math.max(w.rain * 3, w.snow * 3, w.storm * 2), 0, 1); return L.map(([id, a, p]) => [id, id === 'fog' ? a : a * k, p]).filter((q) => q[1] > .01); }
    /** (4.10) The sky as the player would have it, like the weather; null: the game's own again. It begins at its own hour, and the day goes on from there. */
    let select = null, ours = null, laid = false; function lay() { const s = o.s; if (!select || !s || !s.skyAt) return false; select.value = E.sky || ours; skyH = null; skyOn = false; mine = null; keep = null; return true; }
    function paintSky(id) {
      const A = root.OzoneAtmosphere, look = id && A ? A.byId(id) : null; if (id && !look) return false; E.sky = look ? id : null; lay(); const at = look || (A && ours && A.byId(ours));
      if (at && Number.isFinite(at.hour)) { E.clock.h = at.hour; E.clock.to = null; } note(look ? 'The sky: ' + look.name + '. It begins at ' + face(look.hour).text + (E.clock.run ? ', and the day goes on from there.' : '.') : 'The sky is the game’s to decide again.'); return true;
    }
    function skyTick(w, fl) {
      const s = o.s, AM = root.OzoneAtmosphere; if (!s || !AM || !s.skyAt) return;
      // A game may ask for the same sky at another hour (strange.js); the weather is laid over whatever hour that is.
      if (!laid && select) { if (select.value !== E.sky) ours = select.value; laid = !E.sky || lay(); }
      if (wrapOf !== s) { wrapOf = s; const own = s.skyAt; wrapped = own; s.skyAt = (h) => { skyAsk = h; own(h); }; }
      const ask = skyAsk != null ? skyAsk : E.clock.h, base = () => { if (s.sky !== mine) keep = s.sky; s.sky = null; wrapped(ask); if (!s.sky) s.sky = keep; skyH = ask; return s.sky; }; // a game's own hour first (strange.js), else the clock's
      const L = layers(w); if (!L.length && fl <= 0) { if (skyOn) { skyOn = false; base(); } else if (ask != null && (skyH == null || Math.abs(ask - skyH) > .012)) base(); /* the plain sky, as the hours go */ if (s.sky) { s.sky.windDir = w.wind.dir; s.sky.cloudSpeed = clamp(w.wind.speed * 1.6, 1, 26); } return; }
      skyOn = true; let sky = base(); if (!sky) return; const moon = root.nightMoon && root.nightMoon(.5), x = { flash: fl, glow: moon ? moon.glow ?? .55 : .55, moonOff: !!(moon && moon.off), moonGain: moon ? moon.gain ?? 1 : 1 };
      for (const [id, k, p] of L) { const to = AM.compute(id, p, sky.hour, x); if (to) sky = AM.blend(sky, to, k); }
      sky.windDir = w.wind.dir; sky.cloudSpeed = clamp(w.wind.speed * 1.6, 1, 26); sky.lightning = 0; if (fl > 0) sky.flash = fl; s.sky = mine = sky;
    }

    /* ---- what the rain lands on (weatherfx.js: the cover map), a few rows a frame */
    const topAt = (x, z) => { const S = o.surface, q = S.sample(x, z, probe); let top = Math.max(q.y, q.renderY ?? -1e9); const hit = S.wallHit && S.wallHit(x, z, .02); if (hit && hit.building && hit.building.height > 1.5) top = Math.max(top, S.sample(hit.building.x, hit.building.z, probe).y + (hit.building.height || 6)); return top; };
    function coverTick(cx, cz) {
      const fx = o.render && o.render.wfx; if (!fx || !o.surface) return; const x0 = Math.round(cx / 6) * 6 - SIZE / 2, z0 = Math.round(cz / 6) * 6 - SIZE / 2;
      if (!pending && (!coverAt || coverAt[0] !== x0 || coverAt[1] !== z0)) { pending = [x0, z0]; row = 0; }
      if (!pending) return; const to = Math.min(N, row + 5); WF.cover(N, pending[0], pending[1], SIZE, topAt, next_, row, to); row = to;
      if (row >= N) { map.set(next_); coverAt = pending; pending = null; fx.top(map, N, coverAt[0], coverAt[1], SIZE); }
    }
    const coverHere = (x, z) => { if (!coverAt) return -1e9; const i = Math.floor((x - coverAt[0]) / SIZE * N), j = Math.floor((z - coverAt[1]) / SIZE * N); return i < 0 || j < 0 || i >= N || j >= N ? -1e9 : map[j * N + i]; };

    /* ---- what could burn near a place */
    const land = () => root.OzoneIsland && root.OzoneIsland.names || [];
    /** Whether grass grows at a place and is dry enough to think of. */
    function grassy(x, z) { const S = o.surface, q = S.sample(x, z, probe); if (q.paved || q.road < 2.6 || q.depth > -.05 || q.deck > -Infinity || q.lake || BARREN.test(land()[q.biome] || '')) return null; if (S.blocked(x, z, .5)) return null; return q.y; }
    function fuels(x, z, r) {
      const out = [], rd = o.render, life = rd && rd.life; if (o.s && Math.hypot(x - o.s.x, z - o.s.z) > 260) return out; // nothing catches where nobody is to see it
      for (const q of WK.near(g, x, z, r, o.y)) { const p = q.ref.prop, k = p.pole ? null : p.kind; if (!FR.fuelOf(k) || Math.hypot(q.x - x, q.z - z) > r) continue; out.push({ x: q.x, y: q.y, z: q.z, kind: k, key: 'p' + idOf(p) + '/' + q.ref.i, ref: { prop: q.ref }, scale: clamp(.6 + Math.max(q.he[0], q.he[2]) * .7, .6, 1.5) }); }
      if (life) for (const q of life.near(x, z, r)) if (q.kind === 'parked' && q.ref && q.ref.set && !q.ref.set.has(q.ref.k)) out.push({ x: q.x, y: q.y, z: q.z, kind: 'car', key: 'k' + q.ref.k, ref: { park: q } });
      if (rd && rd.loose) for (const b of rd.loose.bodies) if ((b.kind === 'car' || b.kind === 'parked') && b.c && Math.hypot(b.c[0] - x, b.c[2] - z) < r) out.push({ x: b.c[0], y: o.y(b.c[0], b.c[2]), z: b.c[2], kind: 'car', key: 'b' + idOf(b), ref: { body: b } });
      // Grass, where it grows, two metres at a time: a fire in a field goes across it as a front.
      if (G.snow < .15) for (let i = Math.floor((x - r) / 2); i <= Math.floor((x + r) / 2); i++) for (let j = Math.floor((z - r) / 2); j <= Math.floor((z + r) / 2); j++) { const gx = i * 2 + 1, gz = j * 2 + 1; if (Math.hypot(gx - x, gz - z) > r || fire.burnt.has('g' + i + '/' + j)) continue; const gy = grassy(gx, gz); if (gy != null) out.push({ x: gx, y: gy, z: gz, kind: 'grass', key: 'g' + i + '/' + j, ref: null }); }
      return out;
    }
    env.fuels = fuels;

    /* ---- setting light to something */
    function light() {
      const s = o.s; if (!s || o.busy || E.inside) return false; if (s.mode !== 'walk') { note('Not from in here. Get out first.'); return true; } if (E.t - tried < .7) return true; tried = E.t;
      const a = s.yaw + (s.orbit || 0), ax = s.x + Math.sin(a) * 1.5, az = s.z - Math.cos(a) * 1.5; let best = null, far = 3.2;
      for (const q of fuels(ax, az, 3)) { if (q.kind === 'grass') continue; const d = Math.hypot(q.x - ax, q.z - az) - (q.kind === 'car' ? 1.4 : 0); if (d < far) { far = d; best = q; } }
      if (!best) { const gy = grassy(ax, az); if (gy != null) best = { x: ax, y: gy, z: az, kind: 'grass', key: 'g' + Math.floor(ax / 2) + '/' + Math.floor(az / 2), ref: null }; }
      // A wall: what is behind its nearest window, then. The fire stands at the wall, a little above the ground.
      if (!best && o.surface.blocked(ax, az, .25)) { const hit = o.surface.wallHit && o.surface.wallHit(ax, az, .3), b = hit && hit.building; if (b && b.height > 2.5) { const k = hit.depth - .3 + .35, x = ax + hit.nx * k, z = az + hit.nz * k; best = { x, y: o.y(x, z) + 1.3, z, kind: 'window', key: 'w' + Math.round(x / 3) + '/' + Math.round(z / 3), ref: null }; } }
      if (!best) { note('Nothing here will take a light.'); return true; }
      const wet = Math.max(G.wet * (under ? .3 : 1), G.snow > .15 ? 1 : 0, E.w.rain * (under ? 0 : 1)), f = fire.ignite(best, { wet, by: 'me' });
      if (!f) { note(fire.burnt.has(best.key) ? 'There is nothing left of it to burn.' : fire.fires.some((q) => q.key === best.key && q.state === 'burning') ? 'It is burning already.' : wet > .3 ? 'Too wet. It smokes, and goes out.' : 'It will not take.'); return true; }
      sound('whoosh'); pay(price(f.kind), 'Arson: ' + NAME[f.kind].toLowerCase(), 'mayhem'); if (!lit++) note('It catches. Step back: the wind is from the ' + ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(E.w.wind.dir / 45) % 8] + '.'); return true;
    }
    /** What the player has run into (islandflight.js onHits): a car struck hard enough may catch. */
    function hits(list, by) { if (by !== 'drive' && by !== 'chain' && by !== 'power') return; for (const h of list) if ((h.kind === 'car' || h.kind === 'parked' || h.kind === 'bus') && (h.speed || 0) > 15 && rnd() < .4) crash = .8; }
    function crashed() {
      const s = o.s, rd = o.render; if (!rd || !rd.loose) return; let best = null, far = 16; for (const b of rd.loose.bodies) if ((b.kind === 'car' || b.kind === 'parked') && b.c) { const d = Math.hypot(b.c[0] - s.x, b.c[2] - s.z); if (d < far && !fire.burnt.has('b' + idOf(b))) { far = d; best = b; } }
      if (!best) return; const f = fire.ignite({ x: best.c[0], y: o.y(best.c[0], best.c[2]), z: best.c[2], kind: 'car', key: 'b' + idOf(best), ref: { body: best } }, { wet: E.w.rain * .5, by: 'crash' });
      if (f) { sound('whoosh'); pay(60, 'Up in flames', 'mayhem'); if (!cars++) note('That one is on fire.'); }
    }

    /* ---- what a fire does */
    function left(f) { // what is left when it has burnt out
      const r = f.ref, rd = o.render; if (!r) return;
      if (r.prop) { if (rd && rd.take && !(r.prop.prop.off && r.prop.prop.off.has(r.prop.i))) rd.take(r.prop); remains.push(add({ mesh: MESH.heap(), x: f.x, y: f.y, z: f.z, yaw: rnd() * TAU, scale: clamp(f.size * 1.5, .8, 2.6), clean: true })); }
      else if (r.park) { if (rd && rd.life) rd.life.remove(r.park.ref); remains.push(add({ mesh: MESH.hulk(), x: f.x, y: f.y, z: f.z, yaw: (r.park.h || 0) + Math.PI / 2, scale: 1, clean: true })); }
      while (remains.length > 40) drop(remains.shift());
    }
    function fireTick(dt, w) {
      const s = o.s, rd = o.render; env.rain = w.rain; env.wet = Math.max(G.wet, G.snow > .15 ? 1 : 0); jets.length = 0; if (rd && rd.fx && rd.fx.jets) for (const j of rd.fx.jets) jets.push({ x: j.x, z: j.z, r: 7.5 });
      // Somebody rings the brigade if a street is near: where they come from is the far end of the way they take.
      env.base = null; if (fire.burning && !fire.crew) { const f = fire.fires.reduce((a, b) => (b.state === 'burning' && (!a || b.size * b.heat > a.size * a.heat) ? b : a), null); if (f) { path = approach(g.roads, f.x, f.z); if (path) { const p = path.at(path.from); env.base = { x: p[0], z: p[1] }; } } }
      if (!fire.fires.length && !fire.crew && !fire.scars.length) return;
      for (const f of fire.fires) if (f.ref && f.ref.body && f.ref.body.c && f.state !== 'out') { f.x = f.ref.body.c[0]; f.z = f.ref.body.c[2]; f.y = Math.max(o.y(f.x, f.z), f.ref.body.c[1] - .7); }
      for (const e of fire.step(dt, env)) {
        const f = e.fire; if (f && f.kind === 'window' && (e.type === 'burnt' || e.type === 'doused') && fire.scars.length) fire.scars[fire.scars.length - 1].y = o.y(f.x, f.z); // what a window leaves is on the pavement under it
        if (e.type === 'spread' || e.type === 'spot') { if (f.kind === 'grass' && e.type === 'spread') { if (++grass % 8 === 0) pay(20, 'A grass fire', 'mayhem'); } else { pay(price(f.kind, e.type), (e.type === 'spot' ? 'A spark lands: ' : 'It spreads: ') + NAME[f.kind].toLowerCase(), 'mayhem'); sound('whoosh'); } }
        else if (e.type === 'burnt') left(f); else if (e.type === 'doused') { sound('sizzle'); f.steam = true; if (e.by === 'rain' && !told++) note('The rain has put it out.'); }
        else if (e.type === 'call') { sound('brigade'); note('Somebody has rung the fire brigade.'); } else if (e.type === 'here') sound('brigade');
      }
      for (const f of fire.fires) { f.smoke = f.state === 'burning' ? Math.max(f.heat, .3) : f.state === 'embers' ? .45 * clamp(f.glow / 8, 0, 1) : 0; if (f.state === 'burning') f.steam = f.wet > .6; }
      for (const q of fire.scars) q.glow = q.glow == null ? 1 : Math.max(0, q.glow - dt / 30);
      // The heat: on foot it pushes one back out of it, and says so.
      if (s && s.mode === 'walk') { const H = fire.heatAt(s.x, s.z); if (H.heat > .32) { if (o.push) o.push(H.nx, H.nz, .12); hot += dt; if (H.heat > .7 && hot > 0) { hot = -9; note(HOT[Math.floor(rnd() * HOT.length) % HOT.length]); } } }
      // What is heard of the nearest one.
      let nearest = 60, loud = 0; if (s) for (const f of fire.fires) if (f.state === 'burning') { const d = Math.hypot(f.x - s.x, f.z - s.z); if (d < nearest) { nearest = d; loud = f.heat * clamp(f.size, .5, 2) * .6; } }
      if (nearest < 45) { const k = (1 - nearest / 45) ** 2 * loud; pop -= dt; if (pop <= 0) { pop = .04 + rnd() * .22; sound('crackle', clamp(k * 1.6, 0, 1)); } if (k > .25) sound('roar', clamp(k, 0, 1)); }
      crewTick(dt); if (fire.burning && rd && rd.life) fleeTick(dt);
    }
    /** The engine, where the crew of fire.js is. */
    function crewTick(dt) {
      const C = fire.crew; V.hose = null; const cars = o.engines, out = () => { if (truck) { drop(truck); const i = cars ? cars.indexOf(truck) : -1; if (i >= 0) cars.splice(i, 1); } truck = null; }; if (!C || !path) { out(); return; }
      // (4.10.1) The engine of the streets' own cars, driven from here (cityactivity.js sent): its lights flash, its wheels turn, traffic waits for it. Once it is
      // knocked off the road it is a wreck like any other, and the next one comes.
      if (truck && truck.sent && !cars.includes(truck)) { truck = null; if (C.state !== 'going') note('That was the fire engine. They are sending another.'); fire.crew = null; return; }
      const P = cars && o.render && o.render.pack, rides = !!(P && P.on && P.cars.length > ENGINE); if (truck && rides && !truck.sent) out(); /* they have been read since */ if (!truck) { truck = rides ? { sent: true, x: 0, z: 0, h: 0, v: 0, spin: 0, model: ENGINE, variant: Math.floor(rnd() * 3) } : add({ mesh: MESH.engine(), x: 0, y: 0, z: 0, yaw: 0, clean: true }); if (rides) truck.fresh = true; }
      let sAt = path.to; if (C.state === 'coming') { const u = clamp(C.t / C.eta, 0, 1); sAt = lerp(path.from, path.to, 1 - (1 - u) * (1 - u)); } else if (C.state === 'going') sAt = path.to + path.dir * Math.min(Math.abs(path.end - path.to), 1.1 * C.t * C.t);
      const p = path.at(sAt), base = o.y(p[0], p[1]); if (truck.sent) { const went = truck.fresh ? 0 : Math.hypot(p[0] - truck.x, p[1] - truck.z); truck.v = dt > 0 ? Math.min(30, went / dt) : 0; truck.spin = (truck.spin + went / .5) % TAU; truck.h = p[2] - Math.PI / 2; if (truck.fresh) { truck.fresh = false; cars.push(truck); } } else truck.y = base; truck.x = p[0]; truck.z = p[1]; truck.yaw = p[2]; truck.hidden = C.state === 'going' && Math.abs(sAt - path.end) < .5 && C.t > 4; if (truck.sent && truck.hidden) { const i = cars.indexOf(truck); if (i >= 0) cars.splice(i, 1); }
      if (C.state === 'hose' && C.at) { const k = truck.sent ? DECK : [1.5, 3.6]; HOSE.from[0] = truck.x + Math.sin(truck.yaw) * k[0]; HOSE.from[1] = base + k[1]; HOSE.from[2] = truck.z - Math.cos(truck.yaw) * k[0]; HOSE.to[0] = C.at.x; HOSE.to[1] = (C.at.y || base) + .4; HOSE.to[2] = C.at.z; V.hose = HOSE; if (rnd() < dt * 3) sound('sizzle'); }
    }
    /** People do not walk into a fire: who comes toward one turns and runs. */
    function fleeTick(dt) {
      flee -= dt; if (flee > 0) return; flee = .4; const s = o.s, life = o.render.life;
      for (const f of fire.fires) { if (f.state !== 'burning' || Math.hypot(f.x - s.x, f.z - s.z) > 90) continue; for (const q of life.near(f.x, f.z, 15 + f.size * 3)) { if (q.kind !== 'person' || !q.ref || !q.ref.o || q.ref.o.dir == null) continue; const p = q.ref.o, d = Math.hypot(q.x - f.x, q.z - f.z), was = near_.get(p); near_.set(p, d); if (p.talk || p.stay) continue; p.pause = 0; p.v = Math.max(p.v || 0, 3.4); if (was != null && d < was - .05) { p.dir = -p.dir; near_.set(p, d - 1); if (d < 9) sound('scream'); } } }
    }

    /* ---- people in the rain */
    function folkTick(dt, w) {
      const rd = o.render, life = rd && rd.life, s = o.s, out = WX.out(w); thin += (out.people - thin) * Math.min(1, dt / 6); if (life && life.update) life.update.thin = thin;
      let n = 0; const used = brollies.map(() => 0);
      if (life && out.umbrellas > .02 && !E.inside && s) for (const q of life.near(s.x, s.z, 34)) {
        if (q.kind !== 'person' || !q.ref || !q.ref.o || n >= 14) continue; const p = q.ref.o; let u = luck.get(p); if (u == null) luck.set(p, u = rnd()); if (u > out.umbrellas || p.stay || p.talk) continue;
        const k = Math.floor(u * 97) % brollies.length, L = brollies[k]; let m = L[used[k]]; if (!m) L.push(m = add({ mesh: MESH.umbrella[k](), x: 0, y: 0, z: 0, yaw: 0, clean: true })); used[k]++; n++; m.hidden = false; m.x = q.x; m.y = q.y; m.z = q.z; m.yaw = -(q.h || 0); m.tip = .12 * w.gust;
      }
      brollies.forEach((L, k) => { for (let i = used[k]; i < L.length; i++) L[i].hidden = true; });
    }

    /* ---- one frame */
    function tick(dt, inside) {
      const s = o.s, rd = o.render; if (!s || !rd) return; E.inside = !!inside; E.t += dt;
      // A weather that is held comes on over a few seconds and lets go as slowly.
      if (E.hold) held = E.hold; hk = clamp(hk + (E.hold ? dt : -dt) / 5, 0, 1); if (!E.hold && hk <= 0) held = null;
      if (hour0 == null) hour0 = Number.isFinite(s.hour) ? s.hour : 12; // fog is a thing of the morning the city began in
      if (E.clock.h == null) E.clock.h = hour0; advance(E.clock, dt); // (4.7.1) the day goes by
      const w = E.w = WX.at(seed, E.t, { hour: hour0, hold: held, k: hk }), sky = s.sky; WX.soak(G, w, dt, sky && sky.day != null ? sky.day : 1);
      // Lightning: the sky is lit at once; the thunder comes when the sound has had the time, the nearer the louder.
      let fl = 0; const st = WX.strike(seed, E.t, w.storm); if (st && st.n !== struck && E.t - st.t < 1) { struck = st.n; sound('thunder', { delay: st.delay, gain: clamp(1.15 - st.dist / 4800, .25, 1) * (inside ? .5 : 1) }); if (eye && !calm() && st.dist < 3200) { BOLT.x = eye[0] + Math.sin(st.bearing) * st.dist * .7; BOLT.z = eye[2] - Math.cos(st.bearing) * st.dist * .7; BOLT.y = o.y(BOLT.x, BOLT.z); BOLT.seed = st.n % 97; BOLT.t = .22; } }
      if (!calm()) fl = WX.flash(seed, E.t, w.storm); if (BOLT.t > 0) { BOLT.t -= dt; BOLT.k = clamp(BOLT.t / .12, 0, 1); V.bolt = BOLT; } else V.bolt = null;
      if (!inside) skyTick(w, fl);
      // The eye, and how fast it goes: rain slants with whoever moves through it.
      const v = rd.view; if (v) { if (eye && dt > 0) { const k = Math.min(1, dt * 8); for (let i = 0; i < 3; i++) { const d = ((i ? i > 1 ? v.z : v.y : v.x) - eye[i]) / dt; R.vel[i] += ((Math.abs(d) < 70 ? d : 0) - R.vel[i]) * k; } } eye = eye || [0, 0, 0]; eye[0] = v.x; eye[1] = v.y; eye[2] = v.z; }
      const amount = inside ? 0 : Math.max(w.rain, w.snow), F = WX.fall(w, R.vel); R.amount = amount; R.snow = F.snow; R.fall[0] = F.v[0]; R.fall[1] = F.v[1]; R.fall[2] = F.v[2];
      if (v) { R.centre[0] = v.x + v.sy * v.cp * 5; R.centre[1] = v.y + 1.5; R.centre[2] = v.z - v.cy * v.cp * 5; if (amount > .01) { coverTick(R.centre[0], R.centre[2]); under = eye[1] < coverHere(eye[0], eye[2]) - .3; } else under = false; }
      V.rain = amount > .01 ? R : null; V.wet = inside ? 0 : G.wet; V.puddle = inside ? 0 : G.puddle; V.snow = inside ? 0 : G.snow; V.raining = inside ? 0 : w.rain; V.blow = clamp(w.wind.speed * .3, .4, 4); V.wind[0] = w.wind.x; V.wind[1] = w.wind.z;
      V.sound.rain = w.rain > .03 ? clamp(w.rain * 1.4, .12, 1.3) * (inside ? .3 : under ? .6 : 1) : 0; V.sound.wind = clamp(.1 + w.wind.speed / 13, 0, 1) * (inside ? .4 : 1);
      // A rainbow, when the sun is low and out and there is rain in the air or just gone.
      const bow = sky && !inside && sky.sunDir ? WX.rainbow(w, sky.elevation ?? 40, G.since) : 0; if (bow > .02) { BOW.k = bow; BOW.sun[0] = sky.sunDir[0]; BOW.sun[1] = sky.sunDir[1]; BOW.sun[2] = sky.sunDir[2]; V.rainbow = BOW; } else V.rainbow = null;
      s.gripK = s.mode === 'drive' ? WX.grip(G) : 1;
      if (!inside) { fireTick(dt, w); folkTick(dt, w); if (crash > 0) { crash -= dt; if (crash <= 0) crashed(); } }
      if (eye) fire.lights(eye[0], eye[2], 3, V.lights); rd.weather = V; paint(w);
    }
    function next(to) { E.hold = to !== undefined ? to : CYCLE[(CYCLE.indexOf(E.hold) + 1) % CYCLE.length]; note(E.hold ? 'The weather is held: ' + WX.KINDS[E.hold].label.toLowerCase() + '. (Y for the next; it comes on in a few seconds.)' : 'The weather is the game’s to decide again.'); return true; }
    /** To night, or to day: the hours run through in a few seconds. */
    function flip() { const c = E.clock; if (c.h == null) return false; const day = sunUp(c.to != null ? c.to : c.h); c.to = day ? 22 : 10; note(day ? 'Night falls.' : 'Day breaks.'); return true; }
    /** The clock stopped, or going again. */
    function pause(on) { E.clock.run = on === undefined ? !E.clock.run : !on; return !E.clock.run; }
    function key(e) { if (o.busy) return false; if (e.code === 'KeyT') return light(); if (e.code === 'KeyY') return next(); if (e.code === 'KeyU') return flip(); return false; }
    function paint(w) { if (!U) return; const F = face(E.clock.h == null ? 12 : E.clock.h), ft = F.text + (E.clock.run || E.clock.to != null ? '' : ' · stopped'); if (U.ft !== ft) { U.ft = ft; U.time.textContent = ft; } if (U.fk !== F.k) { U.fk = F.k; U.clock.dataset.k = F.k; U.clock.title = (F.k === 'night' ? 'Night' : F.k === 'dawn' ? 'Dawn' : F.k === 'dusk' ? 'Dusk' : 'Day') + '. Press for ' + (F.k === 'night' ? 'day' : 'night') + ' (U)'; } const pt = Math.round(F.part * 100); if (U.pt !== pt) { U.pt = pt; U.bar.style.width = pt + '%'; }
      const t = w.label + (E.hold ? ' · held' : ' · auto'); if (U.t !== t) { U.t = t; U.label.textContent = t; U.wx.dataset.k = w.storm > .4 ? 'storm' : w.snow > .15 ? 'snow' : w.rain > .04 ? 'rain' : w.fog > .45 ? 'fog' : w.cover > .55 ? 'cloud' : 'clear'; } const on = !!(o.s && o.s.mode === 'walk' && !E.inside); if (U.fire.hidden === on) U.fire.hidden = !on; }
    function attach(d) {
      select = d.querySelector('.sky-select'); ours = select ? select.value : null; if (E.sky && ![...(select ? select.options : [])].some((q) => q.value === E.sky)) E.sky = null; laid = false;
      const el = o.el, icon = (p) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + p + '"/></svg>'; U = { t: '' };
      const b = U.wx = el('button', 'pc-wx'); b.type = 'button'; b.title = 'The weather. Press to hold another, for a look at it (Y)'; b.innerHTML = icon('M7 18a4.500 4.500 0 0 1-.500-8.970A6 6 0 0 1 18 10.500a3.800 3.800 0 0 1-.500 7.500zM9 21l1-2M13 21l1-2'); U.label = el('span', '', ''); b.append(U.label); b.onclick = () => { next(); d.querySelector('.scene')?.focus({ preventScroll: true }); };
      const f = U.fire = el('button', 'pc-fire'); f.type = 'button'; f.title = 'Set light to what is in front of you (T)'; f.innerHTML = icon('M12 3c1 3.500 4.500 5 4.500 9.500a4.500 4.500 0 0 1-9 0c0-2 1-3 1.500-4.500 1 1 1.500 2 1.500 3 1-1.500 1.500-4.500 1.500-8z'); f.append(el('span', '', 'Light')); f.addEventListener('pointerdown', (e) => { e.preventDefault(); light(); }); f.onclick = (e) => { if (!e.detail) light(); };
      const SUN = 'M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M19.100 4.900l-1.800 1.800M6.700 17.300l-1.800 1.800', MOON = 'M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z';
      const c = U.clock = el('button', 'pc-wx pc-clock'); c.type = 'button'; c.innerHTML = '<i class="sun">' + icon(SUN) + '</i><i class="moon">' + icon(MOON) + '</i>'; U.time = el('span', '', ''); U.bar = el('b', '', ''); c.append(U.time, U.bar); c.onclick = () => { flip(); d.querySelector('.scene')?.focus({ preventScroll: true }); };
      const row = el('div', 'pc-sky'); row.append(c, b); d.append(row, f); // (4.7.1) the hour, and the weather beside it
    }
    function pack() { return { t: Math.round(E.t), hold: E.hold, sky: E.sky || undefined, hour: E.clock.h == null ? undefined : +(E.clock.to != null ? E.clock.to : E.clock.h).toFixed(2), run: E.clock.run }; }
    function reset() {
      fire.clear(); for (const m of remains) drop(m); remains.length = 0; for (const L of brollies) { for (const m of L) drop(m); L.length = 0; } if (truck) { drop(truck); truck = null; } path = null;
      const s = o.s, rd = o.render; if (s) { s.gripK = 1; if (skyOn && wrapped) { skyOn = false; if (s.sky === mine) { s.sky = null; wrapped(skyAsk); if (!s.sky) s.sky = keep; } } } if (rd) { if (rd.life && rd.life.update) rd.life.update.thin = 1; rd.weather = null; }
    }
    return E;
  }
  return { create, approach, price, PRICE, NAME, CYCLE, SKIES, MESH, advance, face, DAY };
});
