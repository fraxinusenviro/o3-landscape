/* OZONE — RURAL GENERATOR (4.14): the country series of procedural buildings, from rules, settings and a repeatable seed.
 *
 * buildgen.js makes what stands in a street. This is its counterpart for what stands in a field, a wood or on a shore: thatched
 * and timber-framed cottages, farmhouses, barns and longhouses of stone, crofts under roped thatch, log cabins, turf houses,
 * round houses, huts of sticks and poles, beach huts, palm shelters. A building type (TYPES) is only a starting set of the
 * settings in FIELDS; each can be changed by itself. encode() writes them as a short string (r1-…) and decode() reads it back,
 * which is how a building set down in Studio is kept and made again.
 *
 * generate() gives footprints, as buildgen.js does, each with `rural`: what ruralkit.js needs to build it. osm.js buildMesh
 * hands such a building to ruralkit.js; where that is not loaded, or only boxes are asked for, it is a box of its height.
 * Plans are in local metres, s along the front and t away from it (t = -depth/2 is the front wall).
 *
 *   OzoneRuralGen.FIELDS, FIELD, TYPES, LABELS, GROUPS, normalize, encode, decode, shuffle(seed, type), idle(key, settings)
 *   OzoneRuralGen.generate(settings) → { buildings, stats: { area, floorArea, height, floors, parts }, half: [x, z], site }
 *   OzoneRuralGen.place(buildings, x, z, yaw, tag)
 *   OzoneRuralGen.STYLES, STYLE_IDS, styleFor(want, site, r, had), house(style, role, seed, x, z, face, tag) → one building of a village
 *     or a farm, set down (4.15; island.js, city.js)
 * The same names as buildgen.js, so the Building Lab works either. UMD: window.OzoneRuralGen / require('./ruralgen.js'). No DOM. */
