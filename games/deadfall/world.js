/* DEADFALL — THE ISLAND: which island it is, and where on it everything in the game stands. Worked out from the generated island
 * alone (island.js with a city on it, city.js), always the same for the same seed. Pure: tested in test/deadfall.test.js.
 *
 *   DeadfallWorld.params(I, C, seed, shore)   (shore: a coast's code, coast.js; none: an island of its own) → what island.js is asked for: a town of some thousands, let go (city.js wear), nobody on its streets
 *   DeadfallWorld.real(g)              → whether a town came of it (some seeds leave little)
 *   DeadfallWorld.plan(g, seed)        → { home, places: { id → { x, z, … } }, camps, caches, nests, wrecks, spots, at(id), heightAt, dry, districtAt }
 *   DeadfallWorld.bearing / course     → how far and which way, in words */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallWorld = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
  const TOWNS = ['harbour', 'industrial', 'hillside', 'harbour', 'village'];

  /** The island asked for. The town is small enough to cross on foot and large enough to get lost in; its streets are empty, its lamps are out,
   *  and the cars stand where they were left. */
  function params(I, C, seed, shore) {
    const id = TOWNS[Math.floor(hash(seed, 1) * TOWNS.length) % TOWNS.length], base = C.preset(id, {});
    const city = C.normalize2({ ...base, arch: 1 + Math.floor(hash(seed, 2) * 999999), pop: Math.round(9000 + 9000 * hash(seed, 3)), curvature: Math.round(clamp(base.curvature + (hash(seed, 4) - .5) * 30, 0, 100)), downtown: Math.max(30, base.downtown), parks: Math.min(20, (base.parks || 8) + 5), canopy: Math.min(100, (base.canopy || 25) + 35), vacant: Math.min(100, (base.vacant || 10) + 18),
      pedestrians: 0, traffic: 0, transit: 0, parking: 70, lighting: 4, rhythm: 0, furniture: 75, commerce: 30, wear: 100, mayhem: 0, manner: 'plain' });
    if (shore) city.setting = 'coastal';
    return { seed, size: 1000, relief: Math.round(34 + 30 * hash(seed, 5)), forest: Math.round(55 + 30 * hash(seed, 6)), island: I.settings({ ...I.NEW, auto: true, city, ...(shore ? { shore } : {}) }) };
  }
  const real = (g) => !!(g && g.city && g.centres && g.centres.length && g.buildings.length > 300 && g.roads.length > 60);

  const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  function bearing(ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, a = (Math.atan2(dx, -dz) + TAU) % TAU, deg = Math.round(a * 360 / TAU) % 360; return { d: Math.hypot(dx, dz), a, deg, name: POINTS[Math.round(deg / 22.5) % 16] }; }
  const course = (b) => (b.d < 995 ? Math.round(b.d) + ' m' : (b.d / 1000).toFixed(1) + ' km') + ' ' + b.name;

  function inRing(ring, x, z) { let inside = false; for (let i = 1; i < ring.length; i++) { const [a, b] = ring[i - 1], [u, v] = ring[i]; if ((b > z) !== (v > z) && x < a + (u - a) * (z - b) / (v - b)) inside = !inside; } return inside; }

  function plan(g, seed = 1) {
    const { n, span, cell, H, sea } = g, C = g.city, half = span / 2;
    const cellOf = (x, z) => clamp(Math.round((z + half) / cell), 0, n - 1) * n + clamp(Math.round((x + half) / cell), 0, n - 1);
    function heightAt(x, z) { const u = clamp((x + half) / cell, 0, n - 1.001), v = clamp((z + half) / cell, 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, e = v - j, k = j * n + i; return (H[k] * (1 - f) + H[k + 1] * f) * (1 - e) + (H[k + n] * (1 - f) + H[k + n + 1] * f) * e; }
    const dry = (x, z) => Math.abs(x) < half - 30 && Math.abs(z) < half - 30 && !sea[cellOf(x, z)] && heightAt(x, z) > .7;
    const districtAt = (x, z) => { const G = C.G, gc = C.gc; return C.districts[C.zones[clamp(Math.floor((z + half) / gc), 0, G - 1) * G + clamp(Math.floor((x + half) / gc), 0, G - 1)]] || ''; };
    // the buildings, in 64 m bins, to ask what stands at a place
    const bins = new Map(), key = (i, j) => i + 4096 * j;
    for (const b of g.buildings) { const r = Math.max(b.w || 12, b.depth || 12) * .75 + 2; for (let i = Math.floor((b.x - r) / 64); i <= Math.floor((b.x + r) / 64); i++) for (let j = Math.floor((b.z - r) / 64); j <= Math.floor((b.z + r) / 64); j++) { const k = key(i, j); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(b); } }
    const built = (x, z, r = 0) => (bins.get(key(Math.floor(x / 64), Math.floor(z / 64))) || []).some((b) => b.rings && b.rings[0] && (inRing(b.rings[0], x, z) || (r && [[r, 0], [-r, 0], [0, r], [0, -r]].some(([u, v]) => inRing(b.rings[0], x + u, z + v)))));
    const houseNear = (x, z, r) => { let best = null, far = r; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of bins.get(key(Math.floor(x / 64) + i, Math.floor(z / 64) + j)) || []) { const d = Math.hypot(b.x - x, b.z - z); if (d < far) { far = d; best = b; } } return best; };

    /* SPOTS: places on a pavement, clear of the walls: every 30 m or so along each street of the town, on both sides. */
    const spots = [], lanes = [];
    g.roads.forEach((r, ri) => {
      if (!r.city || r.bridge || r.line.length < 2) return;
      for (let i = 1; i < r.line.length; i++) {
        const a = r.line[i - 1], b = r.line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 10) continue; const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
        for (let t = Math.min(l / 2, 12 + 16 * hash(ri, i)); t < l - 6; t += 32) {
          const x = a[0] + dx * t, z = a[1] + dz * t; lanes.push({ x, z, dx, dz, half: r.half, ri, k: lanes.length });
          for (const s of [1, -1]) { const X = x - dz * s * (r.half + 1.9), Z = z + dx * s * (r.half + 1.9); if (!dry(X, Z) || built(X, Z, .9)) continue; spots.push({ x: X, z: Z, h: Math.atan2(z - Z, x - X), ri, district: districtAt(X, Z), k: spots.length }); }
        }
      }
    });
    if (spots.length < 40) return null;
    const c0 = g.centres[0], far = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), taken = [];
    /** The best of the spots by a score (higher is better), not within `gap` of anything already placed. */
    function choose(score, gap = 120, tag = 0) { let best = null, top = -Infinity; for (const s of spots) { if (taken.some((t) => far(s, t) < (t.gap || gap))) continue; const v = score(s); if (v == null) continue; const w = v + hash(s.k, seed % 977, tag) * .001; if (w > top) { top = w; best = s; } } if (best) taken.push({ x: best.x, z: best.z, gap }); return best; }
    const pref = (s, list) => { const i = list.indexOf(s.district); return i < 0 ? 0 : 1 - i * .18; };
    const rough = (s, tag) => hash(s.k, seed % 991, tag);

    const places = {};
    // the Cannery: by the water end of town if there is one, a building at its back, not in the middle of everything
    const home = choose((s) => { const d = far(s, c0), b = houseNear(s.x, s.z, 22); if (!b || d < 180 || d > 900) return null; return pref(s, ['port', 'industrial', 'market', 'residential']) * 2 + rough(s, 1) - Math.abs(d - 420) / 900; }, 0, 1) || spots[0];
    places.home = { ...home, r: 16, safe: true };
    const from = (s) => far(s, home);
    // the supply drop: a street away
    const drop = choose((s) => { const d = from(s); return d < 55 || d > 130 ? null : 1 - Math.abs(d - 85) / 80 + rough(s, 2) * .3; }, 30, 2) || home; places.drop = { ...drop, cache: 'stash' };
    // the two camps, well apart, each with a gate on the street and a place inside worth going in for
    const camp = (id, likes, tag) => { const s = choose((q) => { const d = from(q); if (d < 380 || d > 1500) return null; return pref(q, likes) * 2 + rough(q, tag) * .8 - Math.abs(d - 650) / 1400; }, 420, tag) || choose((q) => (from(q) > 300 ? rough(q, tag) : null), 300, tag + 50); return s ? { id, x: s.x, z: s.z, h: s.h, r: 58 } : null; };
    const camps = [camp('cordon', ['civic', 'centre', 'residential', 'market'], 3), camp('tally', ['industrial', 'port', 'market', 'residential'], 4)].filter(Boolean);
    for (const q of camps) {
      // the gate is the camp's own spot, on the pavement; the camp lies back from it, behind the buildings' line
      q.gate = { x: q.x, z: q.z, h: q.h }; const posts = []; for (let i = 0; i < 7; i++) { const a = q.h + Math.PI + (i - 3) * .62, r = i % 2 ? 13 : 22; let x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r; if (!dry(x, z) || built(x, z, .8)) { x = q.x + Math.cos(q.h + i) * 6; z = q.z + Math.sin(q.h + i) * 6; } if (dry(x, z) && !built(x, z, .6)) posts.push({ x, z }); } q.posts = posts;
      // what the camp keeps is behind the gate: past it is inside
      const bx = Math.cos(q.h + Math.PI), bz = Math.sin(q.h + Math.PI), c = [[q.x + bx * 13, q.z + bz * 13], [q.x + bx * 9, q.z + bz * 9], ...posts.map((v) => [v.x, v.z])].find(([x, z]) => dry(x, z) && !built(x, z, 1.1) && Math.hypot(x - q.x, z - q.z) > 7) || [q.x + bx * 8, q.z + bz * 8]; q.cx = c[0]; q.cz = c[1]; q.inner = 9;
      places[q.id] = { x: q.x, z: q.z, r: q.r, camp: q.id };
    }
    const cordon = camps.find((q) => q.id === 'cordon'), tally = camps.find((q) => q.id === 'tally');
    if (cordon) places.clinic = { x: cordon.cx, z: cordon.cz, h: cordon.h, cache: 'clinic', camp: 'cordon' }; if (tally) places.depot = { x: tally.cx, z: tally.cz, h: tally.h, cache: 'depot', camp: 'tally' };
    // three shops in the market, three wrecks, the long pier
    for (let i = 0; i < 3; i++) { const s = choose((q) => { const d = from(q); if (d < 140 || d > 800) return null; return pref(q, ['market', 'centre', 'civic', 'residential']) * 2 - d / 900 + rough(q, 20 + i) * .4; }, 55, 20 + i); if (s) places['market' + i] = { ...s, cache: 'shop' }; }
    for (let i = 0; i < 3; i++) { const s = choose((q) => { const d = from(q), a = Math.atan2(q.z - home.z, q.x - home.x); if (d < 200 || d > 900) return null; return 1 - Math.abs(Math.atan2(Math.sin(a - i * 2.1 - seed), Math.cos(a - i * 2.1 - seed))) / Math.PI + rough(q, 30 + i) * .3; }, 90, 30 + i); if (s) places['wreck' + i] = { ...s, cache: 'wreck' }; }
    const shore = (s) => { let near = 99; for (let a = 0; a < 8; a++) for (let r = 12; r < 90; r += 12) { const x = s.x + Math.cos(a * TAU / 8) * r, z = s.z + Math.sin(a * TAU / 8) * r; if (Math.abs(x) > half - 6 || Math.abs(z) > half - 6 || sea[cellOf(x, z)]) { near = Math.min(near, r); break; } } return near; };
    const pier = choose((s) => { const d = from(s); if (d < 420) return null; const w = shore(s); return w > 90 ? null : 2 - w / 60 + Math.min(1, d / 1200) + rough(s, 40) * .2; }, 80, 40) || choose((s) => (from(s) > 420 ? -heightAt(s.x, s.z) : null), 80, 41) || home; places.pier = { ...pier, r: 22 };
    // the transmitter: the highest dry ground a fair walk from the door, clear of any wall
    { let best = null, top = -1; for (let j = 8; j < n - 8; j += 6) for (let i = 8; i < n - 8; i += 6) { const x = i * cell - half, z = j * cell - half, d = Math.hypot(x - home.x, z - home.z); if (d < 650 || d > 2400 || sea[j * n + i] || built(x, z, 6)) continue; const flat = Math.abs(H[j * n + i + 3] - H[j * n + i - 3]) + Math.abs(H[(j + 3) * n + i] - H[(j - 3) * n + i]), v = H[j * n + i] - flat * .6 - (d > 1500 ? (d - 1500) * .02 : 0); if (v > top) { top = v; best = { x, z }; } }
      places.mast = { ...(best || { x: home.x + 700, z: home.z }), r: 26, h: 0, cache: 'mast', nest: true }; }

    /* CACHES: what was left behind: at the door of one building in six, and what it is depends on whose street it was. */
    const KIND = { residential: 'house', market: 'shop', centre: 'shop', industrial: 'garage', port: 'garage', civic: 'office' }, caches = [];
    for (const [id, p] of Object.entries(places)) if (p.cache) caches.push({ k: caches.length, id, x: p.x, z: p.z, kind: p.cache, mark: true });
    const named = Object.values(places);
    for (const s of spots) { if (hash(s.k, seed % 947, 7) > .085 || from(s) < 40 || named.some((p) => far(s, p) < 14) || camps.some((q) => far(s, q) < q.r + 6)) continue; if (caches.some((c) => Math.abs(c.x - s.x) < 22 && Math.abs(c.z - s.z) < 22)) continue; caches.push({ k: caches.length, x: s.x, z: s.z, kind: KIND[s.district] || 'house', saved: hash(s.k, seed % 937, 8) < .035 }); }
    /* NESTS: where they gather and do not leave: parks, yards, the ends of streets. */
    const nests = []; if (places.mast) nests.push({ k: 0, id: 'mast', x: places.mast.x, z: places.mast.z, r: 22, n: 9, boss: true });
    for (let i = 0; i < 7; i++) { const s = choose((q) => { const d = from(q); if (d < 260 || camps.some((c) => far(q, c) < c.r + 90)) return null; return pref(q, ['park', 'vacant', 'residential', 'centre']) + rough(q, 60 + i) - d / 4000; }, 300, 60 + i); if (s) nests.push({ k: nests.length, x: s.x, z: s.z, r: 20, n: 8 + Math.floor(rough(s, 70) * 7) }); }
    /* WRECKS: cars left in the road, at whatever angle they stopped. */
    const wrecks = []; for (const q of lanes) { if (hash(q.k, seed % 919, 9) > .3 || Math.hypot(q.x - home.x, q.z - home.z) < 36) continue; const o = (hash(q.k, 5) - .5) * q.half * 1.2, a = Math.atan2(q.dz, q.dx) + (hash(q.k, 6) < .5 ? Math.PI : 0) + (hash(q.k, 7) - .5) * (hash(q.k, 8) < .3 ? 2.6 : .7); wrecks.push({ x: q.x - q.dz * o, z: q.z + q.dx * o, h: a, u: hash(q.k, 10), variant: Math.floor(hash(q.k, 11) * 8) }); }

    const at = (id) => places[id] || null;
    return { seed, home: places.home, places, camps, caches, nests, wrecks, spots, lanes, at, heightAt, dry, districtAt, built, campAt: (x, z) => camps.find((q) => Math.hypot(q.x - x, q.z - z) < q.r) || null };
  }
  return { params, real, plan, bearing, course, hash, TOWNS };
});
