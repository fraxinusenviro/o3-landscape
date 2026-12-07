/* OZONE Terrain & Vegetation Engine — BOTANY BLAST (working title): a plant-finding game on the landscape in front of you.
 *
 * THE GAME   Observations of Nova Scotia's vascular plants are placed over the square, each where the ground suits it: a
 *            pitcher plant on the bog, cattail in the marsh, sugar maple under hardwoods, plantain by the road. Each floats
 *            above its spot as a badge (its colour and glyph say what kind of plant) on a beam of light. Walk, drive or fly to
 *            one and it is collected: a card shows the plant — its photograph, names, family, conservation rank, where it
 *            grows — and it joins your list with its points.
 * MODES      BLITZ: ten minutes, as many points as you can. SURVEY: no clock; find everything.
 * POINTS     Less-photographed plants are worth more (60 down to 10 by NSFLORA's five frequency tiers); a plant of
 *            conservation concern adds 200 (S1), 120 (S2) or 60 (S3); an introduced plant is worth half; the first of a
 *            family adds 20 and the first from a habitat 30; another observation of a plant you have is worth 5. Finds within
 *            25 s of each other build a streak, to ×1.5.
 * THE MAP    H lays a heat map over the ground: how many DIFFERENT plants not yet on your list are within reach of each
 *            place. It is the hunt's guide, and it fades as you collect.
 *
 * NOT RECORDS  The placements are GENERATED from the terrain, the water and the vegetation of the scene. They are not
 *            observations of anything: no real locality of any plant, rare or common, is used or implied. The game says so on
 *            its start card and its list.
 * THE PLANTS  games/botanyblast/species.json, built by tools/build-botany.mjs from fraxinusenviro/NSFLORA (Fraxinus: NS Flora Explorer):
 *            1,482 species with a licensed photograph. Sources and licences: games/botanyblast/SOURCES.md. Photographs are shown from
 *            iNaturalist's open-data store with their observer and licence; none is copied here.
 *
 * The rules — habitat of a place, which plants suit it, placement, points, the heat map — are pure and tested
 * (test/botany.test.js). The rest needs the explorer. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.BotanyBlast = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const HABITATS = ['hardwood-forest', 'coniferous-forest', 'swamp', 'peatland', 'marsh', 'floodplain', 'shore', 'aquatic', 'salt-marsh', 'anthropogenic'];
  const HABITAT_LABEL = { 'hardwood-forest': 'Hardwood forest', 'coniferous-forest': 'Coniferous forest', swamp: 'Swamp', peatland: 'Bog and fen', marsh: 'Marsh', floodplain: 'Floodplain', shore: 'Shore', aquatic: 'Open water', 'salt-marsh': 'Salt marsh', anthropogenic: 'Roadside and disturbed ground', open: 'Open ground', forest: 'Forest' };
  const GROUP_LABEL = { tree: 'Tree', shrub: 'Shrub', vine: 'Vine', 'fern-ally': 'Fern or ally', graminoid: 'Grass, sedge or rush', 'forest-herb': 'Forest herb', 'wetland-herb': 'Wetland herb', 'aquatic-plant': 'Aquatic plant', 'other-herb': 'Herb', unclassified: 'Plant' };
  const GROUP_COLOR = { tree: [0.20, 0.55, 0.25], shrub: [0.55, 0.42, 0.20], vine: [0.52, 0.30, 0.62], 'fern-ally': [0.12, 0.60, 0.50], graminoid: [0.78, 0.68, 0.22], 'forest-herb': [0.86, 0.36, 0.52], 'wetland-herb': [0.22, 0.56, 0.84], 'aquatic-plant': [0.14, 0.38, 0.78], 'other-herb': [0.92, 0.52, 0.18], unclassified: [0.6, 0.6, 0.6] };

  /** The species list as objects, from species.json (rows of the fields it names). */
  function decode(data) {
    const F = data.fields, ix = (k) => F.indexOf(k);
    return data.species.map((r, i) => ({ i, slug: r[ix('slug')], scientific: r[ix('scientific')], common: r[ix('common')], family: r[ix('family')], group: data.groups[r[ix('group')]] || 'unclassified',
      habitats: r[ix('habitats')].map((h) => data.habitats[h]), wetland: r[ix('wetland')], srank: r[ix('srank')], origin: data.origins[r[ix('origin')]], tier: r[ix('tier')], habitat: r[ix('habitat')],
      photo: data.photo + r[ix('photo')].replace('.', '/small.'), photoLarge: data.photo + r[ix('photo')].replace('.', '/medium.'), by: r[ix('by')], observation: data.observation + r[ix('observation')], licence: data.licences[r[ix('licence')]], page: data.page + 'taxon/' + r[ix('slug')] }));
  }
  /** A subnational rank as a number, by its RARER end: S1 → 1, 'S2S3' → 2, 'S4?' → 4; SNA, SNR, SU, SH, SX → null. */
  function rankNum(srank) { const m = /^S([1-5])/.exec(String(srank || '')); return m ? +m[1] : null; }
  const concern = (sp) => { const r = rankNum(sp.srank); return sp.origin === 'native' && r != null && r <= 3 ? r : 0; };

  /**
   * What kinds of place a spot is, 0..1 each, from what the scene knows of it. s: { depth (m of still water; ≤ 0 none) ·
   * shore (m to the nearest water, null if none near) · chan (m to the nearest channel, null) · wet 0..1 · forest 0..1 (tree
   * cover) · conifer 0..1 (share of the trees) · road 0..1 (road, building or hard ground at or beside it) · biome, cls (the
   * land model's stand, if any) · salt (true only where the land model says salt marsh) }. Returns the ten NSFLORA habitat
   * tags plus `open` and `forest` (for plants the flora gives no habitat tag).
   */
  function siteHabitats(s) {
    const wet = clamp(s.wet || 0, 0, 1), forest = clamp(s.forest || 0, 0, 1), con = clamp(s.conifer == null ? 0.5 : s.conifer, 0, 1), inWater = (s.depth || 0) > 0.03, b = s.biome, c = s.cls;
    const near = (d, r) => (d == null ? 0 : clamp(1 - d / r, 0, 1)), dry = 1 - wet, bog = b === 'bog' || c === 'bog' ? 1 : 0;
    const h = {};
    h.aquatic = inWater ? clamp(1.2 - (s.depth - 0.03) / 1.5, 0.25, 1) : 0;
    h.shore = inWater ? ((s.depth || 0) < 0.35 ? 0.8 : 0.15) : near(s.shore, 9);
    h['salt-marsh'] = s.salt || b === 'saltmarsh' ? 1 : 0;
    h.peatland = inWater ? 0 : Math.max(bog, b === 'swamp' ? 0.3 : 0, wet > 0.8 && forest < 0.25 ? 0.35 : 0);
    h.marsh = Math.max(b === 'marsh' || b === 'shallows' ? 1 : 0, inWater ? ((s.depth || 0) < 0.5 ? 0.7 : 0) : wet * (1 - forest) * (bog ? 0.3 : 0.9));
    h.swamp = inWater ? 0 : Math.max(b === 'swamp' ? 1 : 0, wet * forest);
    h.floodplain = inWater ? 0 : near(s.chan, 14) * (0.4 + 0.6 * wet);
    h['hardwood-forest'] = inWater ? 0 : forest * (1 - con) * (0.35 + 0.65 * dry);
    h['coniferous-forest'] = inWater ? 0 : forest * con * (0.35 + 0.65 * dry);
    h.anthropogenic = inWater ? 0 : Math.max(clamp(s.road || 0, 0, 1), c === 'urban' ? 0.9 : c === 'agri' || c === 'oldfield' || c === 'utility' ? 0.6 : c === 'harvest' ? 0.4 : 0);
    h.open = inWater ? 0 : (1 - forest) * (0.3 + 0.7 * dry);
    h.forest = inWater ? 0 : forest;
    return h;
  }
  /** The place's leading habitat tag (for the card and the "first from a habitat" bonus). */
  function leadHabitat(h) { let best = 'open', v = 0; for (const k of HABITATS) if (h[k] > v) { v = h[k]; best = k; } if (v < 0.25) best = h.forest > h.open ? 'forest' : 'open'; return best; }
  const GROUP_SITE = { tree: 'forest', shrub: 'forest', vine: 'forest', 'fern-ally': 'forest', 'forest-herb': 'forest', graminoid: 'open', 'other-herb': 'open', unclassified: 'open', 'wetland-herb': 'marsh', 'aquatic-plant': 'aquatic' };
  /** How well a place suits a plant, 0..1: its habitat tags against the place (its best), or its growth form where it has none; its wetland class against how wet the place is. */
  function suitability(sp, h, wet) {
    let s = 0; if (sp.habitats.length) for (const k of sp.habitats) s = Math.max(s, h[k] || 0); else { s = (h[GROUP_SITE[sp.group] || 'open'] || 0) * 0.8; if (sp.group === 'shrub' || sp.group === 'fern-ally') s = Math.max(s, (h.open || 0) * 0.4); }
    if (s <= 0) return 0; const w = clamp(wet || 0, 0, 1), aq = h.aquatic > 0;
    if (sp.wetland === 'obl') s *= aq ? 1 : 0.1 + 0.9 * w; else if (sp.wetland === 'facw') s *= aq ? 0.5 : 0.35 + 0.65 * w; else if (sp.wetland === 'facu') s *= aq ? 0 : 1 - 0.6 * w; else if (sp.wetland === 'upl') s *= aq ? 0 : 1 - 0.92 * w;
    else if (aq && sp.group !== 'aquatic-plant' && sp.group !== 'wetland-herb' && sp.group !== 'graminoid') s = 0;
    return s;
  }
  const TIER_W = [0, 1, 2, 4, 7, 12];
  /** How often a plant turns up, all else equal: common, much-photographed plants often; plants of conservation concern seldom. */
  function abundance(sp) { const c = concern(sp); return (TIER_W[sp.tier] || 1) * (c === 1 ? 0.12 : c === 2 ? 0.2 : c === 3 ? 0.4 : 1); }

  function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /**
   * Place the observations. o: { species (decoded) · width, depth (m) · count · seed · siteAt(x, z) → the description
   * siteHabitats takes, or null where nothing can stand · minGap (m, default 7) }. Six in ten stand in loose HOTSPOTS — richer
   * ground draws more of them — and the rest are spread evenly. Returns [{ id, sp (index into species), x, z, habitat, concern }].
   */
  function place(o) {
    const R = mulberry(o.seed || 1), S = o.species, out = [], gap = o.minGap || 7, cell = gap, taken = new Map(), W = o.width * 0.96, D = o.depth * 0.96;
    const key = (x, z) => Math.floor(x / cell) + ':' + Math.floor(z / cell);
    const free = (x, z) => { const i = Math.floor(x / cell), j = Math.floor(z / cell); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = taken.get(a + ':' + b); if (l) for (const p of l) if ((p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z) < gap * gap) return false; } return true; };
    const ab = S.map(abundance), wts = new Float64Array(S.length);
    const richness = (h) => { let n = 0; for (const k of HABITATS) n += Math.min(1, h[k] * 1.5); return 0.25 + n; };
    // hotspots: candidate points weighted by how many kinds of place meet there
    const spots = [], nSpots = Math.max(3, Math.round(o.count / 6));
    for (let t = 0; t < nSpots * 30 && spots.length < nSpots; t++) { const x = (R() - 0.5) * W, z = (R() - 0.5) * D, s = o.siteAt(x, z); if (!s) continue; if (R() < richness(siteHabitats(s)) / 3.2) spots.push([x, z, 14 + R() * 26]); }
    const gauss = () => Math.sqrt(-2 * Math.log(1 - R() * 0.999999)) * Math.cos(6.283185307 * R());
    for (let t = 0; t < o.count * 40 && out.length < o.count; t++) {
      let x, z; if (spots.length && R() < 0.6) { const q = spots[Math.floor(R() * spots.length)]; x = q[0] + gauss() * q[2]; z = q[1] + gauss() * q[2]; } else { x = (R() - 0.5) * W; z = (R() - 0.5) * D; }
      if (Math.abs(x) > W / 2 || Math.abs(z) > D / 2 || !free(x, z)) continue; const s = o.siteAt(x, z); if (!s) continue;
      const h = siteHabitats(s); let total = 0; for (let i = 0; i < S.length; i++) { const w = suitability(S[i], h, s.wet); total += wts[i] = w > 0.12 ? w * w * ab[i] : 0; }
      if (total <= 0) continue; let r = R() * total, pick = 0; for (let i = 0; i < S.length; i++) { r -= wts[i]; if (r <= 0) { pick = i; break; } }
      const k = key(x, z); (taken.get(k) || taken.set(k, []).get(k)).push([x, z]);
      out.push({ id: out.length, sp: pick, x, z, habitat: leadHabitat(h), concern: concern(S[pick]) });
    }
    return out;
  }
  /** How many observations a square is given: about one for every 0.8 ha, between 60 and 260. */
  function countFor(width, depth) { return clamp(Math.round(width * depth / 8000), 60, 260); }

  /* ---- points */
  const TIER_POINTS = [0, 60, 45, 30, 20, 10], CONCERN_POINTS = [0, 200, 120, 60], STREAK_S = 25;
  function newGame(mode, seconds) { return { mode: mode || 'blitz', limit: mode === 'survey' ? 0 : seconds || 600, score: 0, finds: [], species: new Map(), families: new Set(), habitats: new Set(), streak: 0, lastAt: -1e9, bestStreak: 0 }; }
  /**
   * Record a find. g: the game · sp: the species · habitat: the place's leading habitat · t: seconds since the start. Returns
   * { points, parts: [[label, points]], multiplier, repeat } and adds to the game.
   */
  function collect(g, sp, habitat, t) {
    const parts = [], repeat = g.species.has(sp.i);
    g.streak = t - g.lastAt <= STREAK_S ? g.streak + 1 : 0; g.lastAt = t; g.bestStreak = Math.max(g.bestStreak, g.streak);
    const multiplier = 1 + Math.min(g.streak, 5) * 0.1; let pts = 0;
    if (repeat) { parts.push(['Another record', 5]); pts = 5; }
    else {
      const intro = sp.origin === 'introduced', base = Math.round(TIER_POINTS[sp.tier] * (intro ? 0.5 : 1)); parts.push([intro ? 'Introduced plant' : ['', 'Seldom photographed', 'Uncommonly photographed', 'Fairly common', 'Common', 'Very common'][sp.tier], base]); pts = base;
      const c = concern(sp); if (c) { parts.push(['Conservation concern (' + sp.srank + ')', CONCERN_POINTS[c]]); pts += CONCERN_POINTS[c]; }
      if (!g.families.has(sp.family)) { parts.push(['First of the ' + sp.family, 20]); pts += 20; g.families.add(sp.family); }
      if (!g.habitats.has(habitat)) { parts.push(['First from ' + (HABITAT_LABEL[habitat] || habitat).toLowerCase(), 30]); pts += 30; g.habitats.add(habitat); }
    }
    const points = Math.round(pts * multiplier); if (multiplier > 1) parts.push(['Streak ×' + multiplier.toFixed(1), points - pts]);
    const e = g.species.get(sp.i); if (e) { e.n++; e.points += points; } else g.species.set(sp.i, { sp: sp.i, n: 1, points, habitat, at: t });
    g.score += points; g.finds.push({ sp: sp.i, t, points }); return { points, parts, multiplier, repeat };
  }
  /** The most points a list of observations could give with no streak (each species once at full value, repeats at 5): for the end card's share. */
  function possible(obs, species) {
    const g = newGame('survey'); let t = 0; for (const o of obs) collect(g, species[o.sp], o.habitat, (t += 1000)); return g.score;
  }
  function summary(g, species, obs) {
    const list = [...g.species.values()], rare = list.map((e) => species[e.sp]).filter((s) => concern(s)).sort((a, b) => rankNum(a.srank) - rankNum(b.srank));
    const best = list.slice().sort((a, b) => b.points - a.points)[0], distinct = obs ? new Set(obs.map((o) => o.sp)).size : 0, share = obs ? g.score / Math.max(1, possible(obs, species)) : 0;
    const title = share >= 0.85 ? 'Provincial botanist' : share >= 0.6 ? 'Field botanist' : share >= 0.35 ? 'Keen naturalist' : share >= 0.15 ? 'Budding botanist' : 'Out for a walk';
    return { score: g.score, species: list.length, of: distinct, records: g.finds.length, families: g.families.size, habitats: g.habitats.size, native: list.filter((e) => species[e.sp].origin === 'native').length, introduced: list.filter((e) => species[e.sp].origin === 'introduced').length,
      concern: rare, best: best ? species[best.sp] : null, bestStreak: g.bestStreak, share, title };
  }

  /**
   * The heat map: for each of n × n cells over the square, how many DIFFERENT species among the observations still standing
   * (not in `gone`, a Set of ids) and not yet on the list (`have`, a Set of species indices; optional) lie within `reach`
   * metres. Returns { n, values: Float32Array, max }.
   */
  function heat(obs, width, depth, n, reach, gone, have) {
    const v = new Float32Array(n * n), cw = width / n, cd = depth / n, sets = new Map(), r2 = reach * reach;
    for (const o of obs) {
      if ((gone && gone.has(o.id)) || (have && have.has(o.sp))) continue;
      const i0 = Math.max(0, Math.floor((o.x - reach + width / 2) / cw)), i1 = Math.min(n - 1, Math.floor((o.x + reach + width / 2) / cw)), j0 = Math.max(0, Math.floor((o.z - reach + depth / 2) / cd)), j1 = Math.min(n - 1, Math.floor((o.z + reach + depth / 2) / cd));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + 0.5) * cw - width / 2, z = (j + 0.5) * cd - depth / 2; if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) > r2) continue; const k = j * n + i; let s = sets.get(k); if (!s) sets.set(k, s = new Set()); s.add(o.sp); }
    }
    let max = 0; for (const [k, s] of sets) { v[k] = s.size; if (s.size > max) max = s.size; }
    return { n, values: v, max };
  }
  /** How close you must come to collect, by how you are moving (m). */
  function reachFor(mode) { return mode === 'drive' ? 7 : mode === 'fly' || mode === 'orbit' ? 9 : 4; }
  return { HABITATS, HABITAT_LABEL, GROUP_LABEL, GROUP_COLOR, TIER_POINTS, CONCERN_POINTS, STREAK_S, decode, rankNum, concern, siteHabitats, leadHabitat, suitability, abundance, place, countFor, newGame, collect, possible, summary, heat, reachFor, mulberry };
});