(function (root, factory) {
  const B = typeof module === 'object' && module.exports ? require('./buildgen.js') : root.OzoneBuildGen, m = factory(B);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneRuralGen = m;
})(typeof self !== 'undefined' ? self : this, function (B) {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  // A choice: { value: label }. The order is the order of the codes, so a new one goes at the end.
  const PLANS = { rect: 'One range', ell: 'With a cross wing', round: 'Round', row: 'A row of them' };
  const WALLS = { lime: 'Limewashed stone', cob: 'Cob (earth), rounded', frame: 'Timber frame and plaster', rubble: 'Fieldstone in mortar', coursed: 'Coursed stone', drystone: 'Dry stone', brick: 'Brick', logs: 'Logs, notched', boards: 'Upright boards', weather: 'Weatherboard', wattle: 'Woven wattle', sticks: 'Sticks and poles', bamboo: 'Bamboo', mat: 'Palm matting', turf: 'Turf', open: 'None: posts only' };
  const ROOFS = { gable: 'Gable', hip: 'Hipped', half: 'Half-hipped', pent: 'Lean-to (one slope)', cone: 'Cone (a round plan)', dome: 'Dome (a round plan)' };
  const COVERS = { straw: 'Straw thatch', palm: 'Palm thatch', brush: 'Brush and branches', turf: 'Turf', slate: 'Slate', clay: 'Clay tiles', slab: 'Stone slabs', shakes: 'Wooden shakes', tin: 'Corrugated iron', boards: 'Boards' };
  const WOODS = { dark: 'Dark oak', brown: 'Brown oak', silver: 'Silvered oak', tar: 'Tarred black', pine: 'Honey pine', drift: 'Driftwood', white: 'Painted white' };
  const STONES = { grey: 'Grey fieldstone', honey: 'Honey limestone', red: 'Red sandstone', dark: 'Dark basalt', pale: 'Pale granite' };
  const own = (o) => ({ same: 'As the ground floor', ...o });
  const CHOICES = {
    plan: PLANS, ridge: { along: 'Along the front', across: 'Gable to the front' }, leanto: { none: 'None', rear: 'Along the back' },
    walls: WALLS, upper: own(WALLS), frame: { square: 'Square panels', close: 'Close studding', braced: 'Curved braces', herring: 'Herringbone' }, wood: WOODS, stone: STONES,
    base: { ground: 'On the ground', plinth: 'A stone plinth', stilts: 'On stilts' }, roof: ROOFS, cover: COVERS,
    crest: { plain: 'Plain', cut: 'Scalloped block-cut ridge', points: 'Pointed block-cut ridge', roped: 'Roped down, with stones' },
    chimney: { none: 'None', end: 'At one gable', both: 'At both gables', ridge: 'Through the ridge' }, stack: { stone: 'Stone', brick: 'Brick', shafts: 'Brick, in tall shafts' },
    front: { none: 'Nothing', porch: 'A porch', veranda: 'A veranda', deck: 'An open deck' }, windows: { none: 'None', few: 'Few', some: 'Some', many: 'Many' },
    glazing: { lead: 'Leaded diamonds', panes: 'Small panes', plain: 'Plain', open: 'Unglazed' }, shutters: { none: 'None', board: 'Board shutters' },
    door: { plank: 'Plank door', stable: 'Stable door', cart: 'Cart doors', open: 'Open' }, stripes: { none: 'One colour', stripes: 'Striped with white' }, extras: { none: 'None', some: 'What stands about it' },
  };
  const L = (k, code, d) => [k, code, Object.keys(CHOICES[k]), d];
  /** [key, code, low, high, step, default] for a number, [key, code, list, default] for a choice: buildgen.js's own shape. */
  const FIELDS = [
    ['seed', 'sd', 1, 999999, 1, 1],
    L('plan', 'pn', 'rect'), ['width', 'wd', 2, 32, .5, 11], ['depth', 'dp', 2, 14, .5, 5.5], ['floors', 'fl', 1, 2, 1, 1], ['wallH', 'wh', 150, 400, 5, 230], ['wing', 'wg', 25, 60, 1, 40], ['reach', 'rc', 10, 50, 1, 24], ['units', 'un', 2, 10, 1, 5], ['gap', 'gp', 0, 40, 1, 8], L('leanto', 'lt', 'none'),
    L('walls', 'wl', 'lime'), L('upper', 'up', 'same'), ['jetty', 'jt', 0, 80, 5, 0], L('frame', 'fr', 'square'), L('wood', 'wo', 'dark'), L('stone', 'sn', 'grey'), L('base', 'bs', 'plinth'), ['raise', 'rs', 5, 300, 5, 30],
    ['hue', 'hu', 0, 359, 1, 42], ['tone', 'tn', 0, 100, 1, 24], ['light', 'li', 10, 96, 1, 90], L('stripes', 'sr', 'none'), ['mix', 'mx', 0, 180, 5, 0],
    L('roof', 'rf', 'gable'), L('ridge', 'rg', 'along'), L('cover', 'cv', 'straw'), ['pitch', 'pt', 8, 65, 1, 50], ['eave', 'ev', 5, 150, 5, 45], ['thick', 'th', 3, 60, 1, 32], L('crest', 'cr', 'plain'), ['dormers', 'dm', 0, 4, 1, 0],
    L('chimney', 'cm', 'none'), L('stack', 'sk', 'stone'), L('front', 'fo', 'none'), ['frontD', 'fd', 80, 350, 10, 180],
    L('windows', 'wn', 'some'), L('glazing', 'gz', 'panes'), L('shutters', 'sh', 'none'), L('door', 'dr', 'plank'), ['phue', 'ph', 0, 359, 1, 150], ['ptone', 'po', 0, 100, 1, 25], ['plight', 'pl', 5, 95, 1, 30],
    ['age', 'ag', 0, 100, 1, 40], L('extras', 'ex', 'some')];
  const FIELD = Object.fromEntries(FIELDS.map((f) => [f[0], f])), isList = (f) => Array.isArray(f[2]), def = (f) => (isList(f) ? f[3] : f[5]);
  /** The country series. Each names what makes it that kind of building. `site`: what it stands on in the Lab's preview. New ones go at the end (codes hold their number). */
  const TYPES = {
    cottage: { name: 'Thatched cottage', width: 11.5, depth: 5.5, wallH: 235, walls: 'lime', hue: 44, tone: 30, light: 91, roof: 'half', cover: 'straw', pitch: 50, eave: 50, thick: 36, crest: 'cut', dormers: 2, chimney: 'ridge', stack: 'brick', front: 'porch', frontD: 120, windows: 'some', glazing: 'panes', wood: 'brown', phue: 150, ptone: 24, plight: 32, age: 35 },
    cob: { name: 'Cob cottage', plan: 'ell', width: 11, depth: 5.5, wing: 42, reach: 22, wallH: 240, walls: 'cob', hue: 24, tone: 48, light: 82, roof: 'hip', cover: 'straw', pitch: 48, eave: 60, thick: 42, crest: 'plain', dormers: 1, chimney: 'end', stack: 'stone', windows: 'few', glazing: 'lead', wood: 'dark', phue: 205, ptone: 30, plight: 42, age: 55 },
    tudor: { name: 'Tudor farmhouse', plan: 'ell', width: 14, depth: 6, floors: 2, wing: 38, reach: 20, wallH: 245, walls: 'frame', frame: 'close', jetty: 45, wood: 'dark', hue: 42, tone: 34, light: 90, roof: 'gable', cover: 'clay', pitch: 52, eave: 35, thick: 7, dormers: 1, chimney: 'ridge', stack: 'shafts', windows: 'many', glazing: 'lead', phue: 24, ptone: 35, plight: 20, age: 45, front: 'porch', frontD: 130 },
    hall: { name: 'Tudor hall house', width: 13, depth: 6.5, floors: 2, wallH: 235, walls: 'rubble', upper: 'frame', frame: 'braced', jetty: 35, wood: 'silver', stone: 'honey', hue: 38, tone: 26, light: 74, roof: 'half', cover: 'straw', pitch: 52, eave: 50, thick: 36, crest: 'points', chimney: 'end', stack: 'stone', windows: 'some', glazing: 'lead', phue: 30, ptone: 22, plight: 34, age: 65 },
    farmhouse: { name: 'Fieldstone farmhouse', width: 12, depth: 6.5, floors: 2, wallH: 250, walls: 'rubble', hue: 36, tone: 14, light: 62, stone: 'grey', roof: 'gable', cover: 'slate', pitch: 42, eave: 25, thick: 6, chimney: 'both', stack: 'stone', windows: 'many', glazing: 'panes', front: 'porch', frontD: 130, leanto: 'rear', phue: 210, ptone: 32, plight: 34, age: 35 },
    longhouse: { name: 'Stone longhouse', width: 20, depth: 5.5, wallH: 245, walls: 'coursed', hue: 40, tone: 22, light: 68, stone: 'honey', roof: 'gable', cover: 'slab', pitch: 46, eave: 20, thick: 10, chimney: 'both', stack: 'stone', windows: 'few', glazing: 'panes', door: 'stable', phue: 130, ptone: 20, plight: 34, age: 60 },
    croft: { name: 'Croft under roped thatch', width: 13, depth: 5, wallH: 185, walls: 'drystone', hue: 40, tone: 8, light: 50, stone: 'grey', base: 'ground', raise: 10, roof: 'hip', cover: 'straw', pitch: 40, eave: 10, thick: 34, crest: 'roped', windows: 'few', glazing: 'panes', phue: 8, ptone: 50, plight: 34, age: 80 },
    barn: { name: 'Stone barn', width: 18, depth: 8, wallH: 380, walls: 'rubble', hue: 34, tone: 18, light: 58, stone: 'grey', base: 'ground', raise: 10, roof: 'gable', cover: 'slate', pitch: 42, eave: 25, thick: 7, windows: 'few', glazing: 'open', door: 'cart', phue: 6, ptone: 46, plight: 30, age: 55, leanto: 'rear' },
    tithe: { name: 'Thatched timber barn', width: 20, depth: 8, wallH: 320, walls: 'weather', wood: 'tar', hue: 30, tone: 10, light: 17, base: 'plinth', stone: 'red', raise: 50, roof: 'half', cover: 'straw', pitch: 50, eave: 55, thick: 38, crest: 'cut', windows: 'none', door: 'cart', phue: 30, ptone: 14, plight: 22, age: 45 },
    cabin: { name: 'Log cabin', width: 9, depth: 6, wallH: 245, walls: 'logs', wood: 'pine', stone: 'grey', hue: 30, tone: 40, light: 46, base: 'plinth', raise: 45, roof: 'gable', cover: 'shakes', pitch: 36, eave: 60, thick: 8, chimney: 'end', stack: 'stone', front: 'veranda', frontD: 200, windows: 'some', glazing: 'panes', phue: 6, ptone: 52, plight: 32, age: 35 },
    turf: { name: 'Turf house', width: 9, depth: 5, wallH: 190, walls: 'turf', upper: 'same', wood: 'tar', stone: 'dark', hue: 90, tone: 30, light: 32, base: 'ground', raise: 10, roof: 'gable', ridge: 'across', cover: 'turf', pitch: 44, eave: 15, thick: 34, windows: 'few', glazing: 'panes', phue: 2, ptone: 62, plight: 36, age: 50 },
    roundhouse: { name: 'Round house', plan: 'round', width: 9, depth: 9, wallH: 170, walls: 'wattle', wood: 'brown', hue: 34, tone: 34, light: 52, base: 'ground', raise: 5, roof: 'cone', cover: 'straw', pitch: 46, eave: 80, thick: 32, windows: 'none', door: 'open', front: 'porch', frontD: 120, age: 60 },
    stickhut: { name: 'Stick hut', plan: 'round', width: 4.5, depth: 4.5, wallH: 150, walls: 'sticks', wood: 'brown', hue: 32, tone: 30, light: 36, base: 'ground', raise: 5, roof: 'dome', cover: 'brush', pitch: 48, eave: 30, thick: 16, windows: 'none', door: 'open', age: 60 },
    polehut: { name: 'Pole hut', width: 5.5, depth: 4, wallH: 200, walls: 'sticks', wood: 'silver', hue: 32, tone: 26, light: 40, base: 'stilts', raise: 60, roof: 'gable', cover: 'brush', pitch: 44, eave: 55, thick: 20, windows: 'few', glazing: 'open', door: 'open', front: 'deck', frontD: 140, age: 60 },
    beachrow: { name: 'Beach huts', plan: 'row', width: 2.5, depth: 3.5, units: 6, gap: 6, wallH: 215, walls: 'boards', stripes: 'stripes', wood: 'white', hue: 205, tone: 58, light: 56, mix: 150, base: 'stilts', raise: 45, roof: 'gable', ridge: 'across', cover: 'boards', pitch: 38, eave: 20, thick: 5, windows: 'none', front: 'deck', frontD: 130, phue: 48, ptone: 20, plight: 92, age: 15, site: 'sand' },
    stilthut: { name: 'Stilted beach hut', width: 6, depth: 5, wallH: 235, walls: 'bamboo', wood: 'drift', hue: 42, tone: 44, light: 60, base: 'stilts', raise: 160, roof: 'hip', ridge: 'along', cover: 'palm', pitch: 42, eave: 75, thick: 24, windows: 'some', glazing: 'open', shutters: 'board', door: 'plank', front: 'veranda', frontD: 190, phue: 186, ptone: 46, plight: 48, age: 40, site: 'sand' },
    palapa: { name: 'Palm shelter', plan: 'round', width: 6, depth: 6, wallH: 240, walls: 'open', wood: 'drift', base: 'ground', raise: 5, roof: 'cone', cover: 'palm', pitch: 36, eave: 80, thick: 22, windows: 'none', door: 'open', age: 45, site: 'sand' },
    shack: { name: 'Fishing shack', width: 6.5, depth: 4.5, wallH: 230, walls: 'weather', wood: 'drift', hue: 8, tone: 52, light: 40, base: 'stilts', raise: 70, roof: 'gable', cover: 'tin', pitch: 30, eave: 30, thick: 4, windows: 'some', glazing: 'panes', front: 'deck', frontD: 180, phue: 45, ptone: 10, plight: 90, age: 65, site: 'sand' },
  };
  /** A complete set of settings from a partial one; `type` (a key of TYPES) fills what is not given. */
  function normalize(s = {}) {
    const t = TYPES[s.type] ? s.type : '', src = { ...(t ? TYPES[t] : {}), ...s }, out = { type: t };
    for (const f of FIELDS) { const v = src[f[0]], n = v === '' || v == null ? NaN : +v;
      if (isList(f)) out[f[0]] = f[2].includes(v) ? v : Number.isInteger(n) && f[2][n] ? f[2][n] : def(f);
      else out[f[0]] = Number.isFinite(n) ? r2(clamp(Math.round(n / f[4]) * f[4], f[2], f[3])) : def(f); }
    return out;
  }
  const encode = (s) => { s = normalize(s); return 'r1-' + FIELDS.map((f) => f[1] + (isList(f) ? f[2].indexOf(s[f[0]]) : Math.round(s[f[0]] * (f[4] < 1 ? 10 : 1)))).join('-') + (s.type ? '-ty' + Object.keys(TYPES).indexOf(s.type) : ''); };
  function decode(str) {
    const m = /^r1-([a-z0-9-]+)$/.exec(String(str || '')); if (!m) return null; const o = {}; let type = '';
    for (const t of m[1].split('-')) { const q = /^([a-z]{2})(\d+)$/.exec(t); if (!q) continue; if (q[1] === 'ty') { type = Object.keys(TYPES)[+q[2]] || ''; continue; } const f = FIELDS.find((g) => g[1] === q[1]); if (f) o[f[0]] = isList(f) ? f[2][+q[2]] : +q[2] / (f[4] < 1 ? 10 : 1); }
    const out = normalize(o); out.type = type; return out;
  }
  /** Another of a type: its construction kept, its measures, its colours and its age drawn afresh from the seed. */
  function shuffle(seed, type) {
    const r = B.random(seed * 7919 + 29), T = normalize({ type }), v = (k, a) => T[k] * (1 - a + 2 * a * r()), out = { ...T, seed };
    for (const [k, a] of [['width', .2], ['depth', .12], ['wallH', .06], ['pitch', .08], ['eave', .2], ['thick', .15], ['wing', .15], ['reach', .25], ['frontD', .15]]) out[k] = v(k, a);
    if (T.plan === 'row') out.units = clamp(T.units + Math.round((r() - .5) * 4), 2, 10); if (T.base === 'stilts') out.raise = v('raise', .25); if (T.jetty) out.jetty = v('jetty', .25); if (T.dormers) out.dormers = clamp(T.dormers + Math.round((r() - .5) * 2), 0, 4);
    out.hue = (T.hue + Math.round((r() - .5) * 26) + 360) % 360; out.tone = T.tone + (r() - .5) * 14; out.light = T.light + (r() - .5) * 9; out.age = T.age + (r() - .5) * 40;
    if (T.ptone > 15) out.phue = Math.floor([T.phue, T.phue, 150, 205, 8, 48, 190, 24][Math.floor(r() * 8)] + (r() - .5) * 20 + 360) % 360;
    return normalize(out);
  }

  /* ---------------------------------------------------------------- what the settings come to */
  const SOFT = ['straw', 'palm', 'brush', 'turf'];
  /** The settings with what cannot be put right: a round plan has a cone or a dome, a cone has a round plan, a wing is no wider than its range. */
  function resolve(s) {
    const p = { ...normalize(s) }; if (p.plan === 'round') { p.depth = p.width; p.floors = 1; p.leanto = 'none'; p.dormers = 0; if (p.roof !== 'dome') p.roof = 'cone'; if (p.front === 'veranda') p.front = 'deck'; if (p.chimney !== 'none') p.chimney = 'none'; if (['logs', 'frame', 'weather', 'coursed', 'brick'].includes(p.walls)) p.walls = { logs: 'sticks', frame: 'cob', weather: 'boards', coursed: 'rubble', brick: 'rubble' }[p.walls]; }
    else if (p.roof === 'cone' || p.roof === 'dome') p.roof = 'hip';
    if (p.plan === 'row' && p.depth < p.width && p.ridge === 'across') p.depth = Math.max(p.depth, 2); if (p.plan === 'ell') { p.ridge = 'along'; if (p.roof === 'pent') p.roof = 'gable'; }
    if (p.roof === 'pent') { p.dormers = 0; p.pitch = Math.min(p.pitch, 30); p.ridge = 'along'; p.leanto = 'none'; } if (p.ridge === 'across') { p.dormers = 0; p.leanto = 'none'; } if (p.walls === 'open') { p.upper = 'same'; p.floors = 1; p.windows = 'none'; p.door = 'open'; p.chimney = 'none'; p.leanto = 'none'; p.dormers = 0; }
    if (p.floors < 2) { p.upper = 'same'; p.jetty = 0; } if (p.upper === 'same') p.upper = p.walls; if (p.upper === 'open') p.upper = p.walls;
    p.soft = SOFT.includes(p.cover); if (!p.soft) { p.crest = 'plain'; p.thick = Math.min(p.thick, 16); } else p.thick = Math.max(p.thick, 12);
    return p;
  }
  /** Its heights above its floor: the top of each storey's wall, the eave (the roof's underside over the wall), the ridge's top. */
  function levels(p) {
    const h1 = p.wallH / 100, e = p.floors > 1 ? h1 + .22 + h1 * .9 : h1 + (p.dormers && p.soft ? .2 : 0), a = p.pitch * Math.PI / 180, span = p.ridge === 'across' || p.plan === 'round' ? p.width : p.depth + (p.floors > 1 ? p.jetty / 100 : 0), tv = p.thick / 100 / Math.cos(a), tn = Math.tan(a);
    return { h1, e, tn, tv, ridge: e + (p.roof === 'pent' ? span : span / 2) * tn + tv, span };
  }
  const closed = (P) => { const q = P.map(([s, t]) => [r2(s), r2(t)]); q.push(q[0].slice()); return [q]; };
  /** Where a cross wing stands: its width, how far it comes forward, its middle along the front. */
  function wingOf(p) { const ww = clamp(p.width * p.wing / 100, 2.8, Math.min(p.depth * .96, p.width - 3)), side = B.random(p.seed * 31 + 7)() < .5 ? -1 : 1; return { w: ww, reach: clamp(p.width * p.reach / 100, 1, 6), s: side * (p.width / 2 - ww / 2), side }; }
  /** In metres about the middle of its plan, x along the front and z away from it. */
  function generate(settings) {
    const s0 = normalize(settings), p = resolve(s0), lv = levels(p), id = 'rural-' + p.seed, W = p.width, D = p.depth, hw = W / 2, hd = D / 2, out = [], r = B.random(p.seed * 2654435761 + 211), raise = p.raise / 100;
    const n = p.plan === 'row' ? p.units : 1, step = W + p.gap / 10 + (p.gap ? p.eave / 50 : 0), stats = { area: 0, floorArea: 0, height: r1(raise + lv.ridge), floors: p.floors, parts: 0 };
    for (let i = 0; i < n; i++) {
      const q = { ...p, seed: p.seed + i * 1013 }; delete q.type; let ring, at = [0, 0];
      if (n > 1) { at = [(i - (n - 1) / 2) * step, 0]; const k = r() - .5; q.hue = Math.round(p.hue + (p.mix ? (i % 2 ? 1 : -1) * p.mix * (.35 + .65 * r()) : 0) + k * 10 + 720) % 360; q.light = clamp(p.light + (r() - .5) * 8, 10, 96); if (p.stripes === 'stripes' && r() < .35) q.stripes = 'none'; if (i % 3 !== 1) q.extras = 'none'; }
      if (p.plan === 'round') { ring = []; for (let k = 0; k < 16; k++) { const a = k / 16 * 2 * Math.PI - Math.PI * 9 / 16; ring.push([Math.cos(a) * hw, Math.sin(a) * hw]); } }
      else if (p.plan === 'ell') { const g = wingOf(p); q.wingAt = g; const a = g.s - g.w / 2, b = g.s + g.w / 2, f = -hd - g.reach; ring = g.side < 0 ? [[-hw, f], [b, f], [b, -hd], [hw, -hd], [hw, hd], [-hw, hd]] : [[-hw, -hd], [a, -hd], [a, f], [hw, f], [hw, hd], [-hw, hd]]; }
      else ring = B.rect(W, D);
      const a = Math.abs(B.area(ring)); stats.area += a; stats.floorArea += a * p.floors;
      out.push({ id: id + (n > 1 ? '-' + i : ''), parcel: id, source: 'Rural', rings: closed(ring.map(([s, t]) => [s + at[0], t + at[1]])), height: stats.height, colour: B.hsl(q.hue, q.tone, q.light), front: [0, -1], at, rural: q });
    }
    stats.parts = out.length; stats.area = Math.round(stats.area); stats.floorArea = Math.round(stats.floorArea);
    let hx = 0, hz = 0; for (const b of out) for (const [x, z] of b.rings[0]) { hx = Math.max(hx, Math.abs(x)); hz = Math.max(hz, Math.abs(z)); }
    const site = s0.type && TYPES[s0.type].site || (p.cover === 'palm' ? 'sand' : 'grass');
    return { buildings: out, stats, half: [hx, hz], settings: s0, site };
  }
  /** The buildings turned by yaw (radians) and set down at (x, z), each with `tag` before its id. */
  function place(list, x, z, yaw, tag) { const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0); return B.place(list, x, z, yaw, tag).map((b) => (b.at ? { ...b, at: [x + b.at[0] * c - b.at[1] * s, z + b.at[0] * s + b.at[1] * c] } : b)); }

  /* ---------------------------------------------------------------- the Lab's panel: [title, [[key, label, shown × this]], note] */
  const GROUPS = [
    ['Plan and storeys', [['plan', 'Plan'], ['width', 'Width (m)'], ['depth', 'Depth (m)'], ['floors', 'Storeys'], ['wallH', 'Storey height (m)', .01], ['wing', 'Wing width (%)'], ['reach', 'Wing reach (%)'], ['units', 'Huts in the row'], ['gap', 'Space between them (m)', .1], ['leanto', 'Lean-to']]],
    ['Walls', [['walls', 'Walls'], ['upper', 'Upper storey'], ['hue', 'Colour: hue'], ['tone', 'Colour: strength'], ['light', 'Colour: lightness'], ['stripes', 'Painted'], ['mix', 'Colours along a row (°)'], ['base', 'Stands'], ['raise', 'Floor above the ground (m)', .01], ['stone', 'Base and chimney stone']], 'The colour is the limewash, the plaster between the timbers, the paint on boards, or the stone itself.'],
    ['Timber', [['wood', 'Timber'], ['frame', 'Framing'], ['jetty', 'Jettied upper storey (m)', .01]], 'The timber is the frame, logs, poles, posts and lintels. A jetty carries the upper storey out over the front on its joists.'],
    ['Roof', [['roof', 'Shape'], ['ridge', 'Ridge'], ['cover', 'Covering'], ['pitch', 'Pitch (°)'], ['eave', 'Eaves (m)', .01], ['thick', 'Thickness (m)', .01], ['crest', 'Thatch ridge'], ['dormers', 'Dormers']], 'Thatch wants 45° or more and is as thick as it looks; its dormers are eyebrows the roof swells over. Tile, slate and shakes are thin, with gabled dormers.'],
    ['Chimney and front', [['chimney', 'Chimney'], ['stack', 'Stack'], ['front', 'At the front'], ['frontD', 'Its depth (m)', .01]]],
    ['Doors and windows', [['door', 'Door'], ['windows', 'Windows'], ['glazing', 'Glazing'], ['shutters', 'Shutters'], ['phue', 'Paint: hue'], ['ptone', 'Paint: strength'], ['plight', 'Paint: lightness']]],
    ['Age and surroundings', [['age', 'Age'], ['extras', 'About it']], 'Age sags the ridge, leans the timbers, greys thatch and wood, and grows moss.']];
  /** Whether a setting does nothing as the others stand (the Lab dims it). */
  function idle(k, s) {
    const p = resolve(s), two = p.floors > 1, row = s.plan === 'row', wood = [p.walls, p.upper];
    switch (k) { case 'depth': case 'floors': case 'leanto': case 'dormers': return s.plan === 'round' || (k === 'dormers' || k === 'leanto') && (p.ridge === 'across' || p.roof === 'pent' || p.walls === 'open'); case 'wing': case 'reach': return s.plan !== 'ell'; case 'units': case 'gap': case 'mix': return !row; case 'upper': case 'jetty': return !two; case 'frame': return !wood.includes('frame'); case 'stripes': return !wood.includes('boards');
      case 'ridge': return s.plan === 'round' || s.plan === 'ell' || p.roof === 'pent'; case 'crest': return !p.soft || s.plan === 'round' || p.cover === 'turf' && p.crest !== 'roped'; case 'chimney': return p.chimney === 'none' && s.chimney !== 'none' || s.plan === 'round'; case 'stack': return p.chimney === 'none'; case 'frontD': return p.front === 'none'; case 'glazing': case 'shutters': return p.windows === 'none'; }
    return false;
  }
  /* ---------------------------------------------------------------- SETTLEMENTS (4.15): what a place builds with
   * A village is of one stuff, more or less: what lay near it. `core`: the larger houses at its middle; `home`: the rest;
   * `yard`: what stands behind a farm. Each [type, how many of them to the others]. island.js and city.js ask for them. */
  const STYLES = {
    thatch: { name: 'Thatch and cob', core: [['cottage', 3], ['hall', 1]], home: [['cottage', 5], ['cob', 4], ['roundhouse', .4]], yard: [['tithe', 1]] },
    tudor: { name: 'Tudor timber frame', core: [['tudor', 3], ['hall', 3]], home: [['hall', 2], ['cottage', 3], ['tudor', 1], ['cob', 1]], yard: [['tithe', 3], ['barn', 1]] },
    stone: { name: 'Fieldstone and slate', core: [['farmhouse', 3], ['longhouse', 1]], home: [['farmhouse', 2], ['longhouse', 3], ['cottage', 1], ['croft', 1]], yard: [['barn', 1]] },
    timber: { name: 'Log and board', core: [['cabin', 2], ['farmhouse', 1]], home: [['cabin', 5], ['shack', 1.4]], yard: [['tithe', 1, { cover: 'shakes' }]] },
    croft: { name: 'Crofts and turf', core: [['croft', 2], ['longhouse', 2]], home: [['croft', 5], ['turf', 3], ['longhouse', 1], ['roundhouse', .5]], yard: [['barn', 1]] },
    sticks: { name: 'Stick and pole huts', core: [['roundhouse', 2], ['polehut', 2]], home: [['stickhut', 4], ['polehut', 4], ['roundhouse', 1]], yard: [] },
    beach: { name: 'Beach houses on stilts', core: [['stilthut', 2], ['shack', 1]], home: [['stilthut', 3], ['shack', 3], ['polehut', 1], ['palapa', .7]], yard: [] } };
  const STYLE_IDS = Object.keys(STYLES);
  /** Which styles the ground of each kind of island leans to. */
  const SITES = { maritime: { timber: 3, stone: 2, thatch: 3, tudor: 2, croft: 1, beach: 1 }, granite: { stone: 4, croft: 3, timber: 2, thatch: 1 }, highlands: { croft: 4, stone: 3, timber: 2, thatch: .5 }, lowlands: { thatch: 4, tudor: 4, stone: 1, sticks: 1 }, hot: { sticks: 4, beach: 2 } };
  const draw = (list, r) => { let t = 0; for (const q of list) t += q[1]; t *= r; for (const q of list) if ((t -= q[1]) < 0) return q; return list[list.length - 1]; };
  /** A village's style: the one asked for, or one drawn (r, 0 to 1) from those of its site, its neighbours' (`had`) being less likely. */
  const styleFor = (want, site, r, had = []) => (STYLES[want] ? want : draw(Object.entries(SITES[site] || SITES.maritime).map(([k, w]) => [k, w * .3 ** had.filter((h) => h === k).length]), r)[0]);
  /** One holding's building, set down at (x, z) with its door toward `face`. role: core, home, yard, or a type's own name.
   *  → { buildings, r: how far it reaches from (x, z), half: [along its front, back] }, or null where the style has none. */
  function house(style, role, seed, x, z, face, tag, over) {
    const list = TYPES[role] ? [[role, 1]] : STYLES[style][role]; if (!list.length) return null;
    const r = B.random(seed * 48271 + 11), [type, , also] = draw(list, r()), g = generate({ ...shuffle(1 + Math.floor(r() * 999998), type), ...also, ...over }), l = Math.hypot(face[0], face[1]) || 1, yaw = Math.atan2(face[0] / l, -face[1] / l);
    const buildings = place(g.buildings, x, z, yaw, tag).map((b, i) => { const w = g.settings.width, d = g.settings.plan === 'round' ? w : g.settings.depth; return { ...b, x: r2(b.at[0]), z: r2(b.at[1]), w: r2(w), depth: r2(d), angle: Math.round(yaw * 1e4) / 1e4, made: type }; });
    let reach = 0; for (const b of buildings) for (const [u, v] of b.rings[0]) reach = Math.max(reach, Math.hypot(u - x, v - z));
    return { buildings, type, r: reach, half: g.half };
  }
  return { STYLES, STYLE_IDS, styleFor, house, series: 'rural', prefix: 'r1-', FIELDS, FIELD, TYPES, LABELS: CHOICES, GROUPS, SOFT, normalize, encode, decode, shuffle, resolve, levels, wingOf, generate, place, idle, hsl: B.hsl };
});
