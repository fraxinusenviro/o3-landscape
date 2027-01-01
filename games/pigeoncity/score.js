/* PIGEON CITY — the points: mayhem wrought, and intel gained. Pure (no DOM); tested in test/pigeoncity.test.js.
 *
 *   const S = PigeonScore.create({ lean });
 *   S.hits([{ kind, name, speed, stood, ref, odd }], { by: 'drive'|'walk'|'chain'|'punch'|'power'|'pet', t })   what was struck (islandflight.js onHits)
 *   S.meet({ key, name, trade, odd, beast, brief, line })                                 someone spoken to
 *   S.ask({ key, id, label, line, left })                                                 what they answered
 *   → { side: 'mayhem'|'intel', points, label, mult } or null when it is worth nothing
 *   S.award(points, label, side)                                                         something of the game's own
 *   S.find(w, { pays, set, all }, bonus)                                                 something old come upon in the country (wilds.js worth)
 *   S.balance(side), S.spend(n, side) → whether it could be paid (4.10): what was earned less what was spent. The score and the rank stay as they are
 *   S.rank(), S.sum(), S.pack() to save and S.unpack(it)
 *
 * MAYHEM  Each thing has a price; the harder it is struck the more it pays. What a struck thing strikes in its turn pays half as
 *         much again. Knocks within CHAIN seconds of each other make a chain, and the chain multiplies what comes next.
 * LORE    What stands out in the country round the city pays once, when it is come upon; a whole set of them pays again.
 * INTEL   A new face, then each thing asked of them, pays once a person. The odd ones and the wildlife pay more the first time.
 *         Asking the same person the same thing again pays nothing. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonScore = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const CHAIN = 4, STEP = 3, MOST = 5;
  const PRICE = { person: 60, car: 120, parked: 80, bus: 150, tram: 150, lamp: 50, tree: 60, prop: 20, wreck: 10, rail: 220, landed: 90 };
  const NAMED = { 'power pole': 140, 'fire hydrant': 70, goat: 90, capybara: 90, platypus: 110, axolotl: 110, dog: 60, cat: 60, raccoon: 80, goose: 120, skunk: 110, moose: 180, llama: 110, penguin: 100, tortoise: 120 }, BEASTS = ['goat', 'capybara', 'platypus', 'axolotl', 'dog', 'cat', 'raccoon', 'goose', 'skunk', 'moose', 'llama', 'penguin', 'tortoise'], ODD = ['bear', 'rat', 'butcher', 'swamp', 'tall', 'ape'];
  const LABEL = { person: 'Pedestrian', car: 'Traffic', parked: 'Parked car', bus: 'Bus', tram: 'Tram', lamp: 'Lamp post', tree: 'Tree', wreck: 'Wreck', rail: 'Through the guardrail', landed: 'Off the freeway' }, ODDS = { bear: 'Bear', rat: 'Rat person', butcher: 'Grinning man', swamp: 'Lagoon creature', tall: 'Tall stranger', ape: 'Sasquatch' };
  const ASKED = { how: 10, kind: 10, work: 20, town: 30, way: 30, sight: 40, tale: 50, on: 25, pet: 15, give: 25 };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), five = (n) => Math.max(5, Math.round(n / 5) * 5);
  /** What one knock pays, before the chain. */
  function worth(h, by) {
    let p = h.odd ? 150 : (h.kind === 'prop' && NAMED[h.name]) || PRICE[h.kind] || 0; if (!p) return 0;
    if (h.stood) p *= .2;
    return p * Math.min(2.5, Math.max(.6, .6 + (h.speed || 0) / 20)) * ({ chain: 1.5, punch: 1.2, power: .5, pet: .6 }[by] || 1);
  }
  const labelOf = (h) => (h.odd ? ODDS[h.odd] || 'Somebody odd' : h.kind === 'prop' ? cap(h.name || 'Street furniture') : LABEL[h.kind] || 'Something');
  const RANKS = {
    mayhem: ['Fender Bender', 'Public Nuisance', 'Local Menace', 'Act of God'], intel: ['Nosy Parker', 'Town Gossip', 'Informant', 'Spymaster'], both: ['Local Character', 'Person of Interest', 'Double Agent', 'Legend of Pigeon City'],
  }, AT = [300, 2500, 10000, 30000];
  function create(o = {}) {
    const lean = { mayhem: 1, intel: 1, ...(o.lean || {}) }, people = new Map(), lately = new Map(), notes = [];
    const s = { mayhem: 0, intel: 0, lore: 0, spent: { mayhem: 0, intel: 0 }, finds: new Set(), chain: 0, best: 0, t: -1e9, met: 0, asked: 0, knocks: 0, odd: new Set(), beasts: new Set(), notes };
    let more = 1; // a penguin keeps the books
    const mult = () => Math.min(MOST, 1 + Math.floor(s.chain / STEP) * .5);
    function hits(list, { by = 'drive', t = 0 } = {}) {
      if (t - s.t > CHAIN) s.chain = 0;
      let points = 0, top = null, most = 0, n = 0; const before = mult();
      for (const h of list) {
        // What stays standing or is only shoved can be leaned on for as long as one likes: it pays once in a while.
        if (h.stood || h.kind === 'wreck' || h.kind === 'bus' || h.kind === 'tram') { const k = h.kind + (h.name || ''); if (t - (lately.get(k) ?? -1e9) < 3 || (h.speed || 0) < 2) continue; lately.set(k, t); }
        const w = worth(h, by); if (!w) continue; n++; points += w; if (w > most) { most = w; top = h; }
        s.chain++; s.knocks++; s.t = t;
      }
      if (!n) return null; const m = Math.max(before, mult()); points = five(points * m * lean.mayhem * more); s.mayhem += points; s.best = Math.max(s.best, s.chain);
      return { side: 'mayhem', points, label: labelOf(top) + (n > 1 ? ' and ' + (n - 1) + ' more' : ''), mult: m, chain: s.chain };
    }
    const gain = (p, label, note) => { const points = five(p * lean.intel * more); s.intel += points; if (note) { notes.unshift(note); if (notes.length > 40) notes.pop(); } return { side: 'intel', points, label }; };
    function meet(e) {
      let P = people.get(e.key); const fresh = !P; if (fresh) people.set(e.key, P = { said: new Set(), name: e.name }); let p = 0, label = 'Met ' + e.name;
      if (fresh) { s.met++; p = 25; if (e.odd && !s.odd.has(e.odd)) { s.odd.add(e.odd); p = 150; label = 'First contact: ' + (ODDS[e.odd] || e.odd).toLowerCase(); } else if (e.beast && !s.beasts.has(e.beast)) { s.beasts.add(e.beast); p = 100; label = 'New species: ' + e.beast; } }
      if (e.brief && !P.said.has(e.line)) { P.said.add(e.line); s.asked++; p += fresh ? 20 : 10; return gain(p, label, { who: e.name, line: e.line }); }
      return p ? gain(p, label) : null;
    }
    function ask(e) {
      const P = people.get(e.key); if (!P) return null;
      if (e.left) { if (P.left) return null; P.left = true; const points = five(40 * lean.mayhem); s.mayhem += points; return { side: 'mayhem', points, label: 'Offended ' + P.name.split(' ')[0], mult: 1 }; }
      const p = ASKED[e.id], what = e.id === 'on' ? 'on' + e.line : e.id === 'sight' ? 'sight' + e.label : e.id === 'tale' ? 'tale' + e.line : e.id; if (!p || e.id === 'way' || P.said.has(what)) return null; // where they are headed is only a question back
      const again = e.id === 'tale' && P.tales >= 2; P.said.add(what); if (e.id === 'tale') P.tales = (P.tales || 0) + 1; s.asked++;
      return gain(again ? 10 : p, { how: 'Small talk', kind: 'Flattery', work: 'Occupation', town: 'Local knowledge', sight: 'Directions', tale: 'Rumour', on: 'The rest of it', pet: 'Petted', give: 'Kindness' }[e.id], { who: P.name, line: e.line });
    }
    /** Points for something of the game's own: a mission, a thing found, a street walked. */
    const award = (points, label, side = 'intel') => { s[side] += points; return { side, points, label, mult: 1 }; };
    /** Come upon, once each: what it is worth is lore. bonus: [points for a set, for all of them]. → [what to say of it …], or null if it was known. */
    const find = (w, q, bonus = [0, 0]) => { if (s.finds.has(w.id)) return null; s.finds.add(w.id); const out = [award(five(q.pays * more), w.name, 'lore')]; if (q.set) out.push(award(bonus[0], 'A full set', 'lore')); if (q.all) out.push(award(bonus[1], 'All there is to find', 'lore')); return out; };
    /** A tenth of the mayhem, and no more than so much, is taken back. → how much. */
    const fine = (most) => { const n = Math.floor(Math.min(most, s.mayhem * .1) / 5) * 5; s.mayhem -= n; return n; };
    /** What there is to spend of one sort, and the spending of it: for a mechanic (mechanics.js). Nothing that was earned is taken off the score. */
    const balance = (side) => Math.max(0, Math.floor((s[side] || 0) - (s.spent[side] || 0))), spend = (n, side) => { if (!(n >= 0) || !(side in s.spent) || balance(side) < n) return false; s.spent[side] += n; return true; };
    const pack = () => ({ ...s, spent: { ...s.spent }, t: 0, chain: 0, finds: [...s.finds], odd: [...s.odd], beasts: [...s.beasts], notes: notes.slice(0, 40) });
    function unpack(q) { if (!q) return; for (const k of ['mayhem', 'intel', 'lore', 'best', 'met', 'asked', 'knocks']) if (Number.isFinite(q[k])) s[k] = q[k]; if (q.spent) for (const k of ['mayhem', 'intel']) if (q.spent[k] > 0 && Number.isFinite(q.spent[k])) s.spent[k] = q.spent[k]; for (const k of ['odd', 'beasts', 'finds']) if (Array.isArray(q[k])) for (const v of q[k]) s[k].add(v); if (Array.isArray(q.notes)) for (const n of q.notes) if (n && n.who && n.line) notes.push({ who: String(n.who), line: String(n.line) }); }
    const total = () => s.mayhem + s.intel + s.lore;
    function rank() { const n = total(); let i = -1; while (i < AT.length - 1 && n >= AT[i + 1]) i++; if (i < 0) return 'Just Visiting'; const m = s.mayhem / (n || 1); return RANKS[m > .75 ? 'mayhem' : m < .25 ? 'intel' : 'both'][i]; }
    return { state: s, set more(v) { more = v; }, get more() { return more; }, hits, meet, ask, award, find, fine, balance, spend, pack, unpack, rank, mult, total, left: (t) => Math.max(0, 1 - (t - s.t) / CHAIN) * (s.chain > 0), sum: () => ({ mayhem: s.mayhem, intel: s.intel, lore: s.lore, finds: s.finds.size, total: total(), rank: rank(), chain: s.best, knocks: s.knocks, met: s.met, asked: s.asked, odd: s.odd.size, oddOf: ODD.length, beasts: s.beasts.size, beastsOf: BEASTS.length }) };
  }
  return { create, worth, PRICE, NAMED, ASKED, CHAIN, RANKS };
});
