/* PIGEON CITY — THE WORLD: the city the story is set in, and what the game adds to any city: its districts, its street names, where
 * its shrines, its people of note and its lost things are, and which of its streets have been walked. No DOM or GL: tested in Node.
 *
 *   PigeonWorld.STORY, params(I, C)   the story's city: always the same one (island.js makes it from these numbers); shape(g, I) adds
 *                                     Sanctuary Island and the bar that leads to it, which no city has of itself
 *   PigeonWorld.christen(g, o)        → every street gets a name of its own ({ story, seed }); districts(g, story) → who is where
 *   PigeonWorld.survey(g)             → the streets in pieces of some 40 m: { px, near(x, z), visit(x, z), share(), pack(), unpack(s) }
 *   PigeonWorld.lay(g, o)             → { sites, items, at }: the shrines, what lies about, and the places the missions use
 *   PigeonWorld.settle(g, L, WK)      → makes room for them: no trees, no furniture, and walls where they are solid
 *   PigeonWorld.bearing(ax, az, bx, bz) → { d, deg, name, }: how far, and by compass (north is −z)
 * Local metres, x east, z south, as island.js. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonWorld = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TAU = Math.PI * 2, RN = () => (typeof module === 'object' && module.exports ? require('../../roadnet.js') : self.OzoneRoadNet);
  const seeded = (s) => { s = (s | 0) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  /* ------------------------------------------------------------------------------------------------ the story's city */
  const STORY = {
    seed: 1409, arch: 1333, print: '1123/1736/9237', // roads / buildings / a sum of the streets' ends: test/pigeonstory.test.js, so that a change to the generator is noticed
    isle: { x: 960, z: 150, r: 185, h: 15, bar: [[212, 96], [420, 150], [640, 128], [820, 150]] },
    creek: { x: -820 }, fair: { x: 1000, z: 1560, r: 90 }, // where the river ends since it is an island, and the ground kept for the race track (track.js)
    // Where each district is (a street belongs to the nearest), its look, and what is said of it.
    districts: [
      { id: 'exchange', name: 'The Exchange', x: -90, z: -80, note: 'Offices, banks, and a department nobody can explain.' },
      { id: 'westmarket', name: 'Westmarket', x: -520, z: -620, note: 'Shops, squares, and somebody who knows somebody.' },
      { id: 'mercy', name: 'Port Mercy', x: -120, z: -560, k: 1.12, note: 'The waterfront. The first ones came ashore here.' },
      { id: 'ashwick', name: 'Ashwick', x: -660, z: -1240, note: 'Works and sheds. Something is still being made.' },
      { id: 'northpoint', name: 'Northpoint', x: -1020, z: -800, note: 'Wooded hills. Compasses do not care for it.' },
      { id: 'crown', name: 'Crown Heights', x: -870, z: -180, note: 'Large houses with very small windows.' },
      { id: 'flats', name: 'The Flats', x: -430, z: 560, note: 'Low ground. The houses are not always there.' },
      { id: 'borough', name: 'Old Borough', x: 200, z: 450, note: 'The oldest streets. Older than the city, some say.' },
      { id: 'bell', name: 'Bellweather', x: 260, z: 1060, note: 'Quiet houses, trimmed hedges, missing cats.' },
      { id: 'isle', name: 'Sanctuary Island', x: 960, z: 150, note: 'Nobody lives there. Nobody says why.' },
    ],
    // Where the story's places are sought: the nearest open ground of the size to each.
    bearings: { eye: [-1080, -790], feather: [-420, -690], spiral: [-860, 130], vessel: [-430, 330], crown: [-250, -140], mirror: [10, 1040], wing: [640, 740], nest: [960, 150] },
  };
  function params(I, C) {
    // massing 0 (4.8) and farms 0 (4.15): the story's city keeps the buildings it had. Its places, its freeway and its wind farm were laid among them, and STORY.print holds it to them.
    const city = C.normalize2({ ...C.preset('harbour', {}), massing: 0, farms: 0, arch: STORY.arch, parks: 14, downtown: 60, pedestrians: 75, traffic: 65, parking: 60, furniture: 80, industry: 16, pop: 11000, curvature: 35, regularity: 45, relief: 60 });
    return { seed: STORY.seed, size: 1000, relief: 50, forest: 55, island: I.settings({ ...I.NEW, auto: true, city }) };
  }
  /** The streets' ends summed up: the same city, or not. */
  function print(g) { let s = 0; for (const r of g.roads) s = (s + Math.abs(Math.round(r.line[0][0] * 3 + r.line[r.line.length - 1][1] * 7))) % 9973; return g.roads.length + '/' + g.buildings.length + '/' + s; }
  /** Sanctuary Island, some 700 m out, and the bar of shingle that is dry enough to walk on. */
  function shape(g, I) {
    const Q = STORY.isle, { n, span, cell, H, sea, biome } = g, id = (b) => Math.max(0, I.names.indexOf(b)), GRASS = id('meadow'), WOOD = id('mixedwood'), STONE = id('gravelbeach');
    const bar = Q.bar.concat([[Q.x, Q.z]]), i0 = Math.floor((150 + span / 2) / cell), i1 = Math.ceil((Q.x + Q.r + 60 + span / 2) / cell), j0 = Math.floor((Q.z - Q.r - 60 + span / 2) / cell), j1 = Math.ceil((Q.z + Q.r + 60 + span / 2) / cell);
    for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
      const x = i * cell - span / 2, z = j * cell - span / 2, k = j * n + i, a = Math.atan2(z - Q.z, x - Q.x), R = Q.r * (1 + .12 * Math.sin(a * 3 + 1) + .07 * Math.sin(a * 5 + 4)), d = Math.hypot(x - Q.x, z - Q.z) / R;
      let h = d < 1.5 ? (d < .34 ? Q.h : Q.h * (1 - Math.pow((d - .34) / .66, 1.6))) : -99, gap = 1e9; // flat on top, for what stands there
      for (let q = 1; q < bar.length; q++) { const [ax, az] = bar[q - 1], [bx, bz] = bar[q], X = bx - ax, Z = bz - az, t = clamp(((x - ax) * X + (z - az) * Z) / (X * X + Z * Z), 0, 1); gap = Math.min(gap, Math.hypot(ax + X * t - x, az + Z * t - z)); }
      const b = 1.7 - Math.pow(Math.max(0, gap - 5) / 9, 1.4); h = Math.max(h, b); if (h <= H[k]) continue;
      H[k] = h; if (h > 0) { sea[k] = 0; biome[k] = h < 2.6 ? STONE : d > .42 && d < .86 ? WOOD : GRASS; if (g.lake) g.lake[k] = 0; }
    }
    return g;
  }

  /** (3.5) The sea all round the story's city too: the country behind it goes under water some way out of town, and the river ends in a creek, so that it is
   * one island. No street, house or hill of the city is touched. Only for stories begun since: an older game keeps the land it was played on. */
  function surround(g, I) {
    const { n, span, cell, H, sea, biome, lake } = g, id = (b) => Math.max(0, I.names.indexOf(b)), STONE = id('gravelbeach'), GRASS = id('meadow'), N = n * n, D = new Float32Array(N).fill(1e6), F = STORY.fair, C = STORY.creek;
    const at = (x, z) => { const i = Math.round((x + span / 2) / cell), j = Math.round((z + span / 2) / cell); if (i >= 0 && j >= 0 && i < n && j < n) D[j * n + i] = 0; };
    for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const [ax, az] = r.line[i - 1], [bx, bz] = r.line[i], m = Math.ceil(Math.hypot(bx - ax, bz - az) / cell); for (let k = 0; k <= m; k++) at(ax + (bx - ax) * k / m, az + (bz - az) * k / m); }
    for (const b of g.buildings) at(b.x, b.z);
    // How far each piece of ground is from the nearest street: there and back over the map.
    const d1 = cell, d2 = cell * Math.SQRT2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; let d = D[k]; if (i) d = Math.min(d, D[k - 1] + d1); if (j) { d = Math.min(d, D[k - n] + d1); if (i) d = Math.min(d, D[k - n - 1] + d2); if (i < n - 1) d = Math.min(d, D[k - n + 1] + d2); } D[k] = d; }
    for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; let d = D[k]; if (i < n - 1) d = Math.min(d, D[k + 1] + d1); if (j < n - 1) { d = Math.min(d, D[k + n] + d1); if (i < n - 1) d = Math.min(d, D[k + n + 1] + d2); if (i) d = Math.min(d, D[k + n - 1] + d2); } D[k] = d; }
    const wave = (x, z) => Math.sin(x * .0061 + z * .0043 + 1) * 46 + Math.sin(x * .0137 - z * .0119 + 2.4) * 24 + Math.sin(x * .031 + z * .027) * 9 + Math.sin(x * .071 - z * .064 + 1) * 4, ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = i * cell - span / 2, z = j * cell - span / 2, w = wave(x, z); let d = Math.min(D[k], Math.max(0, Math.hypot(x - F.x, z - F.z) - F.r)) + w; // from the town, less the shore's own wandering
      const edge = Math.min(i, j, n - 1 - i, n - 1 - j) * cell; d = Math.max(d, 380 - edge * 1.1 + w * .8); // and never at the edge of the map
      if (H[k] <= 0 && x < C.x + 70 && d < 300) { const up = ss(C.x + 70, C.x - 60, x), h = 3.4 + .012 * d + w * .012; H[k] += (h - H[k]) * up; if (H[k] > 0) { sea[k] = 0; biome[k] = up < .8 ? STONE : GRASS; } }
      if (H[k] <= 0 || d < 120) continue; const out = 262 - d; // the shore: 262 m out
      const top = out > 0 ? 2.2 * ss(0, 26, out) + .1 * out + 74 * ss(30, 142, out) : Math.max(-16, out * .11); if (top >= H[k]) continue;
      H[k] = top; if (top <= 0) { sea[k] = 1; if (lake) lake[k] = 0; } else if (top < 2.4) biome[k] = STONE;
    }
    if (g.lakeArea && lake) for (let k = 0; k < N; k++) if (sea[k]) g.lakeArea[k] = 0;
    g.isle = true; return g;
  }

  /* ------------------------------------------------------------------------------------------------ names and districts */
  const NAMED = ['Pilgrim Avenue', 'Wren Street', 'Meridian Road', 'Holloway Lane', 'Bishop Street', 'Prospect Terrace', 'Compass Crescent', 'Mourning Street', 'Providence Drive', 'Seventh Avenue', 'Stillwater Road', 'Last Light Boulevard', 'Perch Street', 'Homeward Lane', 'King Street', 'Returning Way'];
  /** What some streets were called before: on the back of an old survey plan. */
  const OLD = { 'King Street': 'The Processional Way', 'Meridian Road': 'The Line', 'Bishop Street': 'Keepers’ Row', 'Prospect Terrace': 'Where the Eye Rests', 'Perch Street': 'First Landing', 'Homeward Lane': 'The Way Back', 'Seventh Avenue': 'The Seventh', 'Stillwater Road': 'The Vessel’s Edge', 'Mourning Street': 'Morning Street', 'Compass Crescent': 'The Unfinished Circle' };
  const STEMS = 'Dovecote Mercy Lantern Quarry Candle Saltmarsh Foundry Orchard Tanner Chandler Almond Bramble Cinder Harrow Juniper Kestrel Linden Marrow Nettle Ostler Parish Quill Rookery Sexton Tallow Umber Vesper Warden Yarrow Alder Beacon Cooper Dunmore Ember Fennel Gannet Heron Ivory Jackdaw Kiln Lychgate Millpond Northgate Osprey Plover Quarter Ravel Sable Thistle Undertow Vellum Whistler Amber Barrow Cardinal Drover Elder Ferrier Gallows Hollow Inkwell Jessamine Keeper Larkin Magpie Narrow Ogden Pepper Quince Ropewalk Sparrow Tinker Upland Verger Weaver Abbot Bellfounder Cobble Damson Evening Falconer Gable Halfway Ironmonger Jubilee Kettle Ledger Mirror Nightingale Oldcastle Partridge Queensway Ribbon Sorrel Turnstile Ullage Viaduct Widdershins Anchor Bridle Crumb Dial Egret Feather Granary Harbinger'.split(' ');
  const TYPES = ['Street', 'Road', 'Lane', 'Avenue', 'Court', 'Terrace', 'Row', 'Close', 'Way', 'Hill'];
  function christen(g, { story = false, seed = 1 } = {}) {
    const rnd = seeded(seed * 31 + 7), was = new Map();
    for (const r of g.roads) { const k = String(r.name || 'Street').replace(/ Bridge$/, ''); let q = was.get(k); if (!q) was.set(k, q = { k, l: 0, roads: [], x: 0, z: 0, w: 0 }); let l = 0; for (let i = 1; i < r.line.length; i++) l += Math.hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1]); q.l += l; q.roads.push(r); q.w = Math.max(q.w, r.half); const m = r.line[r.line.length >> 1]; q.x += m[0]; q.z += m[1]; }
    const all = [...was.values()].sort((a, b) => b.l - a.l || (a.k < b.k ? -1 : 1)), given = new Map(), used = new Set();
    const give = (q, name) => { if (!q || given.has(q) || used.has(name)) return; given.set(q, name); used.add(name); };
    // Two streets that do meet, whatever the municipal map says: where the first mystery is.
    const c = story ? { x: 330, z: 640 } : g.centres[0] || { x: 0, z: 0 }, cross = meet(g, c.x, c.z, was);
    if (cross) { give(cross.a, 'Pilgrim Avenue'); give(cross.b, 'Wren Street'); }
    if (story) { const over = g.roads.find((r) => r.bridge); if (over) give(was.get(String(over.name).replace(/ Bridge$/, '')), 'Meridian Road'); }
    const rest = NAMED.filter((n) => !used.has(n)); for (const q of all) { if (!rest.length) break; if (!given.has(q)) give(q, rest.shift()); }
    const pool = []; for (const t of TYPES) { const S = STEMS.slice(); for (let i = S.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [S[i], S[j]] = [S[j], S[i]]; } for (const s of S) pool.push(s + ' ' + t); }
    let at = 0; for (const q of all) while (!given.has(q)) give(q, pool[at] || 'Street ' + (at + 1)) || at++;
    for (const [q, name] of given) for (const r of q.roads) r.name = r.bridge ? name.replace(/ (Road|Street|Lane|Avenue|Way)$/, '') + ' Bridge' : name;
    for (const p of (g.city && g.city.parcels) || []) { const q = was.get(String(p.street || '').replace(/ Bridge$/, '')); if (q) p.street = given.get(q); }
    return cross ? { x: cross.x, z: cross.z } : null;
  }
  /** The junction nearest to (x, z) of two streets long enough to be told apart. */
  function meet(g, x, z, was) {
    const ends = new Map(); let best = null, far = Infinity;
    for (const r of g.roads) { if (r.bridge) continue; for (const p of [r.line[0], r.line[r.line.length - 1]]) { const k = Math.round(p[0]) + '/' + Math.round(p[1]); if (!ends.has(k)) ends.set(k, { p, S: new Set() }); ends.get(k).S.add(was.get(String(r.name || 'Street'))); } }
    for (const { p, S } of ends.values()) { const L = [...S].filter((q) => q && q.l > 170); if (L.length < 2) continue; const d = Math.hypot(p[0] - x, p[1] - z); if (d < far) { far = d; L.sort((a, b) => b.l - a.l); best = { a: L[0], b: L[1], x: p[0], z: p[1] }; } }
    return best;
  }
  const USUAL = { Downtown: ['The Exchange', 'exchange'], Waterfront: ['Port Mercy', 'mercy'], Northside: ['Northpoint', 'northpoint'], Southside: ['Bellweather', 'bell'], Westend: ['Crown Heights', 'crown'], Eastside: ['The Flats', 'flats'], Park: ['The Commons', 'commons'], 'Civic Centre': ['Old Borough', 'borough'], Works: ['Ashwick', 'ashwick'], 'Market Street': ['Westmarket', 'westmarket'] };
  function districts(g, story) {
    if (story) return STORY.districts.map((d) => ({ ...d }));
    const out = []; for (const c of g.centres) { const [name, id] = USUAL[c.name] || [c.name, c.name.toLowerCase().replace(/\W+/g, '')]; if (out.some((d) => d.id === id)) continue; const n = STORY.districts.find((d) => d.id === id); out.push({ id, name, x: c.x, z: c.z, note: n ? n.note : '' }); }
    return out;
  }
  function districtAt(D, x, z) { let best = null, far = Infinity; for (const d of D) { const l = Math.hypot(d.x - x, d.z - z) / (d.k || 1); if (l < far && (d.id !== 'isle' || l < 260)) { far = l; best = d; } } return best; }

  /* ------------------------------------------------------------------------------------------------ what has been walked */
  const PIECE = 40;
  function survey(g, D) {
    const P = [], CB = 80, cells = new Map(), total = {}, streets = new Map(), lens = new Map();
    // was: how each road was cut before, by its id: laid again, it is cut into as many, at the same shares of its length, so that the pieces keep their places in the list and a saved game (pack) its meaning.
    function lay(was) { P.length = 0; cells.clear(); streets.clear(); lens.clear(); for (const k in total) delete total[k]; const ids = RN().ids(g.roads); g.roads.forEach((r, i) => {
      if (!r.city) return; let at = 0, s = 0, pts = [r.line[0]]; const old = was && was.get(ids[i]), K = old && old.cuts.map((v) => v / old.len * r.line.reduce((q, p, k) => (k ? q + Math.hypot(p[0] - r.line[k - 1][0], p[1] - r.line[k - 1][1]) : 0), 0)), piece = () => (K ? (K.length ? K[0] - at : Infinity) : PIECE); const cut = (last) => { if (pts.length < 2 || s < .5 && !last) return; const m = pts[pts.length >> 1], d = D ? districtAt(D, m[0], m[1]) : null, id = P.length; P.push({ id, i, road: ids[i], a: at, b: at += s, name: r.name, half: r.half, len: s, pts, d: d ? d.id : '', bridge: !!r.bridge }); if (d) { const t = total[d.id] = total[d.id] || { len: 0 }; t.len += s; } if (!streets.has(r.name)) streets.set(r.name, []); streets.get(r.name).push(id);
        const seen = new Set(); for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 30)); for (let q = 0; q <= n; q++) { const c = Math.floor((a[0] + (b[0] - a[0]) * q / n) / CB) + ',' + Math.floor((a[1] + (b[1] - a[1]) * q / n) / CB); if (seen.has(c)) continue; seen.add(c); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(id); } } };
      for (let k = 1; k < r.line.length; k++) {
        let a = r.line[k - 1]; const b = r.line[k]; let l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (l > 1e-6 && s + l > piece() * (K ? 1 : 1.25)) { const t = (piece() - s) / l, m = t > 0 ? [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] : a; if (t > 0) { s += l * t; pts.push(m); } cut(); if (K) K.shift(); pts = [m]; s = 0; a = m; l = Math.hypot(b[0] - a[0], b[1] - a[1]); }
        if (l > 1e-6) { pts.push(b); s += l; }
      }
      cut(true); lens.set(ids[i], at);
    }); } lay();
    let seen = new Uint8Array(P.length); const of = (p, x, z) => { let best = Infinity; for (let k = 1; k < p.pts.length; k++) { const [ax, az] = p.pts[k - 1], [bx, bz] = p.pts[k], X = bx - ax, Z = bz - az, t = clamp(((x - ax) * X + (z - az) * Z) / (X * X + Z * Z || 1), 0, 1); best = Math.min(best, Math.hypot(ax + X * t - x, az + Z * t - z)); } return best; };
    function near(x, z) { let best = null, far = Infinity; const i = Math.floor(x / CB), j = Math.floor(z / CB); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const id of cells.get((i + a) + ',' + (j + b)) || []) { const d = of(P[id], x, z); if (d < far) { far = d; best = P[id]; } } return best ? { piece: best, d: far, name: best.name } : null; }
    const S = {
      pieces: P, seen, streets, total, near,
      /** Stood on or beside: the piece counts as walked. → { piece, fresh, street: the first time in this street } */
      visit(x, z) { const q = near(x, z); if (!q || q.d > q.piece.half + 7) return null; const fresh = !seen[q.piece.id]; let street = false; if (fresh) { street = !streets.get(q.name).some((id) => seen[id]); seen[q.piece.id] = 1; } return { piece: q.piece, fresh, street, name: q.name }; },
      /** The share walked, of the city or of a district: by length. */
      share(d) { let a = 0, b = 0; for (const p of P) { if (d && p.d !== d) continue; b += p.len; if (seen[p.id]) a += p.len; } return b ? a / b : 0; },
      /** What has been walked, by road and metres along it, whatever pieces it was counted in: { road: { len, name, at: [[from, to] …], pts: [a point of each] } }. */
      marks() { const M = {}; for (const p of P) if (seen[p.id]) { const m = M[p.road] || (M[p.road] = { len: lens.get(p.road), name: p.name, at: [], mid: [] }), l = m.at[m.at.length - 1]; if (l && Math.abs(l[1] - p.a) < .01) l[1] = p.b; else m.at.push([p.a, p.b]); m.mid.push([(p.a + p.b) / 2, ...along(p.pts, p.len / 2)]); } return M; },
      /** Those marks on the roads as they are now: a piece counts as walked if half of it was. By the road's id; where the road is gone, by what became of
       *  it (into: { road: [{ road, from: [a, b], to: [c, d] }] }: parted, joined, moved); failing that, by the place, if one street of that name and no
       *  other runs there. Nothing is given to a street that was not walked: → { kept, lost: [{ road, name, at, why }] } */
      adopt(M, into = {}) {
        const on = new Map(), lost = []; let kept = 0; const give = (road, a, b) => { if (!on.has(road)) on.set(road, []); on.get(road).push([a, b]); }, first = new Map(); for (const p of P) if (!first.has(p.road)) first.set(p.road, p);
        for (const [road, m] of Object.entries(M)) {
          if (into[road]) { for (const [a, b] of m.at) { let any = false; for (const q of into[road]) { const [c, d] = q.from, [e, f] = q.to, x = Math.max(a, c), y = Math.min(b, d); if (y <= x || !lens.has(q.road)) continue; const at = (v) => e + (v - c) / (d - c) * (f - e), u = at(x), v = at(y); give(q.road, Math.min(u, v), Math.max(u, v)); any = true; } if (!any) lost.push({ road, name: m.name, at: [a, b], why: 'gone' }); } continue; }
          if (lens.has(road)) { const k = lens.get(road) / (m.len || lens.get(road)); for (const [a, b] of m.at) give(road, a * k, b * k); continue; }
          for (const [s, x, z] of m.mid || []) { const near = P.filter((p) => Math.abs(p.pts[0][0] - x) < 90 && Math.abs(p.pts[0][1] - z) < 90 && of(p, x, z) < p.half + 3), roads = new Set(near.map((p) => p.road)), p = near[0]; if (roads.size === 1 && p.name === m.name) { const q = near.sort((u, v) => of(u, x, z) - of(v, x, z))[0]; give(q.road, q.a, q.b); } else lost.push({ road, name: m.name, at: [s, s], why: roads.size > 1 ? 'more than one' : roads.size ? 'another street' : 'gone' }); }
        }
        seen.fill(0); for (const p of P) { let n = 0; for (const [a, b] of on.get(p.road) || []) n += Math.max(0, Math.min(b, p.b) - Math.max(a, p.a)); if (n >= p.len * .5 - 1e-6) { seen[p.id] = 1; kept++; } } return { kept, lost };
      },
      /** The roads are others now (roadworks.js): the pieces anew, and what was walked still is. */
      relay(into) { const M = S.marks(), was = new Map(); for (const p of P) { if (!was.has(p.road)) was.set(p.road, { len: lens.get(p.road), cuts: [] }); if (p.a > 0) was.get(p.road).cuts.push(p.a); } lay(was); S.seen = seen = new Uint8Array(P.length); return S.adopt(M, into); },
      pack() { let s = ''; for (let i = 0; i < seen.length; i += 6) { let v = 0; for (let k = 0; k < 6; k++) if (seen[i + k]) v |= 1 << k; s += B64[v]; } return s; },
      unpack(s) { seen.fill(0); if (typeof s === 'string') for (let i = 0; i < s.length; i++) { const v = B64.indexOf(s[i]); if (v > 0) for (let k = 0; k < 6; k++) if (v >> k & 1 && i * 6 + k < seen.length) seen[i * 6 + k] = 1; } },
    };
    return S;
  }
  function along(pts, s) { for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s <= l || i === pts.length - 1) { const t = l ? Math.min(1, s / l) : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; } s -= l; } return pts[0]; }
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  /* ------------------------------------------------------------------------------------------------ the ground, looked up */
  function ground(g) {
    const { n, span, cell, H, sea, lake } = g, hk = (i, j) => i * 100003 + j, RB = 40, rh = new Map(), bh = new Map();
    for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], q = [a[0], a[1], b[0], b[1], r.half, r]; for (let x = Math.floor((Math.min(a[0], b[0]) - 45) / RB); x <= Math.floor((Math.max(a[0], b[0]) + 45) / RB); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - 45) / RB); z <= Math.floor((Math.max(a[1], b[1]) + 45) / RB); z++) { const k = hk(x, z); if (!rh.has(k)) rh.set(k, []); rh.get(k).push(q); } }
    for (const b of g.buildings) { const r = Math.hypot(b.w || 8, b.depth || 8) / 2 + 24; for (let i = Math.floor((b.x - r) / RB); i <= Math.floor((b.x + r) / RB); i++) for (let j = Math.floor((b.z - r) / RB); j <= Math.floor((b.z + r) / RB); j++) { const k = hk(i, j); if (!bh.has(k)) bh.set(k, []); bh.get(k).push(b); } }
    const y = (x, z) => { const i = clamp((x + span / 2) / cell, 0, n - 1.001), j = clamp((z + span / 2) / cell, 0, n - 1.001), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
    const dry = (x, z) => { if (Math.abs(x) > span / 2 - 12 || Math.abs(z) > span / 2 - 12) return false; const k = clamp(Math.round((z + span / 2) / cell), 0, n - 1) * n + clamp(Math.round((x + span / 2) / cell), 0, n - 1); return !sea[k] && !(lake && lake[k]) && H[k] > .9; };
    /** The nearest street: { gap (m from its edge), x, z on its middle, dx, dz along it, r }. */
    const street = (x, z) => { let best = null, far = 45; for (const [ax, az, bx, bz, h, r] of rh.get(hk(Math.floor(x / RB), Math.floor(z / RB))) || []) { const X = bx - ax, Z = bz - az, L = X * X + Z * Z || 1, t = clamp(((x - ax) * X + (z - az) * Z) / L, 0, 1), d = Math.hypot(x - ax - X * t, z - az - Z * t) - h; if (d < far) { const l = Math.sqrt(L); far = d; best = { gap: d, x: ax + X * t, z: az + Z * t, dx: X / l, dz: Z / l, half: h, r }; } } return best; };
    const built = (x, z, m) => { for (const b of bh.get(hk(Math.floor(x / RB), Math.floor(z / RB))) || []) { const dx = x - b.x, dz = z - b.z, ux = Math.cos(b.angle || 0), uz = Math.sin(b.angle || 0); if (Math.abs(dx * ux + dz * uz) < (b.w || 8) / 2 + m && Math.abs(dz * ux - dx * uz) < (b.depth || 8) / 2 + m) return true; } return false; };
    return { y, dry, street, built };
  }
  ground.at = (g, x, z) => { const i = clamp((x + g.span / 2) / g.cell, 0, g.n - 1.001), j = clamp((z + g.span / 2) / g.cell, 0, g.n - 1.001), k = Math.floor(i) + g.n * Math.floor(j), a = i % 1, b = j % 1, H = g.H; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + g.n] * (1 - a) + H[k + g.n + 1] * a) * b; };
  /** A place on the pavement near (x, z), looking at the street: { x, z, h } (h as cityactivity.js: from +x toward +z). */
  function kerb(G, x, z, taken = []) {
    for (let r = 0; r <= 330; r += 7) for (let i = 0, n = r ? Math.ceil(TAU * r / 14) : 1; i < n; i++) {
      const a = i / n * TAU + r, q = G.street(x + Math.cos(a) * r, z + Math.sin(a) * r); if (!q || q.r.bridge || !q.r.city) continue;
      for (const s of [1, -1]) { const o = q.half + 1.75, X = q.x - q.dz * s * o, Z = q.z + q.dx * s * o, w = G.street(X, Z); if (!w || w.gap < 1.5 || !G.dry(X, Z) || G.built(X, Z, .7) || taken.some((t) => Math.hypot(t.x - X, t.z - Z) < (t.r || 0) + 3.5)) continue; return { x: X, z: Z, h: Math.atan2(q.z - Z, q.x - X) }; }
    }
    return { x, z, h: 0 };
  }

  /* ------------------------------------------------------------------------------------------------ the shrines, and what lies about */
  const SYMBOLS = ['eye', 'feather', 'spiral', 'vessel', 'crown', 'mirror', 'wing'];
  const RADIUS = [0, 1.5, 2.6, 6, 9, 13, 24], GUARDS = [0, 0, 1, 3, 6, 6, 0];
  /** Open ground for something r across, as near (x, z) as can be: near a street, off it, not in the water, not too steep. */
  function clearing(G, taken, x, z, r, reach = 420, seed = 0) {
    for (const ease of [1, .7]) for (let d = 0; d <= reach; d += Math.max(4, r * .6)) for (let i = 0, n = d ? Math.ceil(TAU * d / Math.max(6, r)) : 1; i < n; i++) {
      const a = i / n * TAU + seed, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, k = r * ease; if (!G.dry(X, Z) || G.built(X, Z, k + 1) || taken.some((t) => Math.hypot(t.x - X, t.z - Z) < (t.r || 2) + r + 10)) continue;
      const q = G.street(X, Z); if (q && q.gap < k + 1.6) continue; let lo = 1e9, hi = -1e9, ok = true;
      for (let j = 0; j < 8 && ok; j++) { const u = X + Math.cos(j * TAU / 8) * k, v = Z + Math.sin(j * TAU / 8) * k; if (!G.dry(u, v) || G.built(u, v, .8)) { ok = false; break; } const h = G.y(u, v); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (!ok || hi - lo > Math.max(.5, k * .34)) continue;
      const to = q ? Math.atan2(q.x - X, -(q.z - Z)) : 0; return { x: X, z: Z, r, yaw: to, low: lo, high: hi }; // yaw: its front, toward the street
    }
    return null;
  }
  function lay(g, { story = false, seed = 1, D = districts(g, story), cross = null, things = [], lost = {} } = {}) {
    const G = ground(g), rnd = seeded(seed * 977 + 5), taken = ((g.city && g.city.works && g.city.works.camps) || []).map((c) => ({ x: c.x, z: c.z, r: c.r })).concat((g.city && g.city.works && g.city.works.doors || []).map((d) => ({ x: d.x, z: d.z, r: 3 })), (g.city && g.city.works && g.city.works.sites || []).filter((q) => q.hero).map((q) => ({ x: q.x, z: q.z, r: Math.hypot(q.w, q.d) / 2 }))), sites = [], items = [], at = {}, streets = g.roads.filter((r) => r.city && !r.bridge && r.line.length > 1);
    const pick = (L) => L[Math.floor(rnd() * L.length) % L.length], add = (s) => { const d = districtAt(D, s.x, s.z); const q = { ...s, d: d ? d.id : '', where: d ? d.name : '' }; sites.push(q); taken.push(q); return q; };
    const spot = (tier, x, z, more, reach) => { const c = clearing(G, taken, x, z, RADIUS[tier], reach, rnd() * TAU); return c && add({ id: more.id || 's' + sites.length, tier, guards: GUARDS[tier], ...c, ...more }); };
    if (story) {
      for (const id of SYMBOLS.concat('nest')) { const [x, z] = STORY.bearings[id], nest = id === 'nest'; if (nest) add({ id, tier: 6, kind: 'nest', symbol: 'wing', guards: 0, x, z, r: RADIUS[6], yaw: -Math.PI / 2, low: G.y(x, z), high: G.y(x, z) }); else spot(5, x, z, { id, kind: id, symbol: id }, 700); }
      for (const [id, x, z, kind] of [['rookery', 60, 760, 'temple'], ['secondegg', -620, -1010, 'temple'], ['counting', -560, -330, 'temple']]) spot(4, x, z, { id, kind }, 420);
    } else { const c = g.centres[1] || g.centres[0]; spot(4, c.x, c.z, { id: 'temple', kind: 'temple' }, 700); }
    if (cross) taken.push({ x: cross.x, z: cross.z, r: 4 });
    const want = story ? [[3, 11, 170], [2, 16, 110], [1, 28, 60]] : [[3, 6, 190], [2, 10, 120], [1, 16, 80]], c0 = g.centres[0] || { x: 0, z: 0 };
    let k = 0; for (const [tier, n, apart] of want) for (let i = 0, tries = 0; i < n && tries < n * 14; tries++) {
      const r = pick(streets), p = pick(r.line); if (!story && Math.hypot(p[0] - c0.x, p[1] - c0.z) > 1500 || taken.some((t) => Math.hypot(t.x - p[0], t.z - p[1]) < (t.tier ? apart : t.r + 6))) continue;
      if (spot(tier, p[0], p[1], { symbol: SYMBOLS[k % 7], kind: tier === 3 ? ['totem', 'stones', 'arch'][k % 3] : tier === 2 ? 'offering' : 'mark', guards: tier === 2 ? k % 3 : tier === 3 ? 2 + k % 3 : 0 }, 60)) { i++; k++; }
    }
    // What the story's people and objects need: pavements near where they are to be. Each is out of the others' way.
    for (const [id, x, z, how] of things) { const q = how && how.r ? clearing(G, taken, x, z, how.r, how.reach || 300) : null; const p = q ? { ...q, ...how, id, r: how.r, h: q.yaw - Math.PI / 2 } : { ...kerb(G, x, z, taken), r: 1.5 }; at[id] = p; taken.push(p); }
    if (cross) at.crossing = { x: cross.x, z: cross.z, r: 8, h: 0 };
    // Lost things: on the pavement, or in the grass by a shrine.
    let n = 0; for (const [id, count] of Object.entries(lost)) for (let i = 0; i < count; i++) {
      const by = n % 4 === 3 && sites.length ? pick(sites.filter((s) => s.tier < 4)) : null, r = pick(streets), p = by ? [by.x + (rnd() - .5) * 26, by.z + (rnd() - .5) * 26] : pick(r.line); if (!story && Math.hypot(p[0] - c0.x, p[1] - c0.z) > 1300) { i--; if (rnd() < .02) break; continue; }
      const q = kerb(G, p[0] + (rnd() - .5) * 12, p[1] + (rnd() - .5) * 12, taken), d = districtAt(D, q.x, q.z); items.push({ k: n++, id, x: q.x, z: q.z, d: d ? d.id : '' }); taken.push({ x: q.x, z: q.z, r: 1 });
    }
    return { sites, items, at, D, G };
  }
  /** Room for them: the trees and the furniture make way, and what is solid is walled (S: what shapes.js says is solid of a site). */
  function settle(g, L, WK, solid) {
    const W = WK && WK.plan(g); if (!W) return null; const all = L.sites.concat(Object.values(L.at).filter((p) => p.r > 2));
    for (const s of all) { W.camps.push({ x: s.x, z: s.z, r: s.r + 5, floor: s.r - (s.tier === 5 ? .8 : s.kind === 'van' ? 1 : .3) }); if (s.r >= 5) level(g, s); }
    for (const A of [W.props, W.base && W.base.props]) if (A) for (let i = A.length - 1; i >= 0; i--) if (all.some((s) => Math.hypot(s.x - A[i].x, s.z - A[i].z) < s.r + 1.2)) { const p = A[i]; if (p.block) p.block.off = true; A.splice(i, 1); } if (W.reindex) W.reindex(); // from the plan itself, so that they stay away when it is dealt out again
    for (const s of all) for (const [x, z, w, d, yaw] of (solid && solid(s)) || []) { const c = Math.cos(yaw), n = Math.sin(yaw), ring = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => [x + a * w / 2 * c - b * d / 2 * n, z + a * w / 2 * n + b * d / 2 * c]); W.blocks.push({ rings: [ring], works: 'shrine', x, z, w, depth: d, height: 3 }); }
    return W;
  }

  /** The ground under a large one made flat, and brought back to what it was over the next few metres. */
  function level(g, s) {
    const { n, span, cell, H } = g, reach = s.r + 10, y = ground.at(g, s.x, s.z), at = (v) => (v + span / 2) / cell;
    for (let j = Math.max(0, Math.floor(at(s.z - reach))); j <= Math.min(n - 1, Math.ceil(at(s.z + reach))); j++) for (let i = Math.max(0, Math.floor(at(s.x - reach))); i <= Math.min(n - 1, Math.ceil(at(s.x + reach))); i++) {
      const d = Math.hypot(i * cell - span / 2 - s.x, j * cell - span / 2 - s.z), t = clamp((d - s.r - 1) / 9, 0, 1), k = j * n + i; if (t < 1 && H[k] > .5) H[k] = y + (H[k] - y) * t * t * (3 - 2 * t);
    }
  }

  /** What else has a name on the map: parks (the larger patches of them), works out of town, the pier, bridges. [{ name, kind, x, z, size }] */
  const GREENS = ['Dovecote Green', 'Mourning Common', 'Feather Park', 'The Long Grass', 'Pigeon Commons', 'Halfway Park', 'Crumb Meadow', 'Old Drill Ground', 'Saint Columba’s Green', 'Seven Elms', 'The Roost Gardens', 'Goose Lawn', 'Lantern Park', 'Quiet Acre'];
  function places(g, WK) {
    const out = [], c = g.city, k = c.districts.indexOf('park'), G = c.G, seen = new Uint8Array(G * G), P = [], xy = (i) => (i + .5) * c.gc - g.span / 2;
    for (let q = 0; q < G * G; q++) { if (seen[q] || c.zones[q] !== k) continue; const st = [q], cells = []; seen[q] = 1; while (st.length) { const v = st.pop(), i = v % G, j = (v - i) / G; cells.push(v); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const w = (j + b) * G + i + a; if (i + a < 0 || i + a >= G || j + b < 0 || j + b >= G || seen[w] || c.zones[w] !== k) continue; seen[w] = 1; st.push(w); } } if (cells.length > 9) { const mx = cells.reduce((s, v) => s + v % G, 0) / cells.length, mz = cells.reduce((s, v) => s + Math.floor(v / G), 0) / cells.length, m = cells.reduce((b, v) => (Math.hypot(v % G - mx, Math.floor(v / G) - mz) < Math.hypot(b % G - mx, Math.floor(b / G) - mz) ? v : b)); P.push({ kind: 'park', x: xy(m % G), z: xy(Math.floor(m / G)), size: Math.sqrt(cells.length) * c.gc, cells }); } }
    P.sort((a, b) => b.size - a.size).slice(0, GREENS.length).forEach((p, i) => out.push({ ...p, name: GREENS[i] }));
    const N = { plant: 'Power Plant', lagoons: 'Sewage Lagoons', substation: 'Substation', beach: 'Bathing Beach', quarry: 'Quarry', stadium: 'Stadium' }; for (const q of (WK && WK.plan(g) || { sites: [] }).sites) out.push({ kind: 'works', name: q.name || N[q.kind] || q.kind.charAt(0).toUpperCase() + q.kind.slice(1), x: q.x, z: q.z, size: 90 });
    const over = new Set(); for (const r of g.roads) if (r.bridge && !over.has(r.name)) { over.add(r.name); const a = r.line[0], b = r.line[r.line.length - 1]; out.push({ kind: 'bridge', name: r.name, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, size: 70 }); } return out;
  }
  /** The streets as a web (roadnet.js), for those who go by them: ways(g).from(ax, az, bx, bz) → [[x, z] …], the shortest way round by the streets,
   *  with the steps to the first and from the last; null where none leads there. nodes: every corner and bend of the streets. net: the network. */
  function ways(g) {
    let net = null; const nodes = []; relay(); function relay() { net = RN().of(g); const at = new Set(); nodes.length = 0; for (const l of net.links) if (l.access.traffic) for (const p of l.line) { const k = net.metric.key(p); if (!at.has(k)) { at.add(k); nodes.push({ x: p[0], z: p[1] }); } } }
    function from(ax, az, bx, bz) { const r = net.route([ax, az], [bx, bz], { use: 'traffic', max: 4000 }); if (r.status !== 'ok' && r.status !== 'here') return null; const out = [[ax, az]]; for (const p of [...r.line, [bx, bz]]) if (Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > .5) out.push(p); if (out.length < 2) out.push([bx, bz]); return out; }
    return { from, nodes, relay, get net() { return net; } };
  }

  const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  function bearing(ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, a = (Math.atan2(dx, -dz) + TAU) % TAU, deg = Math.round(a * 360 / TAU) % 360; return { d: Math.hypot(dx, dz), a, deg, name: POINTS[Math.round(deg / 22.5) % 16] }; }
  /** → “342 m · NE · 047°”. */
  const course = (b) => (b.d < 995 ? Math.round(b.d) + ' m' : (b.d / 1000).toFixed(1) + ' km') + ' · ' + b.name + ' · ' + String(b.deg).padStart(3, '0') + '°';
  return { STORY, params, print, shape, surround, christen, NAMED, OLD, districts, districtAt, survey, ground, kerb, clearing, lay, settle, SYMBOLS, RADIUS, bearing, course, ways, places, seeded };
});
