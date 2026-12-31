/* OZONE — FIRE (4.7). Something catches, burns, sets light to what stands near it, and goes out: by itself when there is nothing left of
 * it, sooner in the rain, at once under a hose or a broken hydrant. No DOM, no GL, tested (test/fire.test.js); what it looks and sounds like
 * is somebody else's (weatherfx.js, a game).
 *
 *   const F = OzoneFire.create({ rnd, most })
 *   F.ignite({ x, y, z, kind, key, ref }, how) → the fire, or null: it is burning already, it is burnt out, or it is too wet to take (how.wet)
 *   F.step(dt, env) → what happened: [{ type: 'lit' | 'spread' | 'spot' | 'out' | 'burnt' | 'doused' | 'call' | 'here' | 'away', fire }]
 *        env: { wind: [x, z] m/s (where it blows to), rain 0–1, wet 0–1 (the ground's), fuels(x, z, r) → [{ x, y, z, kind, key, ref }] what
 *        could catch there, jets: [{ x, z, r, k }] water coming down (k: how much of it; 1 a broken main), base: { x, z } where a crew comes from (none: nobody comes) }
 *   F.fires (burning, glowing or just out), F.scars ([{ x, y, z, r, kind }] what is left), F.heatAt(x, z) → { heat, nx, nz } (the way out of it),
 *   F.lights(x, z, n) → the n that light a place most: [x, y, z, strength], F.crew (who has come to put it out, or null), F.burning
 *
 * FUEL     Each kind of thing (FUEL) has so many seconds of burning in it, a size, how readily it catches and how hot it gets.
 * A FIRE   grows to its heat in a few seconds, eats its fuel as fast as it is hot, glows for a while when that is gone, and leaves a scar.
 * SPREAD   What stands near takes heat from it (each fire looks round itself twice a second or so, not every frame), as the square of the distance, and more of it down the wind, where the flames lean and the
 *          sparks go; when it has taken enough it catches. Wet things take four times as long. In a wind a spark now and then lands well ahead.
 * WATER    Rain holds a fire down and a downpour puts a small one out; a jet within its reach puts out anything.
 * THE CREW A fire that has burnt for a while is reported; an engine comes from env.base, plays its hose on the nearest fire until none is left,
 *          and goes. What they put out can still be found, half burnt. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneFire = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  /** s: seconds of burning in it · size: how big its fire is (m) · take: how readily it catches · hot: how hot it burns · open: out in the rain. */
  const FUEL = {
    grass: { s: 9, size: .7, take: 1.5, hot: .55, open: 1 }, litter: { s: 12, size: .5, take: 1.6, hot: .5, open: 1 }, bags: { s: 22, size: .9, take: 1.3, hot: .8, open: 1 },
    bin: { s: 26, size: .7, take: 1.1, hot: .7, open: .5 }, wheelie: { s: 34, size: .9, take: .9, hot: .9, open: .4 }, dumpster: { s: 60, size: 1.7, take: .7, hot: 1.1, open: .5 },
    pallets: { s: 40, size: 1.4, take: 1.3, hot: 1.2, open: .8 }, lumber: { s: 55, size: 1.6, take: 1, hot: 1.25, open: .8 }, crate: { s: 30, size: 1, take: 1.2, hot: 1, open: .8 },
    fence: { s: 24, size: 1.1, take: 1, hot: .9, open: 1 }, bench: { s: 30, size: 1, take: .8, hot: .9, open: 1 }, picnic: { s: 36, size: 1.3, take: .8, hot: 1, open: 1 },
    newsbox: { s: 16, size: .6, take: .8, hot: .6, open: .6 }, planter: { s: 14, size: .7, take: .7, hot: .5, open: 1 }, junk: { s: 50, size: 1.5, take: .9, hot: 1.1, open: .8 },
    tyres: { s: 80, size: 1.3, take: .5, hot: 1.3, open: .6 }, drum: { s: 45, size: .8, take: 1.4, hot: 1, open: .3 }, car: { s: 75, size: 2.3, take: .35, hot: 1.4, open: .35 },
    tree: { s: 45, size: 2.2, take: .4, hot: 1.2, open: 1 }, shed: { s: 70, size: 2.6, take: .6, hot: 1.4, open: .7 }, window: { s: 50, size: 1.5, take: .25, hot: 1.1, open: .1 },
  };
  /** What a thing of the street is as fuel (cityworks.js kinds and names), or null: it does not burn. */
  const KIND = { bin: 'bin', recycle: 'bin', litter: 'litter', bags: 'bags', bedroll: 'bags', tent: 'bags', wheelies: 'wheelie', wheelie: 'wheelie', dumpster: 'dumpster', pallets: 'pallets', lumber: 'lumber', crate: 'crate', card: 'litter', bench: 'bench', picnic: 'picnic', news: 'newsbox', planter: 'planter', junkpile: 'junk', dump: 'junk', yardtools: 'crate', tires: 'tyres', drums: 'drum', barrel: 'drum', fence: 'fence', artboard: 'fence', column: 'newsbox', billboard: 'fence', ramp: 'pallets', halfpipe: 'lumber', works: 'newsbox', trestle: 'fence', car: 'car', parked: 'car', wreck: 'car', tree: 'tree', grass: 'grass', shed: 'shed', window: 'window' };
  const fuelOf = (kind) => KIND[kind] || (FUEL[kind] ? kind : null);
  const GROW = 4, EMBER = 22, COOL = 30, REPORT = 30;

  function create(o = {}) {
    const rnd = o.rnd || Math.random, most = o.most || 28, fires = [], scars = [], burnt = new Set(), dose = new Map(), F = { fires, scars, burnt, crew: null, burning: 0, time: 0, lit: 0, lost: 0 };
    let since = 0, looked = 0, pass = 0;
    /** Sets light to a thing. how: { wet 0–1: how wet it is out there, sure: whatever the weather, by: who did it }. */
    F.ignite = function (q, how = {}) {
      const kind = fuelOf(q.kind), K = FUEL[kind]; if (!K) return null; const key = q.key ?? kind + '/' + Math.round(q.x * 2) + '/' + Math.round(q.z * 2);
      if (burnt.has(key)) return null; const was = fires.find((f) => f.key === key); if (was && was.state !== 'out') return null;
      if (!how.sure && (how.wet || 0) * K.open > .55 + .4 * rnd()) return null;
      if (fires.filter((f) => f.state === 'burning').length >= most) return null;
      if (was) fires.splice(fires.indexOf(was), 1);
      const f = { x: q.x, y: q.y || 0, z: q.z, kind, key, ref: q.ref || null, name: q.kind, fuel: was ? was.fuel : 1, heat: .12, size: K.size * (q.scale || 1), age: 0, state: 'burning', glow: 0, by: how.by || null, wet: 0 };
      fires.push(f); dose.delete(key); F.lit++; return f;
    };
    const scar = (f, whole) => { scars.push({ x: f.x, y: f.y, z: f.z, r: f.size * (whole ? 1.5 : 1), kind: f.kind, whole }); if (scars.length > 60) scars.shift(); };
    /** One step. */
    F.step = function (dt, env = {}) {
      dt = clamp(dt, 0, .25); F.time += dt; const ev = [], wind = env.wind || [0, 0], ws = Math.hypot(wind[0], wind[1]), wx = ws ? wind[0] / ws : 0, wz = ws ? wind[1] / ws : 0, rain = env.rain || 0, jets = (env.jets || []).slice();
      // The crew's hose is water like any other.
      const C = F.crew; if (C && C.state === 'hose' && C.at) jets.push({ x: C.at.x, z: C.at.z, r: 3.5, k: .45 });
      let n = 0;
      for (const f of fires) {
        const K = FUEL[f.kind]; f.age += dt;
        if (f.state === 'burning') {
          n++; const jet = jets.find((j) => Math.hypot(j.x - f.x, j.z - f.z) < (j.r || 6) + f.size * .5), under = !!jet, damp = rain * K.open;
          // It grows toward what the rain lets it be; under a jet it has no chance.
          const want = under ? 0 : K.hot * (1 - .9 * damp) * (.35 + .65 * Math.min(1, f.fuel * 4)); f.heat += (want - f.heat) * Math.min(1, dt / (under ? 1.6 / (jet.k || 1) : want < f.heat ? 3 : GROW));
          f.fuel -= dt * (f.heat / K.hot) / K.s; f.wet = under ? 1 : damp;
          if (f.fuel <= 0) { f.fuel = 0; f.state = 'embers'; f.glow = EMBER; burnt.add(f.key); scar(f, true); ev.push({ type: 'burnt', fire: f }); }
          else if (f.heat < .1 && (under || damp > .5) && f.age > 2) { f.state = 'embers'; f.glow = EMBER * .4; f.doused = true; scar(f, false); ev.push({ type: 'doused', fire: f, by: under ? 'water' : 'rain' }); F.lost++; }
        } else if (f.state === 'embers') { f.heat *= Math.exp(-dt / 5); f.glow -= dt * (1 + 3 * rain); if (f.glow <= 0) { f.state = 'out'; f.heat = 0; f.gone = F.time; ev.push({ type: 'out', fire: f }); } }
      }
      F.burning = n;
      // What stands near takes the heat. Looked at five times a second: fires do not hurry.
      looked += dt;
      if (looked >= .2 && n && env.fuels) {
        looked = 0; pass++; const seen = new Set(); let i = 0;
        for (const f of fires) {
          if (f.state !== 'burning' || f.heat < .2 || (i++ + pass) % 3) continue; const step = Math.min(1.2, F.time - (f.looked ?? F.time - .6)); f.looked = F.time; const reach = 2.5 + f.size * 2.2 + ws * .5;
          for (const q of env.fuels(f.x, f.z, reach) || []) {
            const kind = fuelOf(q.kind), K = FUEL[kind]; if (!K) continue; const key = q.key ?? kind + '/' + Math.round(q.x * 2) + '/' + Math.round(q.z * 2); if (key === f.key || burnt.has(key) || fires.some((g) => g.key === key && g.state !== 'out')) continue;
            const dx = q.x - f.x, dz = q.z - f.z, d = Math.hypot(dx, dz) || .01, along = (dx * wx + dz * wz) / d, lean = 1 - .62 * along * Math.min(1, ws / 9), de = Math.max(.35, d * lean - f.size * .35);
            const flux = f.heat * f.size * f.size / (de * de + .6) * K.take * (1 - .78 * clamp(Math.max(env.wet || 0, rain) * K.open, 0, 1));
            const have = (dose.get(key) || 0) + flux * step * .42; seen.add(key);
            if (have >= 1) { const g = F.ignite({ ...q, key }, { sure: true, by: 'spread' }); if (g) { g.from = f.key; ev.push({ type: 'spread', fire: g, from: f }); } dose.delete(key); } else dose.set(key, have);
          }
          // A spark carried ahead of the fire by the wind: the stronger the wind the further, and only what is dry takes it.
          if (ws > 3 && rain < .3 && rnd() < step * f.heat * (ws - 3) * .012) {
            const far = 5 + rnd() * ws * 1.6, side = (rnd() - .5) * far * .5, x = f.x + wx * far - wz * side, z = f.z + wz * far + wx * side, L = (env.fuels(x, z, 2.2) || []).filter((q) => fuelOf(q.kind));
            if (L.length) { const q = L[Math.floor(rnd() * L.length) % L.length], g = F.ignite(q, { wet: env.wet || 0, by: 'spot' }); if (g) { g.from = f.key; ev.push({ type: 'spot', fire: g, from: f }); } }
          }
        }
        // What is no longer near a fire cools again.
        if (pass % 3 === 0) for (const [k, v] of dose) if (!seen.has(k)) { const c = v - .6 / COOL; if (c <= 0) dose.delete(k); else dose.set(k, c); }
      }
      for (let i = fires.length - 1; i >= 0; i--) if (fires[i].state === 'out' && F.time - fires[i].gone > 40) fires.splice(i, 1);
      crew(dt, env, ev, n); return ev;
    };
    /** Those who come to put it out. */
    function crew(dt, env, ev, n) {
      since = n ? since + dt : 0; let C = F.crew; const live = fires.filter((f) => f.state === 'burning');
      if (!C) { if (since > REPORT && env.base && live.length) { const f = live.reduce((a, b) => (b.size * b.heat > a.size * a.heat ? b : a)), d = Math.hypot(env.base.x - f.x, env.base.z - f.z); F.crew = { state: 'coming', t: 0, eta: clamp(d / 11, 14, 45), to: { x: f.x, z: f.z }, from: { x: env.base.x, z: env.base.z }, at: null, idle: 0, out: 0 }; ev.push({ type: 'call', fire: f }); } return; }
      C.t += dt;
      if (C.state === 'coming') { if (C.t >= C.eta) { C.state = 'hose'; C.t = 0; ev.push({ type: 'here', fire: null }); } }
      else if (C.state === 'hose') {
        // The nearest fire to where they stand, one at a time; within 45 m of where they were called to.
        let best = null, far = 45; for (const f of live) { const d = Math.hypot(f.x - C.to.x, f.z - C.to.z); if (d < far) { far = d; best = f; } }
        if (best) { if (!C.at || C.at.key !== best.key) C.at = { x: best.x, y: best.y, z: best.z, key: best.key }; C.idle = 0; } else { C.at = null; C.idle += dt; if (C.idle > 5) { C.state = 'going'; C.t = 0; ev.push({ type: 'away', fire: null }); } }
      } else if (C.t > 12) F.crew = null;
    }
    /** How hot it is to stand at a place, and the way out of it: heat 1 is where one is burnt. */
    F.heatAt = function (x, z) {
      let heat = 0, nx = 0, nz = 0;
      for (const f of fires) { if (f.heat < .05) continue; const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz), r = f.size * .9 + .5, h = f.heat * clamp(1.6 - d / (r * 1.6), 0, 1.3); if (h <= 0) continue; heat += h; nx += dx / (d || 1) * h; nz += dz / (d || 1) * h; }
      const l = Math.hypot(nx, nz) || 1; return { heat, nx: nx / l, nz: nz / l };
    };
    /** The n fires that light a place most: a flat list of [x, y, z, strength], n long (zeros where there are fewer). */
    F.lights = function (x, z, n = 3, out = new Float32Array(n * 4)) {
      out.fill(0); const L = []; for (const f of fires) { if (f.heat < .04) continue; const d2 = (f.x - x) ** 2 + (f.z - z) ** 2, k = f.heat * f.size * f.size; L.push([k / (d2 + 30), f, k]); }
      L.sort((a, b) => b[0] - a[0]); for (let i = 0; i < Math.min(n, L.length); i++) { const f = L[i][1]; out[i * 4] = f.x; out[i * 4 + 1] = f.y + f.size * .6; out[i * 4 + 2] = f.z; out[i * 4 + 3] = L[i][2]; } return out;
    };
    F.near = (x, z, r) => fires.filter((f) => f.state !== 'out' && Math.hypot(f.x - x, f.z - z) < r);
    F.clear = () => { fires.length = 0; scars.length = 0; dose.clear(); F.crew = null; F.burning = 0; since = 0; };
    return F;
  }
  return { create, FUEL, KIND, fuelOf, GROW, EMBER, REPORT };
});
