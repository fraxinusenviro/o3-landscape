/* PIGEON CITY — THE MISSIONS, PLAYED: who offers what, which step one is at, where that is, what one carries and what one knows. Pure
 * (no DOM, no GL): story.js says what there is, world.js where it is, play.js shows it. Tested in test/pigeonstory.test.js.
 *
 *   PigeonQuest.things(S, cross)                → the places the story needs, for world.js lay()
 *   PigeonQuest.jobs(S, W, L, D, seed)          → { people, missions, things } odd jobs for a random city
 *   const Q = PigeonQuest.create({ S, W, L, people, missions, emit, state, valves })
 *   Q.tick(dt, me)      me: { x, z, up (m above the ground), mode: 'walk'|'drive'|'fly', yaw, speed }
 *   Q.talk(who)         → a conversation as citypeople.js makes one    Q.mark(who) → 'main' | 'side' | 'back' | 'know' | ''
 *   Q.act(me)           → { label, x, z, run() } what can be done here, or null
 *   Q.goal(id)          → where the mission leads now: { x, z, r, area, follow, text, hint } or null (nowhere in particular)
 *   Q.lead()            → with nothing taken up: the quarter to look for the next one in
 *   Q.state             what is saved (JSON): Q takes it back as `state`
 * emit(type, data): 'start', 'step', 'done', 'card', 'ask', 'thing', 'clue', 'site', 'heat', 'flock', 'goose', 'rally', 'act', 'open', 'note', 'end', 'lost'. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonQuest = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  /* What the guides say between times (story.js PEOPLE without `side`): plainly. The others have ACK. */
  const PLAIN = { yes: { polite: 'Thank you. Please be careful.', chatty: 'Great. Come and find me when it’s done.', gruff: 'Good. Come and tell me what you find.', eccentric: 'Good. Keep your eyes open, and tell me what you see.' }, ok: { polite: 'Until next time.', chatty: 'Take care out there.', gruff: 'Good. On you go.', eccentric: 'Be careful out there. I mean it.' }, no: { polite: 'Of course. I shall be here.', chatty: 'No rush. I’m not going anywhere.', gruff: 'Suit yourself. I’ll be here.', eccentric: 'That’s all right. Come back when you’re ready.' }, busy: { polite: 'One thing at a time, I think.', chatty: 'You’ve already got something on the go.', gruff: 'You’ve a job to finish first.', eccentric: 'You’re in the middle of something already.' } };
  const ACK = { yes: { polite: 'Thank you. Do take care.', chatty: 'Brilliant! Off you go, quick, before I think of something else!', gruff: 'Right. Off you go, then.', eccentric: 'Splendid. They will already have noticed.', unhinged: 'GO! And DON’T LOOK NATURAL!' }, ok: { polite: 'Until next time.', chatty: 'Mind how you go!', gruff: 'Good. Go on.', eccentric: 'It was ever thus. Tuesday, mostly.', unhinged: 'You were NEVER HERE! Neither was I!' }, no: { polite: 'Of course. I shall be here.', chatty: 'No rush! Well. Some rush.', gruff: 'Suit yourself. I’m not going anywhere.', eccentric: 'Then it has not happened yet.', unhinged: 'THEY said you’d say that!' }, busy: { polite: 'One thing at a time, I think.', chatty: 'How’s it going? No, don’t tell me, tell me when it’s done!', gruff: 'Still here? It won’t do itself.', eccentric: 'You are in the middle of it. I can see the edges.', unhinged: 'WHY are you HERE and not THERE!' } };

  /** The places the story needs, with where to seek them: [id, x, z, { r, kind … }]. A name@mission is where someone waits then. */
  function things(S, cross) {
    const out = []; for (const [id, p] of Object.entries(S.PLACES)) out.push([id, p[0], p[1], p[2]]);
    if (cross) out.push(['monument', cross.x, cross.z, { r: 2.6, kind: 'monument' }]);
    for (const [id, p] of Object.entries(S.PEOPLE)) out.push(['@' + id, p.at[0], p.at[1]]); for (const m of S.MISSIONS) if (m.move) out.push(['@' + m.by + '@' + m.id, m.move[0], m.move[1]]); return out;
  }
  /** Odd jobs for a city nobody has been to: some dozen who want something, about the middle of town. */
  function jobs(S, g, D, seed, W) {
    const rnd = W.seeded(seed * 53 + 11), pick = (L) => L[Math.floor(rnd() * L.length) % L.length], streets = g.roads.filter((r) => r.city && !r.bridge && r.line.length > 1), c = g.centres[0] || { x: 0, z: 0 }, people = {}, missions = [], out = [], names = S.JOBNAMES.slice(), used = [];
    const somewhere = (x, z, lo, hi) => { let best = null; for (let i = 0; i < 90; i++) { const p = pick(pick(streets).line), d = Math.hypot(p[0] - x, p[1] - z); best = best || p; if (d > lo && d < hi && Math.hypot(p[0] - c.x, p[1] - c.z) < 1300 && !used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) < 90)) { best = p; break; } } used.push(best); return best; };
    for (let i = 0; i < 12; i++) {
      const id = 'job' + i, J = S.JOBS[i % S.JOBS.length], [x, z] = somewhere(c.x, c.z, i < 2 ? 20 : 60, i < 2 ? 190 : 900), [u, v] = somewhere(x, z, 180, 620), d = W.districtAt(D, u, v), q = g.roads.reduce((b, r) => { const m = r.line[r.line.length >> 1], l = Math.hypot(m[0] - u, m[1] - v); return r.city && l < b.l ? { l, r } : b; }, { l: 1e9 }), place = (q.r ? q.r.name : 'town') + (d ? ', ' + d.name : ''), fill = (s) => s.replace('{place}', place);
      const name = names.splice(Math.floor(rnd() * names.length), 1)[0], tone = pick(['polite', 'chatty', 'gruff', 'eccentric', 'unhinged', 'unhinged']);
      people[id] = { name, trade: 'has a small problem', tone, cast: 1 + Math.floor(rnd() * 56), at: [x, z], side: true, idle: ['Lovely. Well. Strange. But lovely.', 'You did me a favour. I’m trying to forget what it was.'] };
      missions.push({ id, side: true, title: J.title, by: id, needs: [], brief: fill(J.say[i % J.say.length]), offer: { a: { say: fill(J.say[Math.floor(i / S.JOBS.length) % J.say.length]), picks: [['I’m on it', '!yes'], ['Another time', '!no']] } }, steps: J.steps.map((s) => ({ ...s, text: fill(s.text), at: s.at === '*' ? id + 'to' : s.at === 'site' ? 'site:~' + id + 'to' : s.at, item: s.item === '?' ? pick(['porcelain', 'stone', 'glasseye', 'dentures', 'spoon', 'warmegg']) : s.item })), points: J.points, thanks: J.thanks, next: '' });
      out.push(['@' + id, x, z], [id + 'to', u, v]);
    }
    return { people, missions, things: out };
  }

  const fresh = () => ({ v: 1, act: 1, active: {}, done: {}, track: '', bag: { key: 1, snapshot: 1 }, took: {}, clues: [], sites: {}, signs: {}, read: {}, known: {}, vars: { mayhem: 0, suspicion: 0, resonance: 0 }, open: {}, cycle: 0, ends: [], ending: '', points: 0, t: 0, met: {} });

  function create({ S, W, L, people = S.PEOPLE, missions = S.MISSIONS, emit = () => {}, state = null, valves = () => [], story = true }) {
    const s = Object.assign(fresh(), state ? JSON.parse(JSON.stringify(state)) : {}), M = new Map(missions.map((m) => [m.id, m])), at = L.at, sites = new Map(L.sites.map((q) => [q.id, q]));
    s.vars = { mayhem: 0, suspicion: 0, resonance: 0, ...s.vars }; for (const id of Object.keys(s.active)) if (!M.has(id) || !M.get(id).steps[s.active[id].i]) delete s.active[id];
    const step = (id) => { const a = s.active[id]; return a ? M.get(id).steps[a.i] : null }, have = (k) => s.bag[k] || 0;
    const offered = (m) => !s.active[m.id] && !s.done[m.id] && m.needs.every((n) => s.done[n]) && !(s.ending && !m.side), offers = () => missions.filter(offered), actives = () => Object.keys(s.active).map((id) => M.get(id));
    /** Where someone is: where their mission wants them, else at home. */
    function whereIs(who) { const m = missions.find((q) => q.by === who && q.move && (offered(q) || s.active[q.id])); return at['@' + who + (m ? '@' + m.id : '')] || at['@' + who] || null; }
    function placeOf(ref, m) {
      if (!ref) return null; if (at[ref]) return at[ref]; if (sites.has(ref)) return sites.get(ref);
      if (ref.startsWith('site:')) { const k = ref.slice(5), by = k[0] === '~' ? at[k.slice(1)] : whereIs(m.by); let best = null, far = Infinity; for (const q of L.sites) { if (k[0] === '~' ? q.tier !== 3 && q.tier !== 4 : q.kind !== k) continue; const d = by ? Math.hypot(q.x - by.x, q.z - by.z) : 0; if (d < far) { far = d; best = q; } } return best || L.sites[0] || null; }
      return null;
    }
    const crossOf = (q) => at.witness || { x: sites.get(q.cross[1]).x, z: sites.get(q.cross[0]).z, r: 6 };
    let me = { x: 0, z: 0, mode: 'walk', yaw: 0, up: 0, speed: 0 };
    const nearest = (list) => { let best = null, far = Infinity; for (const q of list) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < far) { far = d; best = q; } } return best; };
    /** Where the mission's step is. area: only about there, r across. */
    function goal(id) {
      const m = M.get(id), q = step(id); if (!q) return null; const o = { id, text: q.text, hint: q.hint || q.clue || '', kind: q.do, back: q.do === 'talk' && s.active[id].i === m.steps.length - 1 };
      if (q.do === 'talk') { const p = whereIs(q.who); return p ? { ...o, x: p.x, z: p.z, r: 3, who: q.who } : o; }
      if (q.do === 'snap') { const n = Object.keys(s.signs).length, p = nearest(L.sites.filter((v) => v.symbol && v.tier <= 5 && !s.signs[v.symbol])); return { ...o, text: q.text + ' (' + n + ' of ' + q.n + ')', ...(p ? { x: p.x, z: p.z, r: 45, area: true } : {}) }; }
      if (q.do === 'take' && !q.at) { const n = have(q.item), p = nearest(L.items.filter((v) => v.id === q.item && !s.took[v.k])); return { ...o, text: q.text + ' (' + Math.min(n, q.n) + ' of ' + q.n + ')', ...(p ? { x: p.x, z: p.z, r: 30, area: true } : {}) }; }
      if (q.do === 'seek') return o; if (q.do === 'follow') { const p = placeOf(q.to, m); return { ...o, follow: { x: p.x, z: p.z } }; }
      const p = placeOf(q.at, m); return p ? { ...o, x: p.x, z: p.z, r: q.r || p.r || 3, place: p, ...spot(q, p) } : o;
    }
    /** How near is near enough, exactly: r, and `exact` where it is worth a ring on the ground (it is small, or it matters where one stands). */
    function spot(q, p) {
      if (q.do === 'look') return { r: (p.r || 3) + 3, exact: !!p.kind }; if (q.do === 'take') return { r: 4 }; if (q.do === 'end') return { r: p.r + 4, exact: true }; if (q.do === 'go') return { exact: q.r <= 14 };
      if (q.do === 'puzzle') return q.kind === 'order' ? { r: 2.6, valves: valves(p) } : { r: SPOT[q.kind] || (q.kind === 'round' ? p.r + 3 : q.kind === 'choose' ? p.r + 1 : p.r), exact: true }; return {};
    }
    /** With no main mission taken up, whoever has the next one: about where they are, not where. */
    function lead() {
      if (Object.keys(s.active).some((id) => !M.get(id).side)) return null; const L2 = offers().filter((m) => !m.side), m = L2.length > 1 ? L2.map((q) => ({ q, p: whereIs(q.by) })).filter((v) => v.p).sort((a, b) => Math.hypot(a.p.x - me.x, a.p.z - me.z) - Math.hypot(b.p.x - me.x, b.p.z - me.z))[0]?.q : L2[0]; if (!m) return null;
      const p = whereIs(m.by); if (!p) return null; const a = (m.id.length * 1.7 + m.title.length) % TAU, d = Math.hypot(p.x - me.x, p.z - me.z), found = d < 65; return { id: m.id, who: m.by, x: found ? p.x : p.x + Math.cos(a) * 45, z: found ? p.z : p.z + Math.sin(a) * 45, r: found ? 3 : 90, area: !found, kind: 'lead', text: s.hint || m.lead || m.brief, first: people[m.by].name };
    }
    function mark(who) {
      let best = ''; for (const m of actives()) { const q = step(m.id); if (q.do === 'talk' && q.who === who) best = s.active[m.id].i === m.steps.length - 1 ? 'back' : m.side ? 'side' : 'main'; } if (best) return best;
      const L2 = offers().filter((m) => m.by === who); return L2.some((m) => !m.side) ? 'main' : L2.length ? 'side' : s.met[who] ? '' : 'know';
    }

    /* what one carries and knows */
    function give(k, n = 1, quiet) { const T = S.THINGS[k]; if (!T) return; if (k === 'loaf') { s.bag.crumb = have('crumb') + 5 * n; } s.bag[k] = have(k) + n; let say = T.say, title = T.name; if (S.PAPERS[k]) { const i = s.read[k] || 0, p = S.PAPERS[k][i % S.PAPERS[k].length]; s.read[k] = i + 1; title = p[0]; say = p[1]; } emit('thing', { id: k, n, name: T.name, title, say, kind: T.kind, form: T.form, o: T.o, quiet: !!quiet, points: S.WORTH[T.kind] || 20 }); }
    const take = (k, n = 1) => { if (have(k) < n) return false; s.bag[k] -= n; if (!s.bag[k]) delete s.bag[k]; return true; };
    function learn(c) { if (!S.CLUES[c] || s.clues.includes(c)) return; s.clues.push(c); emit('clue', { id: c, title: S.CLUES[c][0], text: S.CLUES[c][1] }); }
    const vary = (k, by) => { s.vars[k] = clamp((s.vars[k] || 0) + by, 0, 100); };

    /* the missions */
    function start(id) { const m = M.get(id); if (!m || !offered(m)) return false; s.active[id] = { i: 0 }; s.hint = ''; if (!m.side || !s.track) s.track = id; emit('start', { id, title: m.title, brief: m.brief, side: !!m.side, text: m.steps[0].text }); enterStep(id); return true; }
    function enterStep(id) { const a = s.active[id], q = step(id); a.n = 0; a.p = {}; if (q.clock) a.clock = q.clock; emit('step', { id, title: M.get(id).title, text: q.text, clue: q.clue || q.hint || '', do: q.do, side: !!M.get(id).side }); }
    function advance(id, card) {
      const m = M.get(id), a = s.active[id], q = step(id); if (!q) return; if (q.pays) for (const [k, n] of Object.entries(q.pays)) take(k, n); if (q.do === 'look' || q.do === 'puzzle' || q.do === 'seek') { if (q.item) give(q.item, 1, true); if (q.do === 'puzzle') give('fragment', 1, true); }
      const c = card || q.card; if (c) emit('card', { title: c[0], text: c[1], id, photo: card ? '' : q.photo || '' }); if (q.heat) { vary('suspicion', q.heat); const p = placeOf(q.at, m); emit('heat', { x: p.x, z: p.z, k: q.heat, site: p.id }); } if (q.flock) { const p = placeOf(q.at, m); emit('flock', { x: p.x, z: p.z, n: q.flock }); } if (q.rally) { const p = placeOf(q.at, m); emit('rally', { x: p.x, z: p.z, site: p.id }); } if (q.goose) emit('goose', placeOf(q.at, m));
      a.i++; if (a.i < m.steps.length) enterStep(id); else finish(id);
    }
    function finish(id) {
      const m = M.get(id); delete s.active[id]; s.done[id] = 1; for (const k of m.gives || []) give(k, 1, true); for (const c of m.clues || []) learn(c); vary('resonance', m.res || 1); if (m.sus) vary('suspicion', m.sus); if (m.unlock) { s.open[m.unlock] = 1; emit('open', { id: m.unlock }); }
      s.points += m.points || (m.act ? 1000 + m.act * 500 : 800); const more = offers().filter((q) => !q.side); s.hint = m.side ? s.hint : m.next || (more.length > 1 ? 'Seven places, in any order. ' + more.length + ' to go.' : more[0] ? more[0].lead || 'Find ' + people[more[0].by].name + '.' : '');
      if (s.track === id) s.track = Object.keys(s.active).find((k) => !M.get(k).side) || Object.keys(s.active)[0] || ''; emit('done', { id, title: m.title, side: !!m.side, points: m.points || (m.act ? 1000 + m.act * 500 : 800), next: m.side ? m.thanks || '' : s.hint });
      const act = Math.max(1, ...missions.filter((q) => q.act && (s.done[q.id] || offered(q))).map((q) => q.act)); if (act > s.act) { s.act = act; emit('act', { act, name: S.ACTS[act] }); }
    }
    function drop(id) { const m = M.get(id); if (!s.active[id] || !m.side) return false; delete s.active[id]; if (s.track === id) s.track = Object.keys(s.active)[0] || ''; return true; }

    /* what can be done where one stands */
    function act(m0) {
      if (m0) me = m0; if (me.mode !== 'walk') return null; let best = null, far = Infinity; const put = (label, x, z, r, run, rank = 0) => { const d = Math.hypot(x - me.x, z - me.z); if (d < r && d - rank < far) { far = d - rank; best = { label, x, z, run }; } };
      for (const m of actives()) {
        const q = step(m.id), id = m.id; if (!q) continue; if (q.do === 'look') { const p = placeOf(q.at, m); if (p) put(q.verb, p.x, p.z, (p.r || 3) + 3, () => { if (q.pays) for (const [k, n] of Object.entries(q.pays)) if (have(k) < n) { emit('note', { text: k === 'crumb' ? 'You have no crumbs. Dorotea bakes; loaves turn up all over town.' : 'You need ' + n + ' × ' + S.THINGS[k].name.toLowerCase() + '.' }); return; } advance(id); }, 20); }
        else if (q.do === 'take' && q.at) { const p = placeOf(q.at, m); if (p) put('Pick it up', p.x, p.z, 4, () => { give(q.item, 1); advance(id); }, 20); }
        else if (q.do === 'seek') { const p = crossOf(q); put('Look closer', p.x, p.z, (p.r || 3) + 5, () => advance(id), 20); }
        else if (q.do === 'end') { const p = placeOf(q.at, m); put(q.verb, p.x, p.z, p.r + 4, () => emit('end', { picks: endings() }), 20); }
        else if (q.do === 'puzzle' && q.kind === 'choose') { const p = placeOf(q.at, m); put(q.verb, p.x, p.z, p.r + 1, () => emit('ask', { title: M.get(id).title, text: q.ask, picks: q.picks, pick(i) { if (i === q.right) advance(id); else { vary('suspicion', 3); emit('note', { text: q.wrong, long: true }); } } }), 20); }
        else if (q.do === 'puzzle' && q.kind === 'order') { const p = placeOf(q.at, m); valves(p).forEach(([x, z], i) => put('Turn the ' + q.names[i] + ' valve', x, z, 2.6, () => { const P = s.active[id].p, seq = P.seq || (P.seq = []); if (seq.includes(i)) { emit('note', { text: 'It is already open.' }); return; } seq.push(i); if (seq.some((v, k) => v !== q.order[k])) { P.seq = []; emit('note', { text: 'The pool fills again, with what sounds a good deal like laughter.' }); } else if (seq.length === q.order.length) advance(id); else emit('note', { text: 'Somewhere below, water begins to leave. It is in no hurry.' }); }, 30)); }
      }
      for (const q of L.sites) if (q.symbol || q.kind) { const seen = s.sites[q.id], snap = q.symbol && !s.signs[q.symbol] && q.tier <= 5; if (seen && !snap) continue; put(snap ? 'Photograph the sign' : 'Look closer', q.x, q.z, q.r + 2, () => look(q)); }
      return best;
    }
    function look(q) {
      const first = !s.sites[q.id], sign = q.symbol && !s.signs[q.symbol] && q.tier <= 5; s.sites[q.id] = 1; if (sign) s.signs[q.symbol] = 1; if (first) vary('resonance', [0, .4, .8, 1.4, 2, 3, 4][q.tier] || .4);
      const n = Object.keys(s.sites).length - 1; emit('site', { site: q, first, sign: sign ? q.symbol : '', signs: Object.keys(s.signs).length, text: S.LORE[(n * 5 + q.tier) % S.LORE.length], points: [0, 60, 120, 220, 400, 600, 900][q.tier] });
      for (const id of Object.keys(s.active)) { const v = step(id); if (v && v.do === 'snap' && Object.keys(s.signs).length >= v.n) advance(id); }
    }
    /** What is lying within reach. */
    function reach(r = 1.7) { for (const q of L.items) if (!s.took[q.k] && Math.abs(q.x - me.x) < r && Math.abs(q.z - me.z) < r) return fetch(q); return null; }
    /** It is picked up: by oneself, or by a pet that brings it. */
    function fetch(q) { if (s.took[q.k]) return null; s.took[q.k] = 1; give(q.id, 1); for (const id of Object.keys(s.active)) { const v = step(id); if (v && v.do === 'take' && !v.at && v.item === q.id && have(q.id) >= v.n) advance(id); } return q; }
    /** Something was struck, with one's own vehicle or not. */
    function hit(kind, by) { for (const id of Object.keys(s.active)) { const q = step(id); if (q && q.do === 'hit' && by === 'drive' && (kind === q.kind || q.kind === 'car' && (kind === 'bus' || kind === 'tram'))) { s.active[id].n = (s.active[id].n || 0) + 1; if (s.active[id].n >= q.n) advance(id); } } }

    /* the seven troubles: each looks at where one is and what one does. → { say, done (0..1) } */
    const AIM = .07, HOLD = 1.3, SPOT = { aim: 7.5, between: 1.9 };
    const PUZZLES = {
      // The nearest of those still to be found is the one looked at; it stays so until another is plainly nearer (two of them stand only a few
      // degrees apart). What has been held fades when one looks away, and is not lost: a hand is not a tripod.
      aim(q, P, p, dt) {
        P.hit = P.hit || {}; P.held = P.held || {}; const left = q.targets.filter((k) => !P.hit[k]), look = me.look ?? me.yaw, name = (k) => ({ crown: 'the Crown', wing: 'the Wing', nest: 'the island' }[k] || k);
        if (Math.hypot(me.x - p.x, me.z - p.z) > SPOT.aim || me.mode !== 'walk') { P.on = null; return { say: me.mode === 'walk' ? 'Stand in the ring, under the dome.' : 'Go on foot, and stand in the ring under the dome.', done: 0, n: 3 - left.length }; }
        const list = q.targets.map((k) => { const t = placeOf(k), b = W.bearing(me.x, me.z, t.x, t.z); return { k, name: name(k), a: b.a, deg: b.deg, off: turn(b.a - look), hit: !!P.hit[k] }; }), open = list.filter((t) => !t.hit).sort((a, b) => Math.abs(a.off) - Math.abs(b.off)); let on = open[0] || null; const was = open.find((t) => t.k === P.on); if (was && on !== was && Math.abs(was.off) - Math.abs(on.off) < .012) on = was; const to = on; if (on && Math.abs(on.off) > (on.k === P.on ? AIM * 1.35 : AIM)) on = null; P.on = on ? on.k : null;
        for (const k of left) P.held[k] = Math.max(0, Math.min(HOLD + .01, (P.held[k] || 0) + (on && on.k === k ? dt : -dt * .6)));
        if (on && P.held[on.k] > HOLD) { P.hit[on.k] = 1; P.on = null; on.hit = true; if (left.length === 1) return true; emit('note', { text: ['One. Something under the floor has noticed.', 'Two. The dome turns by the width of a hair.'][3 - left.length] || 'It takes.' }); }
        return { say: 'Look to: ' + open.filter((t) => !t.hit).map((t) => t.name + ' ' + String(t.deg).padStart(3, '0') + '°').join(' · '), done: on && !on.hit ? P.held[on.k] / HOLD : 0, aim: { look, list, on: P.on, to: to && !to.hit ? to : null } };
      },
      round(q, P, p, dt) { const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, -dz); if (d > p.r + 3 || me.mode !== 'walk') { P.a = null; P.sum = 0; return { say: 'Stay in the ring, close to the stair.', done: 0 }; } if (P.a == null) { P.a = a; P.sum = 0; P.still = 0; } const da = turn(a - P.a); P.a = a; if (Math.abs(da) < .0015) P.still += dt; else P.still = 0; if (da > .002) P.back = (P.back || 0) + da; else if (da < 0) { P.sum -= da; P.back = Math.max(0, (P.back || 0) + da); } if (P.back > .5 || P.still > 3) { if (P.sum > 1.5) emit('note', { text: P.back > .5 ? 'You turned. The stair has stopped counting.' : 'You stopped. The stair has stopped too.' }); P.sum = 0; P.back = 0; P.still = 0; } if (P.sum >= q.turns * TAU) return true; return { say: 'Against the clock: ' + (P.sum / TAU).toFixed(1) + ' of ' + q.turns, done: P.sum / TAU / q.turns }; },
      between(q, P, p, dt) { const d = Math.hypot(me.x - p.x, me.z - p.z), a = (p.yaw || 0), off = Math.min(Math.abs(turn(me.yaw - a)), Math.abs(turn(me.yaw - a - Math.PI))); if (d > SPOT.between || me.mode !== 'walk') { P.t = 0; return { say: 'Stand in the ring, on the plate in the middle.', done: 0 }; } if (off > .3 || Math.abs(me.speed) > .35) { P.t = 0; return { say: off > .3 ? 'You are looking at one of them.' : 'Stand still.', done: 0 }; } P.t = (P.t || 0) + dt; return P.t > 3 ? true : { say: 'Do not choose.', done: P.t / 3 }; },
      land(q, P, p) { const d = Math.hypot(me.x - p.x, me.z - p.z); if (me.mode === 'fly' && me.up > q.from && d < 260) P.high = 1; if (P.high && me.mode === 'drive') P.high = 0; if (P.high && me.mode === 'walk' && d < p.r && me.up < 3) return true; if (P.high && me.mode === 'walk' && d > p.r + 6) P.high = 0; return { say: P.high ? 'Now come down into the cage, and walk.' : 'Fly, and rise ' + q.from + ' m above it.', done: P.high ? .6 : me.mode === 'fly' ? clamp(me.up / q.from, 0, 1) * .5 : 0 }; },
    };
    let told = null;
    function tick(dt, m0) {
      if (m0) me = m0; s.t += dt; told = null; s.vars.suspicion = Math.max(0, s.vars.suspicion - dt * .035); s.vars.mayhem = Math.max(0, s.vars.mayhem - dt * .12);
      for (const id of Object.keys(s.active)) {
        const m = M.get(id), q = step(id), a = s.active[id]; if (!q) continue;
        if (a.clock != null) { a.clock -= dt; if (a.clock <= 0) { delete s.active[id]; if (s.track === id) s.track = Object.keys(s.active)[0] || ''; emit('lost', { id, title: m.title, text: 'Cold. Whoever asked is still there, and still asking.' }); continue; } }
        if (q.do === 'go') { const p = placeOf(q.at, m); if (p && Math.hypot(p.x - me.x, p.z - me.z) < q.r && me.up < 14) advance(id); }
        else if (q.do === 'follow') { const p = placeOf(q.to, m); if (Math.hypot(p.x - me.x, p.z - me.z) < 13 && me.up < 14) advance(id); }
        else if (q.do === 'snap' && Object.keys(s.signs).length >= q.n) advance(id); else if (q.do === 'take' && !q.at && have(q.item) >= q.n) advance(id);
        else if (q.do === 'puzzle' && PUZZLES[q.kind]) { const p = placeOf(q.at, m); if (Math.hypot(p.x - me.x, p.z - me.z) > 300) continue; const r = PUZZLES[q.kind](q, a.p || (a.p = {}), p, dt); if (r === true) advance(id); else if (Math.hypot(p.x - me.x, p.z - me.z) < 60) told = { id, ...r }; }
      }
      if (me.mode === 'walk' && me.up < 2) reach();
    }

    /* the talks */
    function talk(who) {
      const P = people[who], C = { person: null, line: '', choices: [], over: false, brief: false, choose }, ack = (k) => (P.side ? ACK : PLAIN)[k][P.tone] || (P.side ? ACK : PLAIN)[k].polite; let T = null, m = null, kind = '', idle = 0; const known = s.met[who]; s.met[who] = (known || 0) + 1;
      const end = (line) => { C.line = line; C.photo = null; C.choices = []; C.over = true; }, show = (k) => { const n = T[k]; C.line = n.say; C.photo = n.photo || C.photo || null; C.choices = n.picks.map(([label, next]) => ({ id: next === '!no' || next === '' ? 'bye' : next[0] === '!' ? 'kind' : 'on', label, next })); };
      const say = () => { C.line = P.idle[(s.met[who] + idle++) % P.idle.length]; C.choices = idle > P.idle.length ? [] : [{ id: 'on', label: 'Go on', next: '+' }, { id: 'bye', label: 'Goodbye', next: '' }]; if (!C.choices.length) C.over = true; };
      function open() {
        m = actives().find((q) => { const v = step(q.id); return v.do === 'talk' && v.who === who; }); if (m) { kind = 'step'; T = step(m.id).say; C.photo = step(m.id).show || null; show('a'); return; }
        m = offers().find((q) => q.by === who && !q.side) || offers().find((q) => q.by === who); if (m) { kind = 'offer'; T = m.offer; show('a'); if (P.again && s.cycle && m.id === missions[0].id) C.line = P.again + ' ' + C.line; return; }
        m = actives().find((q) => q.by === who); if (m) { C.line = ack('busy') + ' ' + step(m.id).text + '.'; C.choices = [{ id: 'on', label: 'Anything else?', next: '+' }, { id: 'bye', label: 'On my way', next: '' }]; return; } say();
      }
      function choose(i) {
        const c = C.choices[i]; if (!c || C.over) return C; C.chosen = c.id; const n = c.next;
        if (n === '+') say(); else if (n === '') end(ack('ok')); else if (n === '!no') end(ack('no')); else if (n === '!yes') { const id = m.id; end(ack('yes')); start(id); } else if (n === '!ok') { const id = m.id, more = !step(id).say; const q = s.active[id].i + 1 < M.get(id).steps.length; advance(id); const next = offers().find((v) => v.by === who && !v.side); if (!q && next) { m = next; kind = 'offer'; T = m.offer; show('a'); } else end(ack('ok')); } else show(n); return C;
      }
      open(); return C;
    }

    const endings = () => Object.entries(S.ENDINGS).filter(([, e]) => !e.needs || Object.entries(e.needs).every(([k, n]) => have(k) >= n)).map(([id, e]) => ({ id, name: e.name, pick: e.pick }));
    /** It ends, one way; and one may go round again, with what was learnt. */
    function end(id) { const e = S.ENDINGS[id]; if (!e) return null; s.ending = id; if (!s.ends.includes(id)) s.ends.push(id); for (const m of actives()) if (m.steps.some((q) => q.do === 'end')) { delete s.active[m.id]; s.done[m.id] = 1; } s.track = ''; s.hint = ''; s.vars.resonance = 100; return e; }
    function again() { const keep = { cycle: s.cycle + 1, ends: s.ends, points: s.points, bag: { key: 1, snapshot: 1, ...(have('white') ? { white: have('white') } : {}), ...(have('crumb') ? { crumb: have('crumb') } : {}) } }; for (const k of Object.keys(s)) delete s[k]; Object.assign(s, fresh(), keep); return s; }
    return { state: s, S, L, people, missions, at, M, offers, actives, step, goal, lead, mark, whereIs, placeOf, talk, start, drop, act, look, hit, tick, reach, fetch, give, take, have, learn, vary, end, again, endings, story, get puzzle() { return told; }, idle() { told = null; }, track(id) { if (s.active[id]) s.track = id; }, person: (who) => people[who],
      /** The bearing one is asked to find by triangulation, for the test and for the overlay. */
      cross: crossOf };
  }
  return { create, things, jobs, fresh, ACK, PLAIN };
});
