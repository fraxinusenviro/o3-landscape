/* DEADFALL — an OZONE game: an island two winters after it was cut off. A generated island with a town on it (island.js, city.js),
 * let go to ruin (the explorer's `ruin`, islandflight.js), with the dead in its streets, two other groups of the living, things left
 * behind to be found, and seven missions that end at a boat. This file is the page: who one is, how hard, which island, and going in.
 * The rules are rules.js, the words story.js, where things stand world.js, who moves how actors.js, the island itself play.js.
 * Classic script; the pure parts are tested in test/deadfall.test.js. */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else { root.Deadfall = api; api.start(); } })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  /* Who made it this far: four of the town's people (citizens.js CAST), and what each had on them. */
  const PEOPLE = [
    { id: 'fitter', who: 17, name: 'Wren Baptiste', say: 'Boiler fitter at the cannery. Came with a pocket of scrap and a flare.', has: [['scrap', 3], ['flare', 1]] },
    { id: 'nurse', who: 26, name: 'Graziella Moss', say: 'District nurse, retired twice. Came with bandages.', has: [['bandage', 2], ['cloth', 2]] },
    { id: 'nights', who: 57, name: 'Ines Kovač', say: 'Worked nights at the ferry terminal. Came with the terminal’s pistol and six rounds.', has: [['pistol', 1]], mag: 6 },
    { id: 'clerk', who: 44, name: 'Theo Marchetti', say: 'Arrived on the last ferry for a job that no longer exists. Came with lunch.', has: [['ration', 3], ['spirits', 1]] },
  ];
  const SKIES = ['overcast', 'hazy', 'smoke', 'overcast'];
  const seedOf = (text) => { const n = Math.floor(Math.abs(Number(String(text).replace(/[^\d]/g, '')))) || 0; return n >= 1 && n <= 999999 ? n : 1 + Math.floor(Math.random() * 999998); };

  function start() {
    const doc = root.document, $ = (id) => doc.getElementById(id), I = root.OzoneIsland, C = root.OzoneCity, CZ = root.OzoneCitizens, R = root.DeadfallRules, T = root.DeadfallStory, W = root.DeadfallWorld, Play = root.DeadfallPlay;
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const keep = { get(k, d) { try { return JSON.parse(root.localStorage.getItem('deadfall.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { root.localStorage.setItem('deadfall.' + k, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
    let busy = false;
    if (root.navigator.serviceWorker && root.location.protocol.startsWith('http')) { root.navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}); const had = !!root.navigator.serviceWorker.controller; let done = false; root.navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done && !busy) { done = true; root.location.reload(); } }); }
    if (root.OzoneSky) for (const c of doc.querySelectorAll('canvas.sky')) root.OzoneSky.run(c, { until: () => busy && c.id === 'back' });
    if (!I || !C || !root.IslandFlight || !doc.createElement('canvas').getContext('webgl2')) { $('splashNote').textContent = 'Deadfall needs WebGL2, which this browser does not offer.'; return; }
    $('version').textContent = root.OZONE_VERSION || ''; const pickd = { who: 'fitter', hard: 'normal', seed: seedOf(''), ...keep.get('pick', {}) };

    /* the island, laid out in the background while one reads (islandworker.js); a seed that leaves no town gives way to the next */
    const lay = (p) => new Promise((ok, no) => { let w = null; const here = () => { try { ok({ p, g: I.generate(p) }); } catch (e) { no(e); } }; try { w = new root.Worker('islandworker.js'); w.onmessage = (e) => { w.terminate(); ok({ p, g: e.data }); }; w.onerror = (e) => { e.preventDefault(); w.terminate(); here(); }; w.postMessage(p); } catch (e) { here(); } });
    const SHORES = ['atlantic', 'barrier', 'spits', 'cobble', 'macrotidal'], island = (seed, tries = 5, shore = false) => lay(W.params(I, C, seed, shore ? root.OzoneCoast.drawn(seed, SHORES) : null)).then((q) => (W.real(q.g) || tries <= 0 ? { ...q, seed, shore } : island(seed % 999983 + 7, tries - 1, shore)));
    let laid = null; function layOut() { const seed = pickd.seed, shore = !!pickd.shore; if (laid && laid.seed === seed && laid.shore === shore) return laid.q; const q = island(seed, 5, shore); laid = { seed, shore, q }; $('note').textContent = 'Charting island ' + seed + '…'; q.then((v) => { if (!busy && laid && laid.seed === seed) $('note').textContent = 'Island ' + seed + (v.seed !== seed ? ' had no town on it; this is ' + v.seed + '.' : ' is charted.') + ' The same number is always the same island.'; }, () => { laid = null; }); return q; }

    /* the lobby */
    $('tag').textContent = T.TAG; for (const t of T.BACKSTORY) $('tale').append(el('p', '', t));
    for (const f in T.FACTIONS) { const F = T.FACTIONS[f], p = el('p'), i = el('i'); i.style.background = F.colour; p.append(i, el('b', '', F.name), doc.createTextNode(' ' + F.say)); $('others').append(p); }
    function cards(box, list, key, say, paint) {
      const set = (id, focus) => { pickd[key] = id; keep.set('pick', pickd); for (const b of box.children) { const on = b.dataset.id === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); } const q = list.find((v) => v.id === id); say.replaceChildren(el('b', '', q.name), doc.createTextNode(' ' + q.say)); };
      for (const q of list) { const b = el('button', 'card'); b.type = 'button'; b.dataset.id = q.id; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', q.name); paint(b, q); b.onclick = () => set(q.id); box.append(b); }
      box.onkeydown = (e) => { const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!dir) return; e.preventDefault(); const i = list.findIndex((q) => q.id === pickd[key]); set(list[(i + dir + list.length) % list.length].id, true); };
      set(list.some((q) => q.id === pickd[key]) ? pickd[key] : list[0].id);
    }
    cards($('people'), PEOPLE, 'who', $('whoSay'), (b, q) => { const c = el('canvas'); c.width = c.height = 144; b.append(c); try { CZ.face(c, q.who); } catch (e) { /* no face */ } b.append(el('span', '', q.name.split(' ')[0])); });
    cards($('hard'), Object.entries(R.HARD).map(([id, H]) => ({ id, name: H.name, say: id === 'easy' ? 'Fewer of them, more left behind, and the score counts for less.' : id === 'hard' ? 'More of them, they hit harder, less is left. The score counts for half as much again.' : 'As Ostrander logs it.' })), 'hard', $('hardSay'), (b, q) => b.append(el('span', '', q.name)));
    const seed = $('seed'); seed.value = pickd.seed; seed.onchange = () => { pickd.seed = seedOf(seed.value); seed.value = pickd.seed; keep.set('pick', pickd); layOut(); }; $('roll').onclick = () => { seed.value = ''; seed.onchange(); };
    { const c = $('shore'); c.checked = !!pickd.shore; c.onchange = () => { pickd.shore = c.checked; keep.set('pick', pickd); layOut(); }; }
    const buttons = [$('go'), $('resume')];
    function lobby(on) {
      $('lobby').hidden = !on; busy = !on; if (!on) return; for (const b of buttons) b.disabled = false; const last = keep.get('save', null), best = keep.get('best', 0); $('resume').hidden = !last; $('go').classList.toggle('second', !!last); $('go').textContent = last ? 'New game' : 'Go ashore'; delete $('go').dataset.sure;
      if (last) $('resume').replaceChildren(el('b', '', 'Continue'), el('span', '', 'Day ' + last.head.day + ' · ' + last.head.title + ' · ' + (last.head.score || 0).toLocaleString('en-US') + ' points')); $('best').textContent = best ? 'Best ' + best.toLocaleString('en-US') : ''; layOut();
    }
    async function begins(b, game) {
      if (b.disabled) return; for (const q of buttons) q.disabled = true; busy = true; $('note').textContent = 'Charting the island…';
      try {
        let q = await (game ? island(game.seed, 0, !!game.shore) : layOut()); await root.OzoneNursery; let plan = Play.ready({ g: q.g, seed: q.seed }); for (let i = 0; !plan && !game && i < 4; i++) { q = await island(q.seed % 999983 + 13, 5, !!q.shore); plan = Play.ready({ g: q.g, seed: q.seed }); } if (!plan) throw Error('there is no town on it.');
        $('note').textContent = 'Going ashore…'; await new Promise((ok) => root.requestAnimationFrame(() => setTimeout(ok, 30))); enter({ ...q, plan, game }); $('lobby').hidden = true; laid = null;
      } catch (e) { console.error(e); laid = null; lobby(true); $('note').textContent = 'That island would not open: ' + e.message + ' Press to try again.'; }
    }
    $('go').onclick = () => { const b = $('go'); if (keep.get('save', null) && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Give up the saved game?'; return; } begins(b); };
    $('resume').onclick = () => { const g = keep.get('save', null); if (g) begins($('resume'), g); };

    function enter({ p, g, seed: sd, shore, plan, game }) {
      const me = PEOPLE.find((q) => q.id === (game ? game.who : pickd.who)) || PEOPLE[0], G = game ? game.G : R.newGame({ hard: pickd.hard });
      if (!game) { for (const [id, n] of me.has) R.add(G, id, n); if (me.mag != null) { G.mags.pistol = me.mag; } }
      const picture = root.DeadfallMap.picture(g, doc), run = Play.create({ root, g, plan, G, me, keep, picture, quest: game && game.quest, at: game && game.at, seed: sd, shore: !!shore, sky: SKIES[sd % SKIES.length] });
      root.IslandFlight.open(g, picture, p, null, null, run.hooks);
      const d = [...doc.querySelectorAll('dialog')].find((q) => q.travel); if (!d) throw Error('no picture.');
      root.Deadfall.game = { run, d, g, p, plan, G }; run.attach(d); // for the console and the browser checks
      d.addEventListener('close', () => { run.hooks.frame = run.hooks.chart = run.hooks.key = run.hooks.menu = null; root.Deadfall.game = null; lobby(true); });
    }

    lobby(true); $('lobby').hidden = true;
    setTimeout(async () => { for (const f of ['library/people.bin', 'library/cars.bin', 'library/cars.jpg', 'library/cars_m.jpg', 'vehicles/raptor_4x4_mobile.glb']) try { await (await root.fetch(f, { priority: 'low' })).blob(); } catch (e) { return; } }, 1200);
    const shut = () => { $('splash').classList.add('gone'); if (!busy) $('lobby').hidden = false; setTimeout(() => $('splash')?.remove(), 600); };
    $('splash').onclick = shut; setTimeout(() => $('splash')?.classList.contains('gone') || shut(), 2600);
  }
  return { PEOPLE, SKIES, seedOf, start };
});
