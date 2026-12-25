/* DEADFALL — THE RULES: what the dead are, what one carries and fights with, how a pack fills, what things are worth, how one stands
 * with the island's two other groups, and the missions as a list of steps. Pure: no DOM, no engine; tested in test/deadfall.test.js.
 *
 *   DeadfallRules.newGame({ hard })                 → G, the whole of a game that is kept (save.js keeps it as it is)
 *   add(G, id, n) → what did not fit · take · count · use(G, id) · craft(G, recipe) · perks(G)
 *   canFire / fire / reload / tick                  the weapon in hand
 *   strike(G, z, weapon, { head })                  a hit on one of the dead → { killed, points, xp, ranked }
 *   award(G, n, why) · shift(G, faction, n) · attitude(G, faction) · phase(hour) · crowd(G, district) · loot(kind, u) · grade(total)
 *   Quest.create({ missions, G, emit })             the mission being done: goal(), on(type, detail), tick(dt, me) */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallRules = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };

  /** The dead: health (in hits of a pistol), pace (m/s), what a blow costs, how far off they know of you (m), size, worth. */
  const KINDS = {
    walker: { name: 'Fallen', hp: 3, speed: 1.35, dmg: 9, sense: 26, r: .4, h: 1.78, points: 50, xp: 10 },
    runner: { name: 'Runner', hp: 2, speed: 4.7, dmg: 7, sense: 38, r: .38, h: 1.74, points: 90, xp: 16 },
    screamer: { name: 'Caller', hp: 2, speed: 2.2, dmg: 5, sense: 44, r: .38, h: 1.74, points: 130, xp: 22, calls: true },
    brute: { name: 'Foreman', hp: 16, speed: 1.9, dmg: 24, sense: 30, r: .62, h: 2.25, points: 300, xp: 50, big: true },
  };
  /** What is fought with. noise: how far off the dead hear it (m). A shotgun's damage is each pellet's.
   *  shells: loaded one at a time, `reload` seconds each, and a shot may be fired between two. */
  const WEAPONS = {
    bar: { name: 'Pry bar', melee: true, reach: 2.6, arc: 1.15, damage: 2.2, every: .5, noise: 7 },
    pistol: { name: 'Service pistol', ammo: '9mm', mag: 12, damage: 1.6, every: .22, reload: 1.2, noise: 55, range: 70, spread: .014 },
    shotgun: { name: 'Pump shotgun', ammo: 'shell', mag: 5, damage: 1.2, pellets: 7, every: .85, reload: .62, shells: true, noise: 85, range: 30, spread: .055 },
    rifle: { name: 'Deer rifle', ammo: 'round', mag: 5, damage: 5, every: 1, reload: 2.1, noise: 105, range: 240, spread: .003 },
  };
  const ORDER = ['bar', 'pistol', 'shotgun', 'rifle'], AMMO = { '9mm': '9 mm', shell: 'Shells', round: 'Rifle rounds' };
  /** What goes in the pack. stack: how many to a slot. Ammunition has no slot: it is counted. */
  const ITEMS = {
    bandage: { name: 'Bandage', stack: 5, heal: 25, say: 'Stops it getting worse.' },
    medkit: { name: 'Medical kit', stack: 2, heal: 70, say: 'The real thing. There are not many left.' },
    ration: { name: 'Ration', stack: 8, heal: 8, say: 'Food. Also the only money anybody takes.' },
    cloth: { name: 'Cloth', stack: 8, say: 'Two make a bandage.' },
    spirits: { name: 'Spirits', stack: 4, say: 'With cloth, a firebomb. Or a bad evening.' },
    scrap: { name: 'Scrap', stack: 12, say: 'The Tallymen count it. Everything is worth something to them.' },
    flare: { name: 'Road flare', stack: 4, thrown: true, say: 'The dead go to the light and the hiss. Throw it where you are not.' },
    firebomb: { name: 'Firebomb', stack: 3, thrown: true, say: 'Burns what stands in it.' },
    fuel: { name: 'Fuel can', stack: 2, say: 'Forty litres. The truck drinks.' },
    battery: { name: 'Truck battery', stack: 1, quest: true, say: 'Heavy, and it holds a charge.' },
    antibiotics: { name: 'Antibiotics', stack: 1, quest: true, say: 'For the fever at the Cannery.' },
    parts: { name: 'Transmitter valves', stack: 1, quest: true, say: 'Glass, wrapped in a coat. Do not fall on them.' },
  };
  const RECIPES = [{ make: 'bandage', n: 1, from: { cloth: 2 } }, { make: 'firebomb', n: 1, from: { spirits: 1, cloth: 1 } }];
  /** Ranks: what experience makes of one. Each brings something. */
  const RANKS = [
    { xp: 0, name: 'Stray' }, { xp: 140, name: 'Scavenger', slots: 2, say: 'Two more pockets.' }, { xp: 380, name: 'Runner', hp: 15, say: 'Harder to put down.' },
    { xp: 760, name: 'Steady Hand', spread: .6, say: 'Shots go where they are sent.' }, { xp: 1300, name: 'Quartermaster', slots: 2, say: 'Two more pockets.' },
    { xp: 2050, name: 'Old Hand', reload: .75, say: 'Reloads without looking.' }, { xp: 3000, name: 'Light Foot', noise: .7, say: 'Heard from less far off.' },
    { xp: 4200, name: 'Breaker', damage: 1.25, say: 'Hits harder.' }, { xp: 5800, name: 'Last Light', hp: 25, slots: 2, say: 'Still here.' },
  ];
  const FACTIONS = { cordon: { name: 'The Cordon', start: -5 }, tally: { name: 'The Tallymen', start: -15 } };
  const HARD = { easy: { name: 'Scavenger', dead: .7, hurt: .6, loot: 1.3, score: .75 }, normal: { name: 'Survivor', dead: 1, hurt: 1, loot: 1, score: 1 }, hard: { name: 'Nightfall', dead: 1.4, hurt: 1.4, loot: .8, score: 1.5 } };
  const HOUR = 55; // seconds to an hour of the island's day

  function newGame(o = {}) {
    const G = { v: 1, hard: HARD[o.hard] ? o.hard : 'normal', hp: 100, score: 0, xp: 0, day: 1, hour: 15.5, hold: 'bar', weapons: { bar: 1 }, mags: {}, ammo: { '9mm': 0, shell: 0, round: 0 }, pack: [], reloadT: 0, lastShot: -9,
      truck: false, tank: 0, standing: {}, chain: 0, chainT: 0, tally: { kills: 0, heads: 0, melee: 0, road: 0, shots: 0, hits: 0, caches: 0, saved: 0, deaths: 0, nests: 0, missions: 0, men: 0, trades: 0, days: 0, best: 0 }, board: {} };
    for (const k in FACTIONS) G.standing[k] = FACTIONS[k].start; return G;
  }
  /** What rank and its gifts come to. */
  const rank = (G) => { let i = 0; while (i < RANKS.length - 1 && G.xp >= RANKS[i + 1].xp) i++; return i; };
  function perks(G) { const p = { slots: 8, maxHp: 100, spread: 1, reload: 1, noise: 1, damage: 1 }, n = rank(G); for (let i = 1; i <= n; i++) { const R = RANKS[i]; p.slots += R.slots || 0; p.maxHp += R.hp || 0; if (R.spread) p.spread *= R.spread; if (R.reload) p.reload *= R.reload; if (R.noise) p.noise *= R.noise; if (R.damage) p.damage *= R.damage; } return p; }

  /* ---- the pack */
  const count = (G, id) => (id in G.ammo ? G.ammo[id] : G.pack.reduce((a, q) => a + (q.id === id ? q.n : 0), 0));
  /** Put n of something in; → how many would not go. Ammunition and weapons always go. */
  function add(G, id, n = 1) {
    if (id in G.ammo) { G.ammo[id] += n; return 0; }
    if (WEAPONS[id]) { if (!G.weapons[id]) { G.weapons[id] = 1; G.mags[id] = WEAPONS[id].mag || 0; } else if (WEAPONS[id].ammo) G.ammo[WEAPONS[id].ammo] += WEAPONS[id].mag; return 0; }
    const I = ITEMS[id]; if (!I) return n; const slots = perks(G).slots;
    for (const q of G.pack) if (q.id === id && q.n < I.stack && n > 0) { const k = Math.min(n, I.stack - q.n); q.n += k; n -= k; }
    while (n > 0 && G.pack.length < slots) { const k = Math.min(n, I.stack); G.pack.push({ id, n: k }); n -= k; }
    return n;
  }
  /** Take n out; false, and nothing taken, if there are not that many. */
  function take(G, id, n = 1) {
    if (count(G, id) < n) return false; if (id in G.ammo) { G.ammo[id] -= n; return true; }
    for (let i = G.pack.length - 1; i >= 0 && n > 0; i--) { const q = G.pack[i]; if (q.id !== id) continue; const k = Math.min(n, q.n); q.n -= k; n -= k; if (!q.n) G.pack.splice(i, 1); } return true;
  }
  /** Eat it, bind with it: → { healed } or null if it does nothing now. */
  function use(G, id) { const I = ITEMS[id], max = perks(G).maxHp; if (!I || !I.heal || G.hp >= max || !take(G, id)) return null; const was = G.hp; G.hp = Math.min(max, G.hp + I.heal); return { healed: Math.round(G.hp - was) }; }
  const canCraft = (G, r) => Object.entries(r.from).every(([k, n]) => count(G, k) >= n);
  function craft(G, r) { if (!canCraft(G, r)) return false; for (const [k, n] of Object.entries(r.from)) take(G, k, n); if (add(G, r.make, r.n)) { for (const [k, n] of Object.entries(r.from)) add(G, k, n); return false; } return true; }

  /* ---- the weapon in hand */
  const held = (G) => WEAPONS[G.hold] || WEAPONS.bar;
  function hold(G, id) { if (!G.weapons[id] || G.hold === id) return false; G.hold = id; G.reloadT = 0; G.reloadN = 0; return true; }
  const canFire = (G, t) => { const W = held(G); return (G.reloadT <= 0 || W.shells) && t - G.lastShot >= W.every && (W.melee || (G.mags[G.hold] || 0) > 0); };
  /** A shot, or a swing, at time t: → { melee, pellets, spread, noise, range, damage }. An empty magazine then begins its reload if there is anything to fill it with. */
  function fire(G, t) {
    const W = held(G), P = perks(G); G.lastShot = t; if (!W.melee) { G.reloadT = 0; G.reloadN = 0; G.mags[G.hold]--; G.tally.shots++; if (G.mags[G.hold] <= 0) reload(G); }
    return { melee: !!W.melee, pellets: W.pellets || 1, spread: (W.spread || 0) * P.spread, noise: W.noise * P.noise, range: W.melee ? W.reach : W.range, damage: W.damage * P.damage, arc: W.arc || 0 };
  }
  function reload(G) { const W = held(G); if (W.melee || G.reloadT > 0 || (G.mags[G.hold] || 0) >= W.mag || !G.ammo[W.ammo]) return false; G.reloadT = reloadSpan(G); G.reloadN = 0; return true; }
  /** How long a reload takes (each shell, where they go in one at a time). G.reloadN: how many have gone in since it began. */
  const reloadSpan = (G) => (held(G).reload || 0) * perks(G).reload;
  /** The clocks: the reload, the chain of kills, the hours. → 'day' when a new one begins. */
  function tick(G, dt) {
    if (G.reloadT > 0) { G.reloadT -= dt; if (G.reloadT <= 0) { const W = held(G), over = G.reloadT, k = Math.min(W.shells ? 1 : W.mag, W.mag - (G.mags[G.hold] || 0), G.ammo[W.ammo] || 0); G.mags[G.hold] = (G.mags[G.hold] || 0) + k; G.ammo[W.ammo] -= k; G.reloadN = (G.reloadN || 0) + 1; G.reloadT = W.shells && G.mags[G.hold] < W.mag && G.ammo[W.ammo] > 0 ? Math.max(.01, reloadSpan(G) + over) : 0; } }
    if (G.chainT > 0) { G.chainT -= dt; if (G.chainT <= 0) G.chain = 0; }
    const was = G.hour; G.hour += dt / HOUR; if (G.hour >= 24) { G.hour -= 24; } if (was < 6 && G.hour >= 6) { G.day++; G.tally.days++; for (const k in G.standing) if (G.standing[k] < -10) G.standing[k] = Math.min(-10, G.standing[k] + 8); return 'day'; } return null;
  }

  /* ---- hits and what they are worth */
  const mult = (G) => 1 + Math.min(10, Math.max(0, G.chain - 1)) * .1;
  /** Points to the score, as the difficulty counts them. → what was added. */
  function award(G, n, why) { const v = Math.round(n * HARD[G.hard].score); G.score = Math.max(0, G.score + v); G.board[why] = (G.board[why] || 0) + v; return v; }
  /** Experience; → the new rank's index if this made one. */
  function learn(G, n) { const was = rank(G); G.xp += n; const now = rank(G); if (now > was) { G.hp = Math.min(perks(G).maxHp, G.hp + 30); return now; } return 0; }
  /** A hit on one of the dead, z { kind, hp, alive }: by = { damage, head, melee, road }. → { killed, points, xp, ranked, chain }. */
  function strike(G, z, by) {
    const K = KINDS[z.kind]; if (!z.alive) return { killed: false, points: 0 }; if (!by.melee && !by.road) G.tally.hits++;
    z.hp -= by.damage * (by.head ? 2.5 : 1); z.hitT = .16; if (z.hp > 0) return { killed: false, points: 0 };
    z.alive = false; G.tally.kills++; if (by.head) G.tally.heads++; if (by.melee) G.tally.melee++; if (by.road) G.tally.road++;
    G.chain++; G.chainT = 7; G.tally.best = Math.max(G.tally.best, G.chain);
    const points = award(G, K.points * (by.head ? 1.5 : 1) * (by.melee ? 1.25 : 1) * (by.road ? .5 : 1) * mult(G), 'The dead'), ranked = learn(G, K.xp);
    return { killed: true, points, xp: K.xp, ranked, chain: G.chain };
  }
  /** What the dead, a bullet or a fall take: → true when that was the last of it. */
  function hurt(G, n) { G.hp = Math.max(0, G.hp - n * HARD[G.hard].hurt); return G.hp <= 0; }
  /** Dying: carried back, lighter. → what was lost. */
  function death(G) { const lost = Math.round(G.score * .12); G.score -= lost; G.tally.deaths++; G.chain = 0; for (const k in G.ammo) G.ammo[k] = Math.ceil(G.ammo[k] / 2); G.pack = G.pack.filter((q) => ITEMS[q.id].quest || hash(q.n, q.id.length, G.tally.deaths) > .4); G.hp = Math.round(perks(G).maxHp * .6); G.reloadT = 0; return { lost }; }
  const GRADES = [[60000, 'S', 'The island remembers you'], [36000, 'A', 'Last light'], [20000, 'B', 'Hard to kill'], [9000, 'C', 'Still breathing'], [0, 'D', 'Carried home']];
  const grade = (n) => { const q = GRADES.find((v) => n >= v[0]); return { letter: q[1], name: q[2] }; };

  /* ---- the other two groups */
  function shift(G, f, n) { if (!(f in G.standing)) return 0; G.standing[f] = clamp(Math.round(G.standing[f] + n), -100, 100); return G.standing[f]; }
  /** How a group takes one: hostile (they shoot), wary (not past the gate), friendly (come in). */
  const attitude = (G, f) => { const s = G.standing[f] ?? 0; return s <= -25 ? 'hostile' : s < 25 ? 'wary' : 'friendly'; };
  /** What each sells at its gate, in rations; and what it takes. */
  const TRADE = {
    cordon: { sells: [{ id: '9mm', n: 12, cost: 2 }, { id: 'round', n: 5, cost: 3 }, { id: 'medkit', n: 1, cost: 4 }, { id: 'antibiotics', n: 1, cost: 3, quest: true }], takes: [{ id: 'spirits', n: 2, gives: 1 }], gift: { id: 'medkit', n: 1, worth: 14 } },
    tally: { sells: [{ id: 'shell', n: 6, cost: 2 }, { id: 'fuel', n: 1, cost: 3 }, { id: 'flare', n: 2, cost: 1 }, { id: 'firebomb', n: 1, cost: 2 }], takes: [{ id: 'scrap', n: 3, gives: 1 }], gift: { id: 'scrap', n: 5, worth: 12 } },
  };
  /** Buy (i ≥ 0 of sells) → 'ok' | 'poor' | 'full'. */
  function buy(G, f, i) { const q = TRADE[f].sells[i]; if (!q) return 'no'; if (count(G, 'ration') < q.cost) return 'poor'; if (ITEMS[q.id] && count(G, q.id) && ITEMS[q.id].quest) return 'full'; take(G, 'ration', q.cost); const left = add(G, q.id, q.n); if (left) { take(G, q.id, q.n - left); add(G, 'ration', q.cost); return 'full'; } G.tally.trades++; shift(G, f, 2); return 'ok'; }
  function sell(G, f, i) { const q = TRADE[f].takes[i]; if (!q || count(G, q.id) < q.n) return 'poor'; take(G, q.id, q.n); const left = add(G, 'ration', q.gives); if (left) { take(G, 'ration', q.gives - left); add(G, q.id, q.n); return 'full'; } G.tally.trades++; shift(G, f, 1); return 'ok'; }
  function gift(G, f) { const q = TRADE[f].gift; if (!take(G, q.id, q.n)) return 'poor'; shift(G, f, q.worth); return 'ok'; }

  /* ---- the day, and how many of the dead are about */
  const phase = (h) => (h >= 21 || h < 5 ? 'night' : h >= 19 ? 'dusk' : h < 6.5 ? 'dawn' : 'day');
  const dark = (h) => (h >= 21 || h < 5 ? 1 : h >= 19 ? (h - 19) / 2 : h < 6.5 ? 1 - (h - 5) / 1.5 : 0);
  const DENSE = { centre: 1.25, market: 1.2, residential: 1, port: .9, industrial: .85, civic: 1.1, park: .6, vacant: .6, '': .35 };
  /** How many of the dead should be within sight of the player there and then. */
  function crowd(G, district) { const d = dark(G.hour); return Math.round((7 + 2 * Math.min(6, G.day) + 12 * d) * (DENSE[district] ?? .5) * HARD[G.hard].dead); }
  /** What a new one is: more of the fast and the large as the days go, and at night. u, v: draws 0..1. */
  function kindOf(G, u, v = .5) { const d = dark(G.hour), day = Math.min(8, G.day), run = .08 + .035 * day + .14 * d, call = .03 + .012 * day, big = G.day >= 2 ? .015 + .008 * day : 0; return u < big ? 'brute' : u < big + call ? 'screamer' : u < big + call + run ? 'runner' : 'walker'; }

  /* ---- what is found */
  const LOOT = {
    house: [['ration', 1, 2, 3], ['cloth', 1, 2, 3], ['bandage', 1, 1, 1.4], ['spirits', 1, 1, 1.2], ['9mm', 5, 10, 2.6], ['scrap', 1, 2, 1.5], ['shell', 2, 4, .8]],
    shop: [['ration', 1, 3, 4], ['spirits', 1, 2, 2], ['cloth', 1, 2, 1.5], ['flare', 1, 1, .8], ['scrap', 1, 3, 1.5], ['bandage', 1, 1, 1]],
    garage: [['scrap', 2, 4, 4], ['fuel', 1, 1, .9], ['flare', 1, 2, 1.6], ['shell', 2, 4, 1.2], ['cloth', 1, 2, 1], ['spirits', 1, 1, .6]],
    office: [['9mm', 6, 12, 2.6], ['bandage', 1, 2, 2], ['medkit', 1, 1, .7], ['round', 2, 4, 1.2], ['ration', 1, 2, 1.5], ['flare', 1, 1, .8]],
    wreck: [['scrap', 1, 3, 3], ['fuel', 1, 1, .5], ['flare', 1, 1, 1.2], ['cloth', 1, 1, 1], ['9mm', 4, 8, 1.8], ['round', 2, 3, .7]],
    drop: [['9mm', 2, 5, 3], ['cloth', 1, 1, 2], ['shell', 1, 2, 1], ['ration', 1, 1, 1], ['round', 1, 2, .7], ['scrap', 1, 1, 1.2]],
    stash: [['9mm', 14, 14, 1], ['bandage', 2, 2, 1], ['ration', 2, 2, 1]],
  };
  /** What is in a cache of a kind: seed picks, always the same for the same seed. → [{ id, n }]. */
  function loot(kind, seed, rich = 1) {
    const T = LOOT[kind] || LOOT.house; if (kind === 'stash') return T.map(([id, n]) => ({ id, n }));
    const all = T.reduce((a, q) => a + q[3], 0), out = [], n = kind === 'drop' ? 1 : 2 + (hash(seed, 3) < .45 * rich ? 1 : 0);
    for (let i = 0; i < n; i++) { let v = hash(seed, 17, i) * all, k = 0; while (k < T.length - 1 && v >= T[k][3]) v -= T[k++][3]; const [id, a, b] = T[k], had = out.find((q) => q.id === id), m = a + Math.floor(hash(seed, 29, i) * (b - a + 1)); if (had) had.n += m; else out.push({ id, n: m }); }
    return out;
  }
  const nameOf = (id) => (ITEMS[id] ? ITEMS[id].name : WEAPONS[id] ? WEAPONS[id].name : AMMO[id] || id);

  /* ---- the missions: one after another; each a list of steps.
   * A step: { do, text, … }  reach { at, r } · kill { n, kind? } · have { item, n } · search { at: a list of places, n } · give { at, item }
   *                           · hold { at, r, secs } · clear { at } (a nest). `at` is a place's id in the island's plan (world.js). */
  const Quest = {
    create({ missions, state, emit = () => {} }) {
      const S = state || { i: 0, step: 0, n: 0, t: 0, done: [], over: false, found: {} }, M = () => missions[S.i] || null, step = () => (M() ? M().steps[S.step] : null);
      function next() { const m = M(), was = step(); if (was && was.gives) emit('got', { items: was.gives }); S.n = 0; S.t = 0; S.found = {}; S.step++; if (S.step < m.steps.length) { emit('step', { mission: m, step: step() }); return; } S.done.push(m.id); emit('done', { mission: m }); S.i++; S.step = 0; if (!M()) { S.over = true; emit('end', {}); } else emit('start', { mission: M() }); }
      return {
        state: S, mission: M, step,
        begin() { if (M() && !S.begun) { S.begun = true; emit('start', { mission: M() }); } },
        /** What is asked now: { title, text, at (a place id, or a list), r, progress 0..1 or null, count }. */
        goal() { const m = M(), v = step(); if (!v) return null; const of = v.n || v.secs || 0, has = v.do === 'hold' ? S.t : S.n; return { title: m.title, text: v.text, at: v.at || null, r: v.r || 4, progress: of ? Math.min(1, has / of) : null, count: of ? (v.do === 'hold' ? Math.ceil(Math.max(0, of - has)) + ' s' : Math.min(has, of) + ' / ' + of) : '', do: v.do, found: S.found }; },
        /** Something happened: 'kill' { kind }, 'pack' { count(id) }, 'at' { id }, 'search' { id, key }, 'give' { id }, 'clear' { id }. */
        on(type, e = {}) {
          const v = step(); if (!v) return false;
          if (type === 'kill' && v.do === 'kill' && (!v.kind || v.kind === e.kind)) { if (++S.n >= v.n) next(); return true; }
          if (type === 'pack' && v.do === 'have') { S.n = e.count(v.item); if (S.n >= v.n) next(); return true; }
          if (type === 'at' && v.do === 'reach' && e.id === v.at) { next(); return true; }
          if (type === 'search' && v.do === 'search' && v.at.includes(e.id) && !S.found[e.id]) { S.found[e.id] = 1; if (++S.n >= v.n) next(); return true; }
          if (type === 'give' && v.do === 'give' && e.id === v.at) { next(); return true; }
          if (type === 'clear' && v.do === 'clear' && e.id === v.at) { next(); return true; }
          return false;
        },
        /** The clock of a step that is held: inside counts up, outside it runs back down. → true while it is being held. */
        tick(dt, inside) { const v = step(); if (!v || v.do !== 'hold') return false; S.t = inside ? S.t + dt : Math.max(0, S.t - dt * 2); if (S.t >= v.secs) next(); return inside; },
      };
    },
  };

  return { KINDS, WEAPONS, ORDER, AMMO, ITEMS, RECIPES, RANKS, FACTIONS, HARD, HOUR, TRADE, LOOT, newGame, rank, perks, count, add, take, use, canCraft, craft, held, hold, canFire, fire, reload, reloadSpan, tick, mult, award, learn, strike, hurt, death, grade, shift, attitude, buy, sell, gift, phase, dark, crowd, kindOf, loot, nameOf, hash, Quest };
});