/* ---------------------------------------------------------------------------------------------------- the game, in the explorer */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.BotanyBlast && typeof S !== 'undefined' && typeof gl !== 'undefined') (function () {
  'use strict';
  const B = window.BotanyBlast, $b = (id) => document.getElementById(id), cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const G = { on: false, over: false, species: null, loading: null, obs: [], gone: new Set(), game: null, t0: 0, tEnd: 0, mode: 'blitz', seed: 1, heat: false, heatRev: -1, list: false, pinned: false, cardT: 0, hudT: 0, trees: null, best: {} };
  try { G.best = JSON.parse(localStorage.getItem('ozone.botany.best') || '{}'); } catch (e) { /* first game */ }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GROUPS = Object.keys(B.GROUP_LABEL);

  /* ---- the plants */
  function loadSpecies() { return G.loading || (G.loading = fetch('games/botanyblast/species.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => { G.data = d; G.species = B.decode(d); return G.species; }).catch((e) => { G.loading = null; throw e; })); }

  /* ---- the ground: what kind of place each spot is, from the scene */
  const TG = 56;
  function treeGrid() { // tree cover and the conifers' share of it, over a coarse grid, from the trees that stand in the scene
    const n = new Float32Array(TG * TG), c = new Float32Array(TG * TG); if (typeof forestGroups === 'undefined') return { n, c };
    for (const g of forestGroups) { if (!g.tree || !g.veg || !g.n) continue; const P = window.VegTrees && VegTrees.TREE_PRESETS[g.veg.species], con = P && P.type === 'conifer' ? 1 : 0, d = g.data;
      for (let o = 0; o < g.n * 8; o += 8) { if (d[o + 3] < 3.5) continue; const i = Math.floor((d[o] / S.width + 0.5) * TG), j = Math.floor((d[o + 2] / S.depth + 0.5) * TG); if (i < 0 || j < 0 || i >= TG || j >= TG) continue; n[j * TG + i]++; c[j * TG + i] += con; } }
    return { n, c, full: Math.max(1.5, (S.width / TG) * (S.depth / TG) / 60) }; // about a tree to 60 m² is full cover
  }
  function coverAt(x, z) {
    const T = G.trees, fx = cl((x / S.width + 0.5) * TG - 0.5, 0, TG - 1.001), fz = cl((z / S.depth + 0.5) * TG - 0.5, 0, TG - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * TG + i;
    const mix = (a) => (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + TG] * (1 - u) + a[k + TG + 1] * u) * v, n = mix(T.n); return { forest: cl(n / T.full, 0, 1), conifer: n > 0.05 ? cl(mix(T.c) / n, 0, 1) : 0.5 };
  }
  const still = (x, z) => (typeof waterDepthAt === 'function' && typeof WATER !== 'undefined' && WATER.level ? waterDepthAt(x, z) : -1);
  function waterAt(x, z) { // depth of water of any kind here (m; ≤ 0 none): still water, the hydrology's water, a channel's
    const d = still(x, z); if (d > 0.03) return d; const H = S.hydro, k = typeof gridIndex === 'function' ? gridIndex(x, z) : 0;
    if (H && H.water && H.water[k]) return 0.6; if (typeof CHAN !== 'undefined' && CHAN.field && CHAN.field.zone[k] === 1) return 0.2;
    if (S.source === 'demo' && typeof riverZ === 'function' && Math.abs(z - riverZ(x)) < 3) return 0.3; return -1;
  }
  function siteAt(x, z) {
    if (Math.abs(x) > S.width * 0.485 || Math.abs(z) > S.depth * 0.485) return null; const depth = waterAt(x, z); if (depth > 1.4) return null;
    const L = typeof landAt === 'function' ? landAt(x, z) : null, st = L && L.stand; if (L && (L.built > 0.5)) return null;
    let shore = null; if (depth <= 0.03) for (const r of [3, 7]) { for (let a = 0; a < 6 && shore == null; a++) if (waterAt(x + Math.cos(a * 1.047 + r) * r, z + Math.sin(a * 1.047 + r) * r) > 0.03) shore = r; if (shore != null) break; }
    const H = S.hydro, k = typeof gridIndex === 'function' ? gridIndex(x, z) : 0, cov = coverAt(x, z);
    let road = L ? Math.max(L.road, L.hard) : 0; if (L && road < 0.3) for (let a = 0; a < 4; a++) { const q = landAt(x + Math.cos(a * 1.571) * 5, z + Math.sin(a * 1.571) * 5); if (q) road = Math.max(road, 0.7 * Math.max(q.road, q.hard, q.built)); }
    const wet = Math.max(H && H.wet ? H.wet[k] : 0, L ? (st && st.wet ? (st.wetness == null ? 0.75 : st.wetness) : L.wet > 0.5 ? 0.75 : 0) : 0, depth > 0.03 ? 1 : 0);
    return { depth, shore, chan: H && H.chanDist ? H.chanDist[k] : (S.source === 'demo' && typeof riverZ === 'function' ? Math.abs(z - riverZ(x)) : null), wet, forest: st && st.cls && st.cls !== 'forest' && cov.forest < 0.15 ? 0 : cov.forest, conifer: cov.conifer, road, biome: st && st.biome, cls: st && st.cls, salt: !!(st && st.biome === 'saltmarsh') };
  }

  /* ---- drawing: badges on beams, and the heat map on the ground */
  let prog = null, heatProg = null, vao = null, heatVao = null, inst = null, heatInst = null, atlas = null, heatN = 0;
  const V = `#version 300 es
  precision highp float;layout(location=0) in vec2 aCorner;layout(location=1) in vec4 iPos;layout(location=2) in vec4 iInfo;
  uniform mat4 uVP;uniform vec3 uRight;uniform vec3 uUp;uniform vec3 uCam;uniform float uTime;uniform float uBeam;
  out vec2 vUV;out vec4 vInfo;out float vFade;
  void main(){float dist=length(iPos.xyz-uCam),k=max(1.,dist/24.),rare=step(.5,iInfo.y);vec3 p=iPos.xyz;p.y+=.25*sin(uTime*1.7+iPos.w)+ (k-1.)*.9;
   vFade=iInfo.z*(1.-smoothstep(320.,420.,dist));vInfo=iInfo;vUV=aCorner;
   if(uBeam>.5){vec3 side=normalize(vec3(uRight.x,0.,uRight.z));float h=(rare>.5?26.:15.)*min(k,2.5);vec3 q=vec3(iPos.x,iPos.y-1.5,iPos.z)+side*aCorner.x*.16*k+vec3(0.,(aCorner.y*.5+.5)*h,0.);gl_Position=uVP*vec4(q,1.);}
   else{float s=(.62+.12*rare)*k*(1.+.06*sin(uTime*3.+iPos.w));gl_Position=uVP*vec4(p+uRight*aCorner.x*s+uUp*aCorner.y*s,1.);}
   if(iInfo.z<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
  const F = `#version 300 es
  precision highp float;in vec2 vUV;in vec4 vInfo;in float vFade;uniform sampler2D uAtlas;uniform float uBeam;uniform float uTime;uniform vec3 uCol[10];out vec4 frag;
  void main(){int g=int(vInfo.x+.5);vec3 col=uCol[g];float rare=step(.5,vInfo.y);vec3 gold=vec3(1.,.82,.25);
   if(uBeam>.5){float a=(1.-abs(vUV.x))*pow(1.-(vUV.y*.5+.5),1.6)*.4;frag=vec4(mix(col,gold,rare),a*vFade);return;}
   float r=length(vUV);if(r>1.)discard;float ring=smoothstep(.80,.84,r),edge=1.-smoothstep(.96,1.,r);
   vec2 uv=vUV*.62*.5+.5;float gl=texture(uAtlas,vec2((float(g)+uv.x)/10.,1.-uv.y)).a;
   vec3 c=mix(col*.82,col,1.-r);c=mix(c,vec3(1.),gl);c=mix(c,mix(vec3(1.),gold,rare),ring);
   if(rare>.5){float sp=pow(max(0.,sin(atan(vUV.y,vUV.x)*6.+uTime*2.5)),8.)*ring;c+=sp*.5;}
   frag=vec4(c*.82,edge*vFade);}`;
  const HV = `#version 300 es
  precision highp float;layout(location=0) in vec2 aCorner;layout(location=1) in vec4 iPos;layout(location=2) in vec4 iNrm;uniform mat4 uVP;out vec2 vUV;out float vV;
  void main(){vec3 n=normalize(iNrm.xyz),t=normalize(cross(n,vec3(0.,0.,1.))),b=cross(n,t);vUV=aCorner;vV=iNrm.w;gl_Position=uVP*vec4(iPos.xyz+n*.35+(t*aCorner.x+b*aCorner.y)*iPos.w,1.);}`;
  const HF = `#version 300 es
  precision highp float;in vec2 vUV;in float vV;out vec4 frag;
  vec3 ramp(float t){return t<.5?mix(vec3(.10,.30,.62),vec3(.20,.72,.55),t*2.):mix(vec3(.20,.72,.55),vec3(1.,.86,.25),(t-.5)*2.);}
  void main(){float r=length(vUV);if(r>1.)discard;frag=vec4(ramp(vV),(1.-smoothstep(.55,1.,r))*(.2+.42*vV));}`;
  function glyphAtlas() { // ten white glyphs, one for each kind of plant, drawn once
    const c = document.createElement('canvas'); c.width = 640; c.height = 64; const x = c.getContext('2d'); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 5; x.lineCap = x.lineJoin = 'round';
    const at = (i, f) => { x.save(); x.translate(i * 64 + 32, 32); f(); x.restore(); }, line = (...p) => { x.beginPath(); x.moveTo(p[0], p[1]); for (let k = 2; k < p.length; k += 2) x.lineTo(p[k], p[k + 1]); x.stroke(); }, dot = (px, py, r) => { x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); };
    const tri = (y0, y1, w) => { x.beginPath(); x.moveTo(0, y0); x.lineTo(w, y1); x.lineTo(-w, y1); x.closePath(); x.fill(); };
    at(0, () => { tri(-26, -6, 12); tri(-16, 8, 17); line(0, 8, 0, 24); });                                                    // tree
    at(1, () => { dot(-10, -2, 11); dot(10, -2, 11); dot(0, -13, 11); line(0, 6, 0, 24); line(0, 16, -8, 8); });                // shrub
    at(2, () => { x.beginPath(); for (let t = 0; t < 40; t++) { const a = t * 0.42, r = 3 + t * 0.55; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.stroke(); dot(20, 12, 5); }); // vine
    at(3, () => { line(0, 24, 0, -24); for (let k = 0; k < 6; k++) { const y = 16 - k * 7, w = 17 - k * 2.5; line(0, y, -w, y - 6); line(0, y, w, y - 6); } });                 // fern
    at(4, () => { x.beginPath(); x.moveTo(0, 24); x.quadraticCurveTo(-4, 0, -18, -20); x.moveTo(0, 24); x.quadraticCurveTo(0, -4, 2, -26); x.moveTo(0, 24); x.quadraticCurveTo(6, 2, 20, -16); x.stroke(); }); // grass
    at(5, () => { for (let k = 0; k < 3; k++) { x.save(); x.rotate(k * 2.094); x.beginPath(); x.ellipse(0, -13, 8, 14, 0, 0, 7); x.fill(); x.restore(); } });                 // forest herb (three petals)
    at(6, () => { line(0, 26, 0, -8); x.beginPath(); x.ellipse(0, -14, 6, 13, 0, 0, 7); x.fill(); line(0, 26, -14, 2); line(0, 26, 13, 6); });                               // wetland herb (cattail)
    at(7, () => { x.beginPath(); x.moveTo(0, 0); x.arc(0, 2, 22, -1.2, 4.6); x.closePath(); x.fill(); });                                                                     // aquatic (lily pad)
    at(8, () => { for (let k = 0; k < 8; k++) { x.save(); x.rotate(k * 0.785); x.beginPath(); x.ellipse(0, -15, 4.5, 10, 0, 0, 7); x.fill(); x.restore(); } x.globalCompositeOperation = 'destination-out'; dot(0, 0, 6); x.globalCompositeOperation = 'source-over'; dot(0, 0, 3.5); }); // herb (daisy)
    at(9, () => { x.beginPath(); x.moveTo(-16, 18); x.quadraticCurveTo(-18, -18, 18, -20); x.quadraticCurveTo(18, 14, -16, 18); x.fill(); });                                   // plant (leaf)
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE22); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); return t;
  }
  function quadVao(buf) {
    const v = gl.createVertexArray(); gl.bindVertexArray(v); const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [loc, off] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1); } gl.bindVertexArray(null); return v;
  }
  function initGL() { if (prog) return; prog = makeProgram(V, F); heatProg = makeProgram(HV, HF); inst = gl.createBuffer(); heatInst = gl.createBuffer(); vao = quadVao(inst); heatVao = quadVao(heatInst); atlas = glyphAtlas(); }
  function uploadMarkers() {
    const a = new Float32Array(G.obs.length * 8); G.obs.forEach((o, i) => { const sp = G.species[o.sp]; a.set([o.x, o.y, o.z, (o.id * 2.399) % 6.283, GROUPS.indexOf(sp.group), o.concern ? 1 : 0, G.gone.has(o.id) ? 0 : 1, 0], i * 8); });
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
  }
  function uploadHeat() {
    const n = 64, H = B.heat(G.obs, S.width, S.depth, n, Math.max(28, S.width / 26), G.gone, new Set(G.game.species.keys())), a = []; G.heatRev = G.gone.size;
    if (H.max > 0) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = H.values[j * n + i]; if (!v) continue; const x = ((i + 0.5) / n - 0.5) * S.width, z = ((j + 0.5) / n - 0.5) * S.depth, nr = typeof normalAt === 'function' ? normalAt(x, z) : [0, 1, 0];
      a.push(x, Math.max(heightAt(x, z), waterAt(x, z) > 0 ? heightAt(x, z) + waterAt(x, z) : -1e9), z, S.width / n * 0.78, nr[0], nr[1], nr[2], Math.sqrt(v / H.max)); }
    heatN = a.length / 8; gl.bindBuffer(gl.ARRAY_BUFFER, heatInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW);
  }
  function drawScene(proj, view, time) {
    const vp = mul4(proj, view), U = (p, n) => gl.getUniformLocation(p, n), blend = gl.isEnabled(gl.BLEND), cull = gl.isEnabled(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    if (G.heat) { if (G.heatRev !== G.gone.size) uploadHeat(); if (heatN) { gl.useProgram(heatProg); gl.uniformMatrix4fv(U(heatProg, 'uVP'), false, vp); gl.bindVertexArray(heatVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, heatN); } }
    gl.useProgram(prog); gl.uniformMatrix4fv(U(prog, 'uVP'), false, vp); gl.uniform3f(U(prog, 'uRight'), view[0], view[4], view[8]); gl.uniform3f(U(prog, 'uUp'), view[1], view[5], view[9]);
    const c = S.camera; gl.uniform3f(U(prog, 'uCam'), c.x, c.y, c.z); gl.uniform1f(U(prog, 'uTime'), time); gl.uniform3fv(U(prog, 'uCol[0]'), new Float32Array(GROUPS.flatMap((g) => B.GROUP_COLOR[g])));
    gl.activeTexture(gl.TEXTURE22); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(U(prog, 'uAtlas'), 22); gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(vao);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.uniform1f(U(prog, 'uBeam'), 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, G.obs.length);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(U(prog, 'uBeam'), 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, G.obs.length);
    gl.bindVertexArray(null); gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); if (!blend) gl.disable(gl.BLEND); if (cull) gl.enable(gl.CULL_FACE);
  }

  /* ---- the game */
  const player = () => (S.mode === 'drive' && typeof DRIVE !== 'undefined' && DRIVE.spawned ? [DRIVE.x, DRIVE.y + 1, DRIVE.z] : [S.camera.x, S.camera.y, S.camera.z]);
  const terrainKey = () => (S.source || '') + ':' + Math.round(S.width) + ':' + (S.origin ? S.origin.map((v) => v.toFixed(3)).join(',') : '');
  const now = () => performance.now() / 1000, clock = () => (G.over ? G.tEnd : (G.paused ? G.pauseAt : now()) - G.t0);
  function start(mode) {
    return loadSpecies().then(() => {
      // a level (games/levelkit.js) may set the clock, how many plants, and whether they stand in the same places every game
      const LS = G.level && G.level.settings, minutes = LS ? LS.minutes : 10;
      initGL(); G.mode = mode === 'survey' ? 'survey' : 'blitz'; G.seed = LS && LS.seed != null ? LS.seed : (Math.random() * 1e9) >>> 0; G.trees = treeGrid();
      G.obs = B.place({ species: G.species, width: S.width, depth: S.depth, count: (LS && LS.count) || B.countFor(S.width, S.depth), seed: G.seed, siteAt });
      if (G.obs.length < 8) { showToast('Botany Blast found too little ground to plant here'); return false; }
      for (const o of G.obs) { const d = waterAt(o.x, o.z); o.y = heightAt(o.x, o.z) + Math.max(0, d) + 1.9; }
      G.gone = new Set(); G.game = B.newGame(G.mode, minutes * 60); G.t0 = now(); G.over = false; G.on = true; G.heatRev = -1; G.pinned = false; G.paused = false; uploadMarkers(); buildUI(); if (window.OzoneStick) OzoneStick.show(true);
      if (window.OzonePause) OzonePause.attach({ pause: () => { G.paused = true; G.pauseAt = now(); }, resume: (d) => { G.paused = false; G.t0 += d; if (G.cardT) G.cardT += d * 1000; }, restart: () => again() }); hideCard(); if ($b('bbStart')) $b('bbStart').hidden = true; $b('bbEnd').hidden = true; $b('bbHud').hidden = false; syncHud(true);
      showToast('Botany Blast · ' + G.obs.length + ' plants to find' + (G.mode === 'blitz' ? ' · ' + minutes + ' minutes' : '')); return true;
    }, (e) => { showToast('Botany Blast could not load its plants (' + e.message + ')'); return false; });
  }
  function finish() {
    if (!G.on || G.over) return; if (window.OzonePause) OzonePause.detach(); G.over = true; G.tEnd = now() - G.t0; const s = B.summary(G.game, G.species, G.obs), k = terrainKey() + ':' + G.mode, best = G.best[k] || 0, record = s.score > best;
    if (record) { G.best[k] = s.score; try { localStorage.setItem('ozone.botany.best', JSON.stringify(G.best)); } catch (e) { /* not kept */ } }
    const rare = s.concern.slice(0, 3).map((p) => `<i>${esc(p.scientific)}</i> (${esc(p.srank)})`).join(', ');
    $b('bbEndBody').innerHTML = `<div class="bb-title">${esc(s.title)}</div><div class="bb-big">${s.score.toLocaleString()}<small> points${record ? ' · your best here' : best ? ' · best ' + best.toLocaleString() : ''}</small></div>` +
      `<div class="bb-stats"><div><b>${s.species}</b><small>of ${s.of} species</small></div><div><b>${s.families}</b><small>families</small></div><div><b>${s.habitats}</b><small>habitats</small></div><div><b>${s.bestStreak + 1}</b><small>best streak</small></div></div>` +
      `<p>${s.native} native and ${s.introduced} introduced${s.best ? ` · best find <i>${esc(s.best.scientific)}</i>` : ''}${rare ? `<br>Of conservation concern: ${rare}` : ''}</p><p class="bb-note">These placements were generated from the scene for the game. They are not records of where any plant grows.</p>`;
    $b('bbEnd').hidden = false; syncHud(true); if (window.OzoneAudio && OzoneAudio.chime) OzoneAudio.chime(2);
  }
  function quit() { if (G.on && window.OzonePause) OzonePause.detach(); if (G.on && window.OzoneStick) OzoneStick.show(false); G.on = false; G.over = false; for (const id of ['bbHud', 'bbCard', 'bbList', 'bbEnd', 'bbStart']) if ($b(id)) $b(id).hidden = true; lift(null); }
  function take(o) {
    const sp = G.species[o.sp], r = B.collect(G.game, sp, o.habitat, now() - G.t0); G.gone.add(o.id);
    const i = G.obs.indexOf(o), a = new Float32Array([0]); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferSubData(gl.ARRAY_BUFFER, i * 32 + 24, a);
    showCard(sp, o, r); syncHud(true); if (G.list) renderList(); if (window.OzoneAudio && OzoneAudio.chime) OzoneAudio.chime(r.repeat ? 0 : o.concern ? 2 : 1);
    if (G.gone.size === G.obs.length) finish();
  }
  window.drawBotany = function (proj, view, time) {
    if (!G.on || !prog) return;
    if (!G.over && !G.paused) {
      const [px, py, pz] = player(), reach = B.reachFor(S.mode), low = S.mode === 'fly' || S.mode === 'orbit' ? 14 : 1e9;
      for (const o of G.obs) { if (G.gone.has(o.id)) continue; const dx = o.x - px, dz = o.z - pz; if (dx * dx + dz * dz < reach * reach && Math.abs(py - o.y) < low) { take(o); break; } }
      if (G.game.limit && now() - G.t0 >= G.game.limit) finish();
    }
    if (typeof SHADOW === 'undefined' || !SHADOW.pass) drawScene(proj, view, time);
    const t = performance.now(); if (t - G.hudT > 200) { G.hudT = t; syncHud(false); } if (!G.pinned && G.cardT && t > G.cardT) hideCard();
  };

  /* ---- the read-out, the card, the list */
  const fmtT = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const rankChip = (sp) => { const c = B.concern(sp), n = B.rankNum(sp.srank); return `<span class="bb-chip ${c ? 'bb-c' + c : ''}" title="Atlantic Canada Conservation Data Centre subnational rank: ${esc(sp.srank)}${n ? ' (' + ['', 'critically imperilled', 'imperilled', 'vulnerable', 'apparently secure', 'secure'][n] + ')' : ''}">${esc(sp.srank)}</span>`; };
  function buildUI() {
    if ($b('bbHud')) return; const host = ($b('driveHud') && $b('driveHud').parentElement) || $b('app'), mk = (id, cls, html) => { const d = document.createElement('div'); d.id = id; d.className = cls + ' panel'; d.hidden = true; d.innerHTML = html; host.append(d); return d; };
    mk('bbHud', 'bb-hud', '<div class="bb-bar" id="bbBar"><span class="bb-ic"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V9"/><path d="M12 13c-3.5 0-6-2.2-6-6 3.5 0 6 2.2 6 6z"/><path d="M12 11c3.2 0 5.5-2 5.5-5.5C14.3 5.5 12 7.5 12 11z"/><path d="M12 17c-2.6 0-4.6-1.6-4.6-4.4 2.6 0 4.6 1.6 4.6 4.4zM12 16c2.4 0 4.2-1.5 4.2-4-2.4 0-4.2 1.5-4.2 4z"/></svg></span><div class="bb-sc"><span class="bb-name">BOTANY BLAST <span id="bbTime" class="bb-time"></span></span><span class="bb-scrow"><b id="bbScore">0</b><span id="bbStreak" class="bb-streak" hidden></span></span></div><span class="bb-div"></span>' +
      '<div class="bb-mid"><div class="bb-find" id="bbFind"><span id="bbArrow" class="bb-arrow">▲</span><span id="bbNear"></span></div><div id="bbCount" class="bb-sub"></div></div><button type="button" class="bb-more" id="bbMore" aria-expanded="false" aria-controls="bbXp" title="More: how you move, the list, the heat map, play again, finish"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button></div>' +
      '<div class="bb-xp" id="bbXp" hidden><div class="bb-move" id="bbMove" role="group" aria-label="How you move"><button type="button" data-bbmode="walk" title="On foot: collect within 4 m (1)">Walk</button><button type="button" data-bbmode="drive" title="A vehicle: collect within 7 m (4)">Drive</button><button type="button" data-bbmode="fly" title="Fly: collect within 9 m, low over the badge (2)">Fly</button></div>' +
      '<div class="bb-btns"><button type="button" id="bbListBtn" title="Your list (L)">List</button><button type="button" id="bbHeatBtn" title="Heat map of plants still to find (H)">Heat map</button><button type="button" id="bbAgainBtn" title="Start again on this map: new placements, score back to 0">Play again</button><button type="button" id="bbEndBtn" title="Finish and see the score">Finish</button></div></div>');
    mk('bbCard', 'bb-card', '<button type="button" class="bb-x" id="bbCardX" aria-label="Close">×</button><div id="bbCardBody"></div>');
    mk('bbList', 'bb-list', '<div class="bb-list-head"><b>Your list</b><span id="bbListStats"></span><button type="button" class="bb-x" id="bbListX" aria-label="Close">×</button></div><div id="bbListBody" class="bb-list-body"></div><div class="bb-note">Generated placements for a game — not records of where any plant grows. Plant data: NS Flora Explorer (see games/botanyblast/SOURCES.md).</div>');
    mk('bbEnd', 'bb-end', '<div id="bbEndBody"></div><div class="bb-btns"><button type="button" id="bbAgain" title="The same map, new placements">Play again here</button><button type="button" id="bbEndList">See the list</button><button type="button" id="bbKeep">Keep exploring</button><button type="button" id="bbNew" class="bb-play-only">Another level</button><button type="button" id="bbQuit">Close the game</button></div>');
    $b('bbListBtn').addEventListener('click', () => toggleList()); $b('bbHeatBtn').addEventListener('click', () => toggleHeat()); const twice = (b, label, ask, act) => { if (!b.classList.contains('ask')) { b.classList.add('ask'); b.textContent = ask; clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove('ask'); b.textContent = label; }, 3000); return; } clearTimeout(b._t); b.classList.remove('ask'); b.textContent = label; act(); };
    $b('bbEndBtn').addEventListener('click', () => { if (G.over) { $b('bbEnd').hidden = false; return; } twice($b('bbEndBtn'), 'Finish', 'Finish?', finish); });
    $b('bbAgainBtn').addEventListener('click', () => (G.over || !G.gone.size ? again() : twice($b('bbAgainBtn'), 'Play again', 'Start over?', again)));
    $b('bbMore').addEventListener('click', () => setXp(!G.xp));
    $b('bbMove').addEventListener('click', (e) => { const b = e.target.closest('[data-bbmode]'); if (b && typeof setMode === 'function') { setMode(b.dataset.bbmode); syncHud(true); } });
    $b('bbCardX').addEventListener('click', hideCard); $b('bbCard').addEventListener('click', (e) => { if (e.target.id !== 'bbCardX') { G.pinned = true; $b('bbCard').classList.add('pinned'); } });
    $b('bbListX').addEventListener('click', () => toggleList(false)); $b('bbAgain').addEventListener('click', again); $b('bbEndList').addEventListener('click', () => { $b('bbEnd').hidden = true; toggleList(true); });
    $b('bbKeep').addEventListener('click', () => { $b('bbEnd').hidden = true; }); $b('bbQuit').addEventListener('click', () => (playing() && window.OzoneLaunchUI ? OzoneLaunchUI.leave() : quit())); $b('bbNew').addEventListener('click', () => { quit(); if (window.OzoneLaunchUI) { OzoneLaunchUI.open(); OzoneLaunchUI.levels('botanyblast'); } });
    $b('bbListBody').addEventListener('click', (e) => { const row = e.target.closest('[data-sp]'); if (!row) return; const sp = G.species[+row.dataset.sp], en = G.game.species.get(sp.i); showCard(sp, { habitat: en.habitat, concern: B.concern(sp) }, null, true); });
  }
  const playing = () => !!document.body.dataset.play;
  /* Where the read-out, the card and the list sit. On a touch layout the move pad holds the bottom of the view, so the read-out
   * goes to the top (below whatever the vehicle shows there) and the list stops above the pad. Measured, not guessed, so it
   * holds in either orientation and with or without a vehicle. */
  /* Where the bar, the card and the list sit. The bar is at the foot of the view, narrow at a desk and full width on a phone;
   * the move pad and the torch and mute buttons are lifted to sit above it, so nothing covers a control. The card goes under
   * whatever holds the top of the view (instruments, the vehicle's chooser and dial); the list stops above the pad. Measured,
   * not guessed, so it holds in either orientation and with or without a vehicle. */
  function setXp(on) { G.xp = !!on; const x = $b('bbXp'), m = $b('bbMore'); if (!x) return; x.hidden = !G.xp; m.setAttribute('aria-expanded', G.xp ? 'true' : 'false'); m.classList.toggle('open', G.xp); placeUI(); }
  function again() { if (G.list) toggleList(false); hideCard(); start(G.mode); }
  function lift(px) { const pad = $b('mobilePad'), vq = $b('viewQuick'); document.body.style.setProperty('--stick-lift', px == null ? '0px' : Math.max(0, px - 8) + 'px'); if (pad) pad.style.bottom = px == null ? '' : px + 'px'; if (vq) { vq.style.bottom = px == null ? '' : px + 'px'; vq.style.top = px == null ? '' : 'auto'; } }
  function placeUI() {
    const hud = $b('bbHud'); if (!hud) return; const host = hud.parentElement, H = host.getBoundingClientRect(), shown = (e) => e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== 'none';
    if (!G.on || hud.hidden) { lift(null); return; }
    const pad = $b('mobilePad'), padOn = shown(pad), small = padOn || H.width < 700;
    hud.classList.toggle('compact', small);
    const hh = hud.offsetHeight, hudTop = H.height - (small ? 8 : 12) - hh;
    // the pad and the view's own buttons go above the bar on a phone layout (at a desk the bar keeps to the left, clear of them)
    if (padOn || small) lift(H.height - hudTop + 8); else lift(null);
    let top = 8; for (const id of ['driveBar', 'driveHud', 'telemetry']) { const e = $b(id); if (!shown(e)) continue; const r = e.getBoundingClientRect(); if (r.top - H.top < H.height * 0.45) top = Math.max(top, r.bottom - H.top + 6); }
    let low = hudTop; if (padOn) for (const b of pad.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.height) low = Math.min(low, r.top - H.top); }
    const card = $b('bbCard'), list = $b('bbList');
    if (card) { card.classList.toggle('compact', small); card.style.top = top + 'px'; card.style.maxHeight = Math.max(120, low - top - 8) + 'px'; }
    if (list) { list.classList.toggle('compact', small); list.style.top = top + 'px'; list.style.bottom = (H.height - low + 6) + 'px'; }
    for (const b of hud.querySelectorAll('[data-bbmode]')) b.classList.toggle('on', S.mode === b.dataset.bbmode || (b.dataset.bbmode === 'fly' && S.mode === 'orbit'));
  }
  function syncHud(force) {
    if (!G.on || !$b('bbHud')) return; placeUI(); const g = G.game, t = clock(), left = g.limit ? Math.max(0, g.limit - t) : t;
    $b('bbTime').textContent = G.over ? 'FINISHED' : (g.limit ? '' : '+') + fmtT(left); $b('bbTime').classList.toggle('low', !!g.limit && !G.over && left < 60);
    if (force) { $b('bbScore').textContent = g.score.toLocaleString(); $b('bbCount').textContent = `${G.gone.size} of ${G.obs.length} found · ${g.species.size} species · ${g.families.size} ${g.families.size === 1 ? 'family' : 'families'}`; $b('bbHeatBtn').classList.toggle('on', G.heat); $b('bbListBtn').classList.toggle('on', G.list); }
    const st = $b('bbStreak'), live = !G.over && g.streak > 0 && t - g.lastAt <= B.STREAK_S; st.hidden = !live; if (live) st.textContent = '×' + (1 + Math.min(g.streak, 5) * 0.1).toFixed(1) + ' · ' + Math.ceil(B.STREAK_S - (t - g.lastAt)) + ' s';
    // the nearest plant still standing: which way, how far
    const [px, , pz] = player(); let best = null, bd = 1e18; for (const o of G.obs) { if (G.gone.has(o.id)) continue; const d = (o.x - px) * (o.x - px) + (o.z - pz) * (o.z - pz); if (d < bd) { bd = d; best = o; } }
    if (best) { const bearing = Math.atan2(best.x - px, -(best.z - pz)), rel = bearing - S.camera.yaw; $b('bbArrow').style.transform = `rotate(${rel}rad)`; $b('bbNear').textContent = `${Math.round(Math.sqrt(bd))} m · ${B.GROUP_LABEL[G.species[best.sp].group].toLowerCase()}${best.concern ? ' · rare' : ''}`; $b('bbFind').hidden = false; } else $b('bbFind').hidden = true;
  }
  function showCard(sp, o, r, pin) {
    const parts = r ? r.parts.map(([l, p]) => `<div><span>${esc(l)}</span><b>+${p}</b></div>`).join('') : '';
    $b('bbCardBody').innerHTML = `<a class="bb-photo" href="${esc(sp.observation)}" target="_blank" rel="noopener" title="The observation on iNaturalist"><img src="${esc(sp.photo)}" alt="${esc(sp.common || sp.scientific)}" loading="eager" onerror="this.parentElement.classList.add('none')"></a>` +
      `<div class="bb-card-text"><div class="bb-common">${esc(sp.common || sp.scientific)}</div><div class="bb-sci"><i>${esc(sp.scientific)}</i> · ${esc(sp.family)}</div>` +
      `<div class="bb-chips"><span class="bb-chip bb-g" style="--g:rgb(${B.GROUP_COLOR[sp.group].map((v) => Math.round(v * 255)).join(',')})">${esc(B.GROUP_LABEL[sp.group])}</span>${rankChip(sp)}<span class="bb-chip ${sp.origin === 'introduced' ? 'bb-intro' : ''}">${esc(sp.origin === 'uncertain' ? 'origin uncertain' : sp.origin)}</span></div>` +
      `<div class="bb-where">Found in: ${esc((B.HABITAT_LABEL[o.habitat] || o.habitat).toLowerCase())}</div>${sp.habitat ? `<div class="bb-hab">${esc(sp.habitat)}</div>` : ''}` +
      (r ? `<div class="bb-points"><div class="bb-total">+${r.points}</div>${parts}</div>` : '') +
      `<div class="bb-credit">Photo © ${esc(sp.by)}, ${esc(sp.licence)}, via iNaturalist · <a href="${esc(sp.page)}" target="_blank" rel="noopener">NS Flora page</a></div></div>`;
    const c = $b('bbCard'); c.hidden = false; placeUI(); G.pinned = !!pin; c.classList.toggle('pinned', !!pin); c.classList.toggle('rare', !!o.concern); G.cardT = performance.now() + 9000;
  }
  function hideCard() { if ($b('bbCard')) $b('bbCard').hidden = true; G.cardT = 0; G.pinned = false; }
  function renderList() {
    const g = G.game, rows = [...g.species.values()].sort((a, b) => b.at - a.at), byGroup = {}; for (const e of rows) (byGroup[G.species[e.sp].group] = byGroup[G.species[e.sp].group] || []).push(e);
    $b('bbListStats').textContent = `${rows.length} species · ${g.families.size} families · ${g.score.toLocaleString()} points`;
    $b('bbListBody').innerHTML = rows.length ? GROUPS.filter((k) => byGroup[k]).map((k) => `<div class="bb-lg">${esc(B.GROUP_LABEL[k])} <small>${byGroup[k].length}</small></div>` + byGroup[k].map((e) => { const sp = G.species[e.sp]; return `<button type="button" class="bb-li" data-sp="${sp.i}"><img src="${esc(sp.photo)}" alt="" loading="lazy"><span><b>${esc(sp.common || sp.scientific)}</b><i>${esc(sp.scientific)}</i></span>${rankChip(sp)}<em>${e.n > 1 ? '×' + e.n + ' · ' : ''}${e.points}</em></button>`; }).join('')).join('') : '<div class="bb-empty">Nothing found yet. Walk to a badge to collect it.</div>';
  }
  function toggleList(on) { G.list = on == null ? !G.list : on; $b('bbList').hidden = !G.list; placeUI(); if (G.list) renderList(); syncHud(true); }
  function toggleHeat(on) { G.heat = on == null ? !G.heat : on; G.heatRev = -1; syncHud(true); if (G.heat) showToast('Heat map: how many different plants not yet on your list are near each place'); }
  document.addEventListener('keydown', (e) => { if (!G.on || e.ctrlKey || e.metaKey || e.altKey) return; const tag = (document.activeElement?.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return; const k = e.key.toLowerCase(); if (k === 'l') toggleList(); else if (k === 'h') toggleHeat(); });

  /* ---- the start card */
  /** The start card. A level (games/levelkit.js) gives its name and settings; with none the square is played as it is. */
  function open(level) {
    G.level = level && level.settings ? { name: level.name, settings: level.settings, about: level.about || '' } : null;
    buildUI(); let s = $b('bbStart'); if (!s) { const host = $b('bbHud').parentElement; s = document.createElement('div'); s.id = 'bbStart'; s.className = 'bb-end bb-start panel'; host.append(s);
      s.innerHTML = '<button type="button" class="bb-x" id="bbStartX" aria-label="Close">×</button><img class="bb-logo" src="games/botanyblast/logo.webp" alt=""><div class="bb-title">Botany Blast</div><p>Plants of Nova Scotia are hidden across this landscape, each on ground that suits it: bog plants on the bog, shore plants by the water, weeds along the road. Go to a floating badge to collect it. Each find shows a card and joins your list.</p>' +
        '<p><b>Points</b> · seldom-photographed plants score more (10 to 60) · conservation concern adds 60, 120 or 200 · the first of a family 20, the first from a habitat 30 · introduced plants half · finds within 25 s build a streak to ×1.5.</p><p><b>H</b> heat map of what is left · <b>L</b> your list.</p>' +
        '<div class="bb-btns"><button type="button" id="bbGoBlitz"><b>Blitz</b><small>10 minutes</small></button><button type="button" id="bbGoSurvey"><b>Survey</b><small>no clock, find them all</small></button></div><button type="button" class="quiet-button bb-play-only" id="bbStartLeave">Leave the game</button><p class="bb-note" id="bbStartNote">The placements are generated from this scene for the game. They are not records: no real locality of any plant is used. Plant names, ranks, habitats and photographs are from the NS Flora Explorer; photographs © their observers on iNaturalist.</p>';
      $b('bbStartX').addEventListener('click', () => { s.hidden = true; }); $b('bbStartLeave').addEventListener('click', () => { s.hidden = true; if (window.OzoneLaunchUI) OzoneLaunchUI.leave(); }); $b('bbGoBlitz').addEventListener('click', () => start('blitz')); $b('bbGoSurvey').addEventListener('click', () => start('survey')); }
    const LS = G.level && G.level.settings; s.querySelector('.bb-title').textContent = G.level ? 'Botany Blast · ' + G.level.name : 'Botany Blast'; $b('bbGoBlitz').querySelector('small').textContent = (LS ? LS.minutes : 10) + ' minutes';
    for (const [id, m] of [['bbGoBlitz', 'blitz'], ['bbGoSurvey', 'survey']]) $b(id).classList.toggle('on', !!LS && LS.mode === m);
    s.hidden = false; $b('bbEnd').hidden = true; loadSpecies().catch(() => { $b('bbStartNote').textContent = 'The plant list could not be loaded. Check the connection and try again.'; });
  }
  const bind = $b('botanyStart'); if (bind) bind.addEventListener('click', open);
  window.addEventListener('resize', () => { if (G.on) placeUI(); });
  window.ozoneWaterDepth = waterAt; // the depth of water of any kind at a place (m; ≤ 0 none), for the other games
  window.BotanyGame = { state: G, open, start, finish, quit, toggleHeat, toggleList, siteAt: (x, z) => { G.trees = G.trees || treeGrid(); return siteAt(x, z); } };
})();
