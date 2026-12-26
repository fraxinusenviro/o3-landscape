/* PIGEON CITY — IN THE CITY: puts the missions (quest.js), the shrines and those who keep them (shapes.js), the white pigeon, what lies
 * about and the map (atlas.js) into the explorer's city (islandflight.js, its `play` hooks), and says on the screen what is asked.
 *   PigeonPlay.ready({ g, mode, seed, I })            before the city is opened: its island, names, shrines and people → place
 *   PigeonPlay.create({ root, place, S (score), game, ground, … }) → { hooks, attach(d, hud), save(), book(), … }
 *   PigeonPlay.guard(z, dt, me, ctx)                  one of the Order, for a moment: pure, tested */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonPlay = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const W = need('PigeonWorld', './world.js'), T = need('PigeonStory', './story.js'), QE = need('PigeonQuest', './quest.js'), SH = need('PigeonShapes', './shapes.js'), WK = need('OzoneCityWorks', '../../cityworks.js'), TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const FAR = [0, 130, 190, 320, 520, 950, 1700];

  /** All that the game adds to a city, before it is opened. */
  function ready({ g, mode, seed, I }) {
    const story = mode === 'story'; if (story) W.shape(g, I); const cross = W.christen(g, { story, seed }), D = W.districts(g, story), J = story ? null : QE.jobs(T, g, D, seed, W); WK.plan(g);
    const things = story ? QE.things(T, cross) : J.things, L = W.lay(g, { story, seed, D, cross, things, lost: story ? T.LOST.story : T.LOST.random }); W.settle(g, L, WK, SH.solid);
    const stands = L.sites.concat(Object.values(L.at).filter((p) => p.kind)); g.city.sights = stands.map((s) => ({ x: s.x, z: s.z, far: FAR[s.tier || 2], site: s, build: (at) => SH.site(s, at, g) }));
    return { g, mode, story, seed, D, L, places: W.places(g, WK), people: story ? T.PEOPLE : J.people, missions: story ? T.MISSIONS : J.missions, V: W.survey(g, D) };
  }

  /* ------------------------------------------------------------------------------------------------ the Order */
  const PACE = { initiate: 3.3, keeper: 3.1, sentinel: 3.9, seven: 3.5 };
  /** One of the Order for dt: z { x, z, home, rank, state, … }, me { x, z, speed, mode, yaw }, c { site, hot (they defend), blocked(x, z), say(z, text), shove(z), pick(list) }. */
  function guard(z, dt, me, c) {
    z.t = (z.t || 0) + dt; z.cool = Math.max(0, (z.cool || 0) - dt); const dx = me.x - z.x, dz = me.z - z.z, d = Math.hypot(dx, dz) || 1e-6;
    if (z.state === 'down') { // struck: thrown, and up again after a while
      z.vy -= 9.8 * dt; z.x += z.vx * dt; z.z += z.vz * dt; z.up += z.vy * dt; z.tip += z.spin * dt; if (z.up <= 0) { z.up = 0; z.vy = z.vy < -2 ? -z.vy * .3 : 0; z.vx *= .5; z.vz *= .5; z.spin = 0; z.tip = Math.PI / 2; } if (z.t > 9) { z.state = 'chase'; z.t = 0; z.tip = 0; z.up = 0; } return z;
    }
    if (z.state === 'bread') { z.tip = Math.min(.75, (z.tip || 0) + dt * 2); const bx = z.bx - z.x, bz = z.bz - z.z, b = Math.hypot(bx, bz); z.yaw += angle(Math.atan2(bx, -bz) - z.yaw) * Math.min(1, dt * 5); if (b > 1.1) step(bx / b, bz / b, 1.6); if (z.t > 26) { z.state = 'home'; z.t = 0; z.tip = 0; } return z; }
    z.tip = 0; function step(ux, uz, v) { const x = z.x + ux * v * dt, q = z.z + uz * v * dt; if (!c.blocked(x, q)) { z.x = x; z.z = q; } else if (!c.blocked(x, z.z)) z.x = x; else if (!c.blocked(z.x, q)) z.z = q; else { z.x -= uz * v * dt * .6; z.z += ux * v * dt * .6; } z.gait = (z.gait || 0) + v * dt * 3.2; }
    const reach = Math.hypot(me.x - c.site.x, me.z - c.site.z); if (c.hot && me.up < 6 && reach < c.site.r + 34) { if (z.state !== 'chase') { z.state = 'chase'; z.t = 0; c.say(z, 'warn'); } } else if (z.state === 'chase') { z.state = 'home'; z.t = 0; }
    if (z.state === 'chase') { z.yaw += angle(Math.atan2(dx, -dz) - z.yaw) * Math.min(1, dt * 7); if (d > 1.15) step(dx / d, dz / d, PACE[z.rank] || 3.3); else if (z.cool <= 0 && me.mode === 'walk') { z.cool = 2.4; c.shove(z); } return z; }
    if (z.state === 'home') { const hx = z.home[0] - z.x, hz = z.home[1] - z.z, h = Math.hypot(hx, hz); if (h < .5) { z.state = 'rite'; z.t = 0; } else { z.yaw += angle(Math.atan2(hx, -hz) - z.yaw) * Math.min(1, dt * 6); step(hx / h, hz / h, 1.5); if (z.t > 40) { z.x = z.home[0]; z.z = z.home[1]; } } return z; }
    if (z.round && d > 7) { z.a += dt * .1; z.home = [c.site.x + Math.cos(z.a) * z.round, c.site.z + Math.sin(z.a) * z.round]; const hx = z.home[0] - z.x, hz = z.home[1] - z.z, h = Math.hypot(hx, hz); if (h > .02) { const v = Math.min(h / dt, z.round * .1 * 1.5); z.x += hx / h * v * dt; z.z += hz / h * v * dt; z.gait = (z.gait || 0) + v * dt * 3.2; } z.yaw += angle(z.a + Math.PI - z.yaw) * Math.min(1, dt * 4); } // round and round, in step
    else { const to = d < 16 ? Math.atan2(dx, -dz) : z.post; z.yaw += angle(to - z.yaw) * Math.min(1, dt * 3); } return z;
  }
  const RANKS = { 1: ['initiate'], 2: ['initiate'], 3: ['initiate', 'keeper', 'initiate'], 4: ['keeper', 'sentinel', 'initiate'], 5: ['seven', 'sentinel', 'keeper'] };
  function posts(site) {
    const out = [], n = site.guards, R = RANKS[site.tier] || RANKS[3], walk = site.tier === 3 || site.tier === 4; for (let i = 0; i < n; i++) { const a = walk ? i / n * TAU : (site.yaw - Math.PI / 2) + (i - (n - 1) / 2) * .42, r = site.tier === 4 ? 6.1 : site.tier === 3 ? 5.7 : site.r + .8, x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r; out.push({ x, z, home: [x, z], rank: R[i % R.length], state: 'rite', a, round: walk ? r : 0, post: a + Math.PI / 2, yaw: a + Math.PI / 2, up: 0, tip: 0 }); } return out;
  }

  /* ------------------------------------------------------------------------------------------------ on the screen */
  const MARKS = { main: ['M12 2l7 10-7 10-7-10z', 'gold'], lead: ['M12 2l7 10-7 10-7-10z', 'gold'], side: ['M12 2l7 10-7 10-7-10z', 'blue'], back: ['M4 13l5 5L20 6', 'green line'], know: ['M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 8.6a3.4 3.4 0 100 6.8 3.4 3.4 0 000-6.8z', 'violet'], foe: ['M12 3l9 17H3zM12 10v4M12 17v.1', 'red line'], feather: ['M5 20C7 9 12 4 20 3c0 8-5 13-12 14M5 20l8-9', 'white line'], look: ['M9 8a3 3 0 116 0c0 2.4-3 2.4-3 5M12 17v.1', 'violet line'], way: ['M12 22s7-7.6 7-13A7 7 0 005 9c0 5.4 7 13 7 13z', 'orange'] };
  function create(o) {
    const { place, S, game, ground, keep, saves, face, me, ride } = o, { g, D, L, V, people, story } = place, doc = root.document, now = () => root.performance.now() / 1000, el = (t, c, text) => { const e = doc.createElement(t); if (c) e.className = c; if (text != null) e.textContent = text; return e; }, svg = (d, c) => '<svg viewBox="0 0 24 24" class="' + (c || '') + '" aria-hidden="true"><path d="' + d + '"/></svg>', A = () => root.OzoneAudio, rnd = Math.random, pick = (Q2) => Q2[Math.floor(rnd() * Q2.length) % Q2.length];
    if (game) V.unpack(game.seen); const Q = QE.create({ S: T, W, L, people, missions: place.missions, emit, state: game && game.quest, valves: (s) => SH.drains().map((q) => SH.turn(s, ...q)), story }), ways = W.ways(g);
    const atlas = root.PigeonAtlas.create({ g, W, S: T, V, D, L, Q, places: place.places, ground, signs: SH.SIGNS, doc }); if (game && game.way) atlas.way = game.way;
    let d = null, hud = null, s = null, render = null, surface = null, UI = null, over = null, spawned = false, clock = 0, slow = 0, goal = null, answer = null, district = '', saved = 0, visits = 0, quiet = !game; const folk = new Map(), movers = [], mk = {}, flocks = [], guards = new Map(), bubbles = [];
    const y = (x, z) => surface.sample(x, z).y, free = (x, z, r = .4) => !surface.blocked(x, z, r) && !(surface.sample(x, z).depth > .4);
    const pay = (n, label, side) => { const r = S.award(n, label, side); if (hud) hud.pop(r); };

    /* what the missions say has happened */
    function emit(type, e) {
      if (type === 'start') { banner(e.side ? 'Odd job' : 'Mission', e.title, e.text); A()?.chime?.(1); }
      else if (type === 'step') { if (UI) UI.goal.classList.add('new'); setTimeout(() => UI && UI.goal.classList.remove('new'), 1600); refresh(); }
      else if (type === 'done') { pay(e.points, e.title); sheet([{ kind: 'done', small: e.side ? 'Odd job done' : 'Mission complete', title: e.title, text: e.next, plate: '' }]); A()?.chime?.(2); saveSoon(); }
      else if (type === 'card') sheet([{ title: e.title, text: e.text, photo: e.photo, plate: e.photo ? '' : ({ eye: 'eye', feather: 'feather', spiral: 'spiral', vessel: 'vessel', crown: 'crown', mirror: 'mirror', wing: 'wing', gary: 'rookery', nest: 'nest' })[e.id] }]);
      else if (type === 'ask') choose(e); else if (type === 'thing') { if (e.points && !e.quiet) pay(e.points, e.name); found(e); if (!e.quiet) A()?.chime?.(0); saveSoon(); }
      else if (type === 'clue') { found({ clue: true, name: 'In your casebook', title: e.title, say: e.text }); }
      else if (type === 'site') { if (e.first) pay(e.points, T.SITES[e.site.id] || T.KINDS[e.site.kind] || 'A sign'); sheet([{ small: e.sign ? 'Sign ' + e.signs + ' of 7: ' + T.SIGNS[e.sign] : e.site.where, title: T.SITES[e.site.id] || T.SITES[e.site.kind] || T.KINDS[e.site.kind] || 'A sign', text: e.text, sign: e.site.symbol || 'wing' }]); const G = guards.get(e.site.id); if (G && e.site.tier > 2) G.stay = Math.max(G.stay, 9); saveSoon(); }
      else if (type === 'heat') { const G = guards.get(e.site) || [...guards.values()].find((q) => Math.hypot(q.site.x - e.x, q.site.z - e.z) < 30); if (G) G.hot = 45; } else if (type === 'rally') { const G = guards.get(e.site); if (G) { G.stay = -30; for (const z of G.list) { z.round = 0; z.yaw = Math.atan2(s.x - z.x, -(s.z - z.z)); } } }
      else if (type === 'flock') land(e.x, e.z, e.n); else if (type === 'goose') mk.goose.leave = true; else if (type === 'act') later(() => banner('Act ' + ['', 'I', 'II', 'III', 'IV', 'V'][e.act], e.name, ''), 400); else if (type === 'open') note(e.id === 'overlay' ? 'Your map can now show the hidden city.' : 'Seven places are marked on your map.'); else if (type === 'note') note(e.text, e.long); else if (type === 'lost') { sheet([{ small: 'Too late', title: e.title, text: e.text }]); } else if (type === 'end') endings(e.picks);
    }
    const waiting = []; function later(fn, ms) { setTimeout(() => { if (over) waiting.push(fn); else fn(); }, ms); }

    /* panels: one at a time; the city waits behind them */
    const queue = []; function panel(node, { onclose, cls = '' } = {}) { if (over) { queue.push([node, { onclose, cls }]); return; } const box = el('div', 'pc-over ' + cls); box.append(node); d.append(box); over = { box, onclose }; hooks.paused = true; const f = node.querySelector('[data-first]') || node.querySelector('button'); f && f.focus({ preventScroll: true }); }
    function close() { if (!over) return; const q = over; over = null; q.box.remove(); hooks.paused = !!(hud && hud.open); q.onclose && q.onclose(); if (over) return; const n = queue.shift(); if (n) { panel(...n); return; } d.querySelector('.scene')?.focus({ preventScroll: true }); const w = waiting.shift(); if (w) w(); }
    const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
    const plateOf = (n) => { if (!n || !T.ART.includes(n)) return null; const i = el('img', 'pc-plate'); i.src = 'games/pigeoncity/art/plate-' + n + '.webp'; i.alt = ''; i.onerror = () => i.remove(); return i; };
    /** One of the photographs (photo.js), as soon as it is developed. */
    function printOf(id) { const PH = root.PigeonPhoto, c = el('canvas', 'pc-photo'); if (!PH || !PH.SIZE[id]) return null; [c.width, c.height] = PH.SIZE[id]; c.setAttribute('role', 'img'); c.setAttribute('aria-label', PH.ALT[id]); setTimeout(() => PH.take(id, o.cast).then((p) => { c.width = p.width; c.height = p.height; c.getContext('2d').drawImage(p, 0, 0); c.classList.add('on'); }).catch(() => c.remove()), 60); return c; }
    function holdUp(ids) { const n = el('article', 'pc-sheet prints'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', ids.length > 1 ? 'Photographs' : 'A photograph'); for (const id of ids) { const c = printOf(id); if (c) n.append(c); } const b = button('Put it away', 'go', close); if (ids.length > 1) b.textContent = 'Put them away'; b.dataset.first = 1; n.append(b); panel(n); }
    /** In a conversation: what is held out to the player. */
    function held() { const c = d.classList.contains('talking') && d.travel.talk && d.travel.talk.talk.photo, k = c ? c.join() : ''; if (UI.held === k) return; UI.held = k; UI.print.replaceChildren(); UI.print.hidden = !k; if (!k) return; UI.print.className = 'pc-print n' + c.length; UI.print.setAttribute('aria-label', 'Look at the photograph' + (c.length > 1 ? 's' : '') + ' closely'); UI.print.onclick = () => holdUp(c); for (const id of c) { const q = printOf(id); if (q) UI.print.append(q); } }
    function signOf(id, size = 96) { const c = el('canvas', 'pc-sign'); c.width = c.height = size * 2; const x = c.getContext('2d'); x.translate(size, size); x.lineWidth = size * .09; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#a8792a'; for (const P of SH.SIGNS[id](size * .82)) { x.beginPath(); P.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.stroke(); } c.setAttribute('role', 'img'); c.setAttribute('aria-label', T.SIGNS[id] || 'A sign'); return c; }
    function sheet(list) { for (const q of list) { const n = el('article', 'pc-sheet' + (q.kind === 'done' ? ' done' : '')); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', q.title); const pl = plateOf(q.plate); if (pl) n.append(pl); const ph = q.photo && printOf(q.photo); if (ph) n.append(ph); if (q.sign) n.append(signOf(q.sign)); if (q.small) n.append(el('small', '', q.small)); n.append(el('h2', '', q.title)); if (q.text) n.append(el('p', '', q.text)); const b = button('Go on', 'go', close); b.dataset.first = 1; n.append(b); panel(n); } }
    function choose(e) { const n = el('article', 'pc-sheet'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', e.title); n.append(el('h2', '', e.title), el('p', '', e.text)); const L2 = el('div', 'pc-picks'); e.picks.forEach((p, i) => { const b = button(p, '', () => { close(); e.pick(i); }); if (!i) b.dataset.first = 1; L2.append(b); }); n.append(L2, button('Leave it', 'plain', close)); panel(n); }
    function endings(picks) {
      const n = el('article', 'pc-sheet'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'What happens next'); n.append(el('small', '', 'The First Nest'), el('h2', '', 'It fits your hand'), el('p', '', 'The brass egg over the little city turns either way. It is warm. Everybody in there is looking up.')); const L2 = el('div', 'pc-picks'); for (const p of picks) L2.append(button(p.pick, '', () => { close(); ended(p.id); })); n.append(L2, button('Not yet', 'plain', close)); panel(n);
    }
    function ended(id) {
      const e = Q.end(id), done = Q.state.ends.length; pay(5000, 'Ending: ' + e.name); const pages = [...e.say]; const turn = (i) => { const n = el('article', 'pc-sheet end'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', e.name); const pl = plateOf('end-' + id); if (pl) n.append(pl); n.append(el('small', '', 'Ending ' + done + ' of ' + Object.keys(T.ENDINGS).length), el('h2', '', e.name), el('p', '', pages[i])); if (i < pages.length - 1) n.append(button('Go on', 'go', () => { close(); turn(i + 1); })); else { const B = el('div', 'pc-picks'); B.append(button('Go round again', 'go', () => { close(); again(); }), button('Stay in the city', '', close)); n.append(B); } panel(n); }; turn(0); save();
      if (id === 'return') for (let i = 0; i < 6; i++) land(s.x + (rnd() - .5) * 30, s.z + (rnd() - .5) * 30, 14, true);
    }
    function again() { Q.again(); answer.reset(); guards.clear(); atlas.way = atlas.path = null; const p = start(); s.x = p.x; s.z = p.z; s.y = y(p.x, p.z) + 1.7; s.yaw = p.yaw; s.hour = 8; opening(T.AGAIN); save(); }

    /* words that come and go */
    function note(text, long) { if (!UI) return; UI.note.textContent = text; UI.note.classList.remove('on'); void UI.note.offsetWidth; UI.note.classList.add('on'); clearTimeout(note.t); note.t = setTimeout(() => UI && UI.note.classList.remove('on'), long || text.length > 70 ? 7000 : 4200); }
    function banner(small, big, text) { if (!UI) return; UI.banner.replaceChildren(el('small', '', small), el('b', '', big), el('span', '', text || '')); UI.banner.classList.remove('on'); void UI.banner.offsetWidth; UI.banner.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => UI && UI.banner.classList.remove('on'), 4600); }
    let sheet1 = null; const things = () => sheet1 || (sheet1 = new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => { sheet1 = null; rej(new Error('no pictures')); }; im.src = 'games/pigeoncity/art/things.webp'; }));
    const pics = {}; function pic(id, size = 112) { const X = T.THINGS[id] || T.THINGS.map; if (!pics[id]) { const c = pics[id] = doc.createElement('canvas'); c.width = c.height = 224; try { SH.paint(c, SH.item(X.form, X.o), { yaw: -.5, pitch: .38 }); } catch (e) { /* no picture */ } }
      const at = T.SHEET.indexOf(id), copy = (c) => { const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.drawImage(pics[id], 0, 0, c.width, c.height); };
      if (at >= 0 && !pics[id].sheet) { pics[id].sheet = true; pics[id].late = []; things().then((im) => { const g = pics[id].getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 224, 224); g.drawImage(im, at % 6 * 256 + 6, Math.floor(at / 6) * 256 + 6, 244, 244, 0, 0, 224, 224); for (const c of pics[id].late) copy(c); pics[id].late = null; }, () => { pics[id].late = null; }); }
      const c = el('canvas', 'pc-pic'); c.width = c.height = size * 2; copy(c); if (pics[id].late) pics[id].late.push(c); c.setAttribute('aria-hidden', 'true'); return c; }
    const toasts = []; function found(e) { toasts.push(e); if (toasts.length === 1) nextToast(); } function nextToast() { if (!UI || !toasts.length) return; const e = toasts[0], n = UI.found; n.replaceChildren(); if (!e.clue) n.append(pic(e.id, 40)); const t = el('div'); t.append(el('b', '', e.title || e.name), el('span', '', e.clue ? 'New clue in your casebook' : e.say)); n.append(t); n.classList.add('on'); setTimeout(() => { n.classList.remove('on'); toasts.shift(); setTimeout(nextToast, 260); }, toasts.length > 2 ? 1700 : 3600); }
    function say(z, kind) { if (bubbles.filter((b) => b.t > 0).length > 2 || (z.said || 0) > clock) return; z.said = clock + 5 + rnd() * 7; bubbles.push({ z, t: 3, text: pick(kind === 'warn' ? T.WARN : kind === 'stop' ? T.STOP : T.CHANT) }); }

    /* the start: a phone, a pigeon, a name */
    function opening(lines) {
      quiet = true; const n = el('article', 'pc-phone'), list = el('div', 'pc-msgs'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Messages'); n.append(el('header', '', 'Unknown number'), list); const go = button('Look up', 'go', () => { clearTimeout(timer); close(); quiet = false; titled = true; bird.come(s, 5.2); later(() => { title(); }, 1500); }); go.dataset.first = 1; n.append(go); let i = 0, timer = 0; const next = () => { if (i < lines.length) { const q = lines[i++], b = el('p', q.photo ? 'pic' : '', q.photo ? '' : q); if (q.photo) { const c = printOf(q.photo); if (c) b.append(c); } list.append(b); if (i > 1) A()?.chime?.(0); timer = setTimeout(next, 1500); } }; panel(n, { cls: 'dark' }); next();
    }
    function title() { const n = el('div', 'pc-title'); n.append(el('b', '', 'Pigeon City'), el('span', '', 'Somewhere, you’ve been here before.')); d.append(n); titled = true; setTimeout(() => { n.remove(); titled = false; }, 5200); refresh(); } let titled = false;

    /* the casebook: missions, things, what one knows */
    function book(tab = 'missions') {
      const n = el('article', 'pc-case'), tabs = el('div', 'pc-tabs'), body = el('div', 'pc-case-body'), st = Q.state; n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Casebook'); tabs.setAttribute('role', 'tablist'); const x = button('', 'pc-x', close); x.innerHTML = svg('M6 6l12 12M18 6L6 18'); x.setAttribute('aria-label', 'Close the casebook'); n.append(tabs, x, body);
      const show = {
        missions() {
          const act = Q.actives(), ld = Q.lead(); if (story) body.append(el('h3', '', st.ending ? 'After ' + T.ENDINGS[st.ending].name : 'Act ' + st.act + ': ' + T.ACTS[st.act])); if (ld) { const c = el('section', 'pc-m'); c.append(el('b', '', 'Next: find ' + ld.first), el('p', '', ld.text)); body.append(c); }
          for (const m of act) { const gl = Q.goal(m.id), c = el('section', 'pc-m' + (st.track === m.id ? ' on' : '')), B = el('div', 'pc-row'); c.append(el('b', '', m.title), el('p', '', m.brief), el('p', 'now', gl.text + (gl.x != null && s ? '  ·  ' + W.course(W.bearing(s.x, s.z, gl.x, gl.z)) : ''))); if (gl.hint) c.append(el('p', 'hint', gl.hint)); if (st.track !== m.id) B.append(button('Follow this one', '', () => { Q.track(m.id); redraw('missions'); refresh(); })); if (m.side) B.append(button('Give it up', '', () => { Q.drop(m.id); redraw('missions'); refresh(); })); if (B.children.length) c.append(B); body.append(c); }
          if (!act.length && !ld) body.append(el('p', 'none', story ? 'Nothing is being asked of you. Enjoy it.' : 'Blue diamonds are people with odd jobs. The map shows those you have come near.')); const done = place.missions.filter((m) => st.done[m.id]); if (done.length) { body.append(el('h3', '', 'Done')); const l = el('ul', 'pc-done'); for (const m of done.reverse()) l.append(el('li', '', m.title)); body.append(l); }
        },
        things() { const ids = Object.keys(T.THINGS).filter((k) => st.bag[k]); if (!ids.length) { body.append(el('p', 'none', 'Your pockets are empty.')); return; } const G = el('div', 'pc-bag'), say2 = el('p', 'pc-say', 'Pick something to look at it.'); say2.setAttribute('aria-live', 'polite'); for (const k of ids) { const X = T.THINGS[k], b = button('', '', () => { for (const q of G.children) q.setAttribute('aria-pressed', String(q === b)); say2.replaceChildren(el('b', '', X.name), doc.createTextNode(' ' + (X.say || 'See what you know.'))); if (X.photo) { const L3 = X.photo.slice(0, st.bag[k]).sort(), P = button('', 'pc-prints', () => { close(); holdUp(L3); }); P.setAttribute('aria-label', 'Look closely'); for (const id of L3) { const c = printOf(id); if (c) P.append(c); } say2.append(P); } }); b.append(pic(k, 56), el('span', '', X.name)); if (st.bag[k] > 1) b.append(el('i', '', String(st.bag[k]))); G.append(b); } body.append(say2, G); },
        known() { body.append(el('h3', '', 'How things stand')); const now2 = el('section', 'pc-m'); for (const [a, b] of answer.standing()) { const p = el('p', ''); p.append(el('b', '', a), ' ' + b); now2.append(p); } body.append(now2); const papers = []; for (const k of ['clipping', 'notice']) for (let i = 0; i < Math.min(st.read[k] || 0, T.PAPERS[k].length); i++) papers.push(T.PAPERS[k][i]); if (!st.clues.length && !papers.length && !S.state.notes.length) body.append(el('p', 'none', 'Nothing yet. Ask somebody something.')); const list = (h, L2) => { if (!L2.length) return; body.append(el('h3', '', h)); for (const [a, b] of L2) { const c = el('section', 'pc-m'); c.append(el('b', '', a), el('p', '', b)); body.append(c); } }; list('Clues', st.clues.slice().reverse().map((c) => T.CLUES[c])); list('Papers', papers); list('Said to you', S.state.notes.slice(0, 14).map((q) => [q.who, q.line])); },
      };
      const redraw = (k) => { for (const b of tabs.children) { const on = b.dataset.k === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; } body.replaceChildren(); body.scrollTop = 0; show[k](); }; for (const [k, name] of [['missions', 'Missions'], ['things', 'Things'], ['known', 'What you know']]) { const b = button(name, '', () => redraw(k)); b.dataset.k = k; b.setAttribute('role', 'tab'); tabs.append(b); } redraw(tab); panel(n);
    }

    /* the white pigeon: it lands before one, looks, and goes; and when it is followed, it leads */
    const bird = (() => {
      const M = { stand: SH.pigeon(0), up: SH.pigeon(1), down: SH.pigeon(-1) }, q = { mesh: M.stand, x: 0, y: -99, z: 0, yaw: 0, tip: 0, roll: 0, scale: 1.25, hidden: true }, B = { q, state: 'gone', t: 0, wait: 40, path: null, i: 0 }; movers.push(q);
      const fly = (x, h, z, then) => { B.from = [q.x, q.y, q.z]; B.to = [x, h, z]; B.k = 0; B.len = Math.max(.5, Math.hypot(x - q.x, z - q.z, h - q.y) / 11); B.then = then; B.state = 'fly'; q.hidden = false; };
      B.come = (at, l = 6) => { let a = at.yaw, x = at.x + Math.sin(a) * l, z = at.z - Math.cos(a) * l; for (const da of [0, .3, -.3, .6, -.6, 1]) { const X = at.x + Math.sin(a + da) * l, Z = at.z - Math.cos(a + da) * l; if (free(X, Z, .3)) { x = X; z = Z; break; } } q.x = x + Math.sin(a) * 26 + 8; q.z = z - Math.cos(a) * 26; q.y = y(x, z) + 15; fly(x, y(x, z), z, 'look'); };
      B.away = () => fly(q.x + (rnd() - .5) * 70, q.y + 32, q.z - 60, 'gone');
      B.tick = (dt) => {
        B.t += dt; const m = Q.actives().find((v) => Q.step(v.id).do === 'follow'), dist = Math.hypot(q.x - s.x, q.z - s.z), pace = s.mode === 'drive' ? 46 : 24;
        if (m) { const to = Q.goal(m.id).follow; if (!B.path || B.id !== m.id || dist > 130 && B.state === 'stand') { B.id = m.id; const P = ways.from(s.x, s.z, to.x, to.z); B.path = []; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 24)); for (let j = 1; j <= n; j++) B.path.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]); } B.i = 0; if (q.hidden || dist > 130) { q.x = s.x + Math.sin(s.yaw) * 20; q.z = s.z - Math.cos(s.yaw) * 20; q.y = y(s.x, s.z) + 9; } hop(); } else if (B.state === 'stand' && dist < (s.mode === 'drive' ? 24 : 9) && B.i < B.path.length - 1) hop(); function hop() { const step = Math.max(1, Math.round(pace / 24)); let i = Math.min(B.path.length - 1, B.i + step); while (i < B.path.length - 1 && Math.hypot(B.path[i][0] - s.x, B.path[i][1] - s.z) < 11) i++; B.i = i; const [x, z] = B.path[i]; fly(x, y(x, z), z, 'stand'); } }
        else if (B.path) { B.path = null; B.wait = 60; if (B.state === 'stand') B.away(); }
        else if (B.state === 'gone' && (B.wait -= dt) < 0 && story && !Q.state.ending && !over) { B.wait = 90 + rnd() * 120; if (s.mode === 'walk') B.come(s, 9); else if (s.mode === 'drive' && Math.abs(s.speed) < 9) { q.x = s.x; q.z = s.z - 20; q.y = s.y + 14; B.ride = true; fly(s.x, s.y + 1, s.z, 'ride'); } }
        if (B.state === 'fly') { B.k += dt / B.len; const k = Math.min(1, B.k), e = k * k * (3 - 2 * k), [ax, ay, az] = B.from, [bx, by, bz] = B.then === 'ride' ? [s.x, s.y + .95, s.z] : B.to; q.x = ax + (bx - ax) * e; q.z = az + (bz - az) * e; q.y = ay + (by - ay) * e + Math.sin(k * Math.PI) * Math.min(5, B.len * 2.2); if (Math.hypot(bx - ax, bz - az) > .5) q.yaw = Math.atan2(bx - ax, -(bz - az)); q.mesh = Math.sin(clock * 32) > 0 ? M.up : M.down; if (k >= 1) { B.state = B.then; B.t = 0; q.mesh = M.stand; if (B.then === 'gone') q.hidden = true; } }
        else if (B.state === 'look' || B.state === 'stand') { q.yaw += angle(Math.atan2(s.x - q.x, -(s.z - q.z)) - q.yaw) * Math.min(1, dt * 3); q.roll = Math.max(0, Math.sin(clock * .9)) ** 6 * .45; if (B.state === 'look' && (B.t > 9 && dist > 4 || B.t > 1.6 && dist < 3.2)) { q.roll = 0; B.away(); } }
        else if (B.state === 'ride') { q.x = s.x + Math.sin(s.yaw) * .4; q.z = s.z - Math.cos(s.yaw) * .4; q.y = s.y + .95; q.yaw = s.yaw; if (s.mode !== 'drive' || B.t > 22 || Math.abs(s.speed) > 22) B.away(); }
      }; return B;
    })();
    const GREY = [[.45, .47, .52], [.36, .38, .43], [.62, .6, .58]].map((c) => [SH.pigeon(0, c), SH.pigeon(1, c), SH.pigeon(-1, c), SH.pigeon(2, c)]);
    /** A flock comes down and stands in a star of seven points; loose: about the place. */
    function land(x, z, n, loose) { const F = { t: 0, x, z, list: [] }; for (let i = 0; i < n; i++) { const a = i / 14 * TAU + Math.PI / 2, r = loose ? 2 + rnd() * 9 : i >= 14 ? 3.4 + (i % 3) * .5 : i % 2 ? 1.25 : 2.7, q = { mesh: GREY[i % 3][1], set: GREY[i % 3], x: x + (rnd() - .5) * 50, z: z + (rnd() - .5) * 50, yaw: 0, scale: .9 + .2 * rnd(), hidden: true }; q.to = [x + Math.cos(a) * r, z + Math.sin(a) * r]; q.from = [q.x, 14 + rnd() * 10, q.z]; q.t0 = i * .13; q.y = -99; movers.push(q); F.list.push(q); } flocks.push(F); if (flocks.length > 8) { const old = flocks.shift(); for (const q of old.list) movers.splice(movers.indexOf(q), 1); } }
    function flockTick(dt) {
      for (let i = flocks.length - 1; i >= 0; i--) {
        const F = flocks[i]; F.t += dt; const scared = F.t > 5 && Math.hypot(s.x - F.x, s.z - F.z) < 6 && Math.abs(s.speed) > 4; if (!F.off && (F.t > 24 || scared)) F.off = F.t;
        for (const q of F.list) { const k = clamp((F.t - q.t0) / 2.4, 0, 1), e = 1 - (1 - k) ** 2, gy = q.gy ?? (q.gy = y(q.to[0], q.to[1])); q.hidden = k <= 0; q.x = q.from[0] + (q.to[0] - q.from[0]) * e; q.z = q.from[2] + (q.to[1] - q.from[2]) * e; q.y = gy + (q.from[1]) * (1 - e); q.yaw = k < 1 ? Math.atan2(q.to[0] - q.from[0], -(q.to[1] - q.from[2])) : Math.atan2(s.x - q.x, -(s.z - q.z)); q.tip = 0; if (F.off) { const u = Math.max(0, F.t - F.off - q.t0 * .4); q.y += u * u * 3.5 + u * 2; q.x += (q.to[0] - F.x) * u * 2; q.z += (q.to[1] - F.z) * u * 2; } q.mesh = k < 1 || F.off ? q.set[Math.sin(clock * 34 + q.t0 * 40) > 0 ? 1 : 2] : q.set[0]; if (k >= 1 && !F.off && F.t > 4.5) q.mesh = q.set[Math.sin(clock * 5 + q.t0 * 30) > .7 ? 3 : 0]; }
        if (F.off && F.t - F.off > 5) { for (const q of F.list) movers.splice(movers.indexOf(q), 1); flocks.splice(i, 1); }
      }
    }

    /* the Order about its places */
    /** Somebody of the game's own, run into: thrown. → whether they were. */
    function bump(z) {
      const dx = z.x - s.x, dz = z.z - s.z, v = Math.abs(s.speed); if (z.state === 'down' || Math.hypot(dx, dz) > 4 || s.mode === 'fly' || v <= (s.mode === 'drive' ? 3 : 5)) return false;
      const f = dx * Math.sin(s.yaw) - dz * Math.cos(s.yaw), side = Math.abs(dx * Math.cos(s.yaw) + dz * Math.sin(s.yaw)), H = s.mode === 'drive' ? s.vehicle && s.vehicle.half || [1, 2.3] : [.4, .5]; if (Math.abs(f) >= Math.max(...H) + .5 || side >= Math.min(...H) + .4) return false;
      const w = Math.min(14, v * .7), sg = Math.sign(s.speed) || 1; Object.assign(z, { state: 'down', t: 0, vx: Math.sin(s.yaw) * w * sg + dx, vz: -Math.cos(s.yaw) * w * sg + dz, vy: 2.5 + w * .35, spin: 7, up: .1 }); A()?.impact?.(true, .3); return true;
    }
    const ROBES = {}; const robe = (r, step = 0) => ROBES[r + step] || (ROBES[r + step] = SH.zealot(r, step));
    function orderTick(dt) {
      let foe = 0; const me2 = { x: s.x, z: s.z, speed: s.speed, mode: s.mode, up: s.mode === 'fly' ? s.agl : 0 };
      for (const q of L.sites) { if (!q.guards) continue; const l = Math.hypot(q.x - s.x, q.z - s.z), G = guards.get(q.id); if (!G && l < 150) { const list = posts(q); for (const z of list) { z.m = { mesh: robe(z.rank), x: z.x, y: 0, z: z.z, yaw: z.yaw, scale: .96 + .1 * rnd() }; movers.push(z.m); } guards.set(q.id, { site: q, list, stay: 0, hot: 0, calm: 0, shoves: 0 }); } else if (G && l > 200) { for (const z of G.list) movers.splice(movers.indexOf(z.m), 1); guards.delete(q.id); } }
      for (const G of guards.values()) {
        const q = G.site, l = Math.hypot(q.x - s.x, q.z - s.z), inside = l < q.r + 2.5 && me2.up < 5, busy = Q.puzzle && Math.hypot(Q.placeOf(Q.step(Q.puzzle.id).at).x - q.x, Q.placeOf(Q.step(Q.puzzle.id).at).z - q.z) < 5; G.calm = Math.max(0, G.calm - dt); G.hot = Math.max(0, G.hot - dt); if (!over) G.stay = Math.max(G.stay < 0 ? G.stay + dt : 0, G.stay + (inside && G.stay >= 0 ? dt : G.stay > 0 ? -dt * .5 : 0));
        const grace = (busy ? 55 : q.tier >= 5 ? 14 : q.tier === 4 ? 16 : q.tier === 3 ? 20 : 34) * (Q.state.vars.suspicion > 55 ? .6 : 1); if (inside && G.stay > grace * .45 && !G.warned && !G.calm) { G.warned = true; say(G.list[0], 'warn'); note('They would like you to leave.' + (Q.have('crumb') ? ' Bread would change their minds.' : '')); } if (!inside && G.stay <= 0) G.warned = false; if (inside && G.stay > grace && !G.calm) { G.hot = Math.max(G.hot, 14); G.stay = grace * .5; Q.vary('suspicion', 3); }
        const c = { site: q, hot: G.hot > 0 && !G.calm, blocked: (x, z) => surface.blocked(x, z, .3), say, shove: (z) => shove(z, G) };
        for (const z of G.list) {
          const near = Math.hypot(z.x - s.x, z.z - s.z); if (bump(z)) { G.hot = 30; Q.vary('suspicion', 6); Q.vary('mayhem', 3); pay(90, 'One of the Order', 'mayhem'); }
          guard(z, dt, me2, c); const m = z.m; m.x = z.x; m.z = z.z; m.y = (z.gt > clock ? z.gy : (z.gt = clock + .12, z.gy = y(z.x, z.z))) + z.up; m.yaw = z.yaw; m.tip = z.state === 'rite' && !z.round ? .06 + .05 * Math.sin(clock * 1.3 + z.a) : z.tip; m.roll = z.state === 'down' ? 0 : Math.sin(z.gait || 0) * .045; const went = Math.hypot(z.x - (z.px ?? z.x), z.z - (z.pz ?? z.z)) > dt * .2, beat = Math.sin((z.gait || 0) * .9); z.px = z.x; z.pz = z.z; m.mesh = robe(z.rank, !went || z.state === 'down' || Math.abs(beat) < .4 ? 0 : Math.sign(beat)); if (z.state === 'chase') foe++; else if (z.state === 'rite' && near < 18 && rnd() < dt * .05) say(z, 'chant');
        }
      }
      if (UI) { const can = s.mode === 'walk' && Q.have('crumb') > 0 && [...guards.values()].some((G) => !G.calm && Math.hypot(G.site.x - s.x, G.site.z - s.z) < G.site.r + 24 && (G.hot > 0 || G.warned)); UI.crumb.hidden = !can; if (can) UI.crumb.lastChild.textContent = 'Throw crumbs (' + Q.have('crumb') + ')'; } return foe;
    }
    let push = null; function shove(z, G) {
      const dx = s.x - z.x, dz = s.z - z.z, l = Math.hypot(dx, dz) || 1; push = { x: dx / l, z: dz / l, t: .32 }; G.shoves++; Q.vary('suspicion', 2); A()?.impact?.(true, .12); note(pick(['You are shoved, with ceremony.', 'A sleeve full of feathers catches you under the chin.', 'You are moved along.']));
      if (G.shoves >= 4) { const r = W.kerb(L.G, G.site.x + dx / l * 150, G.site.z + dz / l * 150), n = V.near(r.x, r.z); s.x = r.x; s.z = r.z; s.y = y(r.x, r.z) + 1.7; G.shoves = 0; G.hot = 0; G.stay = 0; Q.vary('suspicion', -20); push = null; sheet([{ small: 'Escorted', title: 'You are carried to the edge of things', text: 'Many hands, all of them polite. They set you down on ' + (n ? n.name : 'a kerb') + ', brush off your shoulders, and tell you that you are early.' }]); }
    }
    function crumbs() { if (s.mode !== 'walk' || !Q.take('crumb')) return; const a = s.yaw, x = s.x + Math.sin(a) * 4, z = s.z - Math.cos(a) * 4; land(x, z, 9, true); for (const G of guards.values()) if (Math.hypot(G.site.x - s.x, G.site.z - s.z) < G.site.r + 26) { G.calm = 75; G.hot = 0; G.stay = 0; G.shoves = 0; G.warned = false; for (const w of G.list) if (w.state !== 'down') { w.state = 'bread'; w.t = 0; w.bx = x + (rnd() - .5) * 3; w.bz = z + (rnd() - .5) * 3; } say(G.list[0], 'stop'); } }

    /* who is where */
    const TONE = (P, id) => ({ name: P.name, first: P.name.split(' ')[0], trade: P.trade, tone: P.tone, seed: [...id].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7), patience: 5, met: 0, told: 0 });
    function settle(life) {
      for (const [id, P] of Object.entries(people)) {
        const at = Q.whereIs(id); if (!at) continue; const who = TONE(P, id), script = () => Q.talk(id); if (P.robe) { const m = { mesh: robe(P.robe), x: at.x, y: 0, z: at.z, yaw: (at.h || 0) + Math.PI / 2, scale: 1.08, hidden: true }; movers.push(m); const p = { who, script, u: .5, cast: -1, variant: 0, tall: 2.08, here: () => !m.hidden, paint: (c) => SH.paint(c, m.mesh, { yaw: 0, pitch: .05, fit: { y: 1.62, r: .36 }, back: '#22333a' }), m, robe: true, x: at.x, z: at.z, h: at.h || 0 }; folk.set(id, p); continue; }
        const p = life.settle({ x: at.x, z: at.z, h: at.h || 0, pose: 'stand', u: (who.seed % 997) / 997, variant: who.seed % 64, as: P.cast }); p.who = who; p.script = script; folk.set(id, p);
      } spawned = true;
    }
    function folkTick(dt) {
      for (const [id, p] of folk) {
        const at = Q.whereIs(id); if (!at) continue; if ((at.x !== p.x || at.z !== p.z) && !p.talk) { const a = Math.hypot(p.x - s.x, p.z - s.z), b = Math.hypot(at.x - s.x, at.z - s.z); if (a > 55 && b > 40 || a > 200) { p.x = at.x; p.z = at.z; p.h = at.h || 0; } }
        if (p.robe) { const m = p.m, on = Q.actives().some((q) => q.steps.some((v) => v.who === id)); m.hidden = !on; m.x = p.x; m.z = p.z; m.y = y(p.x, p.z); const h = p.talk ? p.talk.h : p.h; m.yaw += angle(h + Math.PI / 2 - m.yaw) * Math.min(1, dt * 5); }
        else if (p.gone) { p.out = (p.out || 0) + dt; if (p.out > 7) { p.gone = false; p.struck = false; p.out = 0; p.talk = null; } }
      }
    }

    /* what lies about, and the ring of light under it */
    const RING = SH.halo(.55), WIDE = SH.halo(1.3, [.62, .5, 1]), shown = new Map(); function lie(key, x, z, form, oo, ring = RING) { let q = shown.get(key); if (!q) { q = { item: form ? { mesh: SH.item(form, oo), x, z, y: 0, yaw: 0, scale: 1.25 } : null, ring: { mesh: ring, x, z, y: y(x, z) + .04, yaw: 0 } }; q.gy = q.ring.y; if (q.item) movers.push(q.item); movers.push(q.ring); shown.set(key, q); } q.keep = true; }
    function itemsTick() {
      for (const q of shown.values()) q.keep = false; const R = s.mode === 'walk' ? 60 : 95; let n = 0; for (const q of L.items) if (!Q.state.took[q.k] && Math.abs(q.x - s.x) < R && Math.abs(q.z - s.z) < R && n < 9) { n++; const X = T.THINGS[q.id]; lie('i' + q.k, q.x, q.z, X.form, X.o); }
      for (const m of Q.actives()) { const v = Q.step(m.id); if (v.do === 'take' && v.at) { const p = Q.placeOf(v.at, m), X = T.THINGS[v.item]; if (Math.hypot(p.x - s.x, p.z - s.z) < 140) lie(m.id + v.at, p.x, p.z, X.form, X.o); } else if (v.do === 'look') { const p = Q.placeOf(v.at, m); if (p && !p.kind && Math.hypot(p.x - s.x, p.z - s.z) < 140) lie(m.id + v.at, p.x, p.z, null, null, WIDE); } }
      for (const [k, q] of shown) if (!q.keep) { for (const m of [q.item, q.ring]) if (m) movers.splice(movers.indexOf(m), 1); shown.delete(k); }
      const G = Q.state.active.goose && Q.step('goose').do === 'look'; if (G && !mk.goose.on) { const p = L.at.goose; mk.goose.on = true; Object.assign(mk.goose.m, { x: p.x, z: p.z, y: y(p.x, p.z), hidden: false }); }
    }
    function bob(dt) { for (const q of shown.values()) if (q.item) { q.item.y = q.gy + .5 + .07 * Math.sin(clock * 2.2 + q.gy); q.item.yaw += dt * 1.1; } const G = mk.goose, m = G.m; if (G.on) { if (G.leave) { m.yaw = 1.6; m.x += dt * 1.3; m.roll = Math.sin(clock * 6) * .1; m.y = y(m.x, m.z); if ((G.t = (G.t || 0) + dt) > 40) { m.hidden = true; G.on = G.leave = false; } } else m.yaw += angle(Math.atan2(s.x - m.x, -(s.z - m.z)) - m.yaw) * dt * 2; } }

    /* where to, over the picture */
    const pool = []; function project(x, h, z) { const v = render.view; if (!v) return null; const dx = x - v.x, dy = h - v.y, dz = z - v.z, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), f = dx * sn - dz * cs, r = dx * cs + dz * sn, q = f * v.cp + dy * v.sp, up = dy * v.cp - f * v.sp; if (q < .3) return null; return { x: .5 + .5 * v.k * r / q / v.asp, y: .5 - .5 * v.k * up / q, d: q }; }
    function marks() {
      let n = 0; const put = (x, h, z, kind, label, big) => { const p = project(x, h, z); if (!p || p.x < -.04 || p.x > 1.04 || p.y < -.04 || p.y > 1.02) return; let m = pool[n]; if (!m) { m = pool[n] = { e: el('div', 'pc-mark') }; m.e.append(el('i'), el('span')); UI.marks.append(m.e); } if (m.kind !== kind) { m.kind = kind; const [q, c] = MARKS[kind] || ['', 'text']; m.e.className = 'pc-mark ' + c; m.e.firstChild.innerHTML = q ? svg(q) : ''; } if (m.label !== label) { m.label = label; m.e.lastChild.textContent = label; } const k = clamp((big ? 1.15 : 1) * (1.25 - p.d / 260), .55, 1.25); m.e.style.transform = 'translate(' + (p.x * UI.w).toFixed(1) + 'px,' + Math.max(24, p.y * UI.h).toFixed(1) + 'px) translate(-50%,-100%) scale(' + k.toFixed(2) + ')'; if (m.off) { m.off = false; m.e.hidden = false; } n++; };
      const bounce = Math.sin(clock * 2.6) * .06; for (const [id, p] of folk) { if (p.robe && p.m.hidden || p.gone) continue; const l = Math.hypot(p.x - s.x, p.z - s.z), kind = Q.mark(id); if (!kind || l > (kind === 'know' ? 28 : 240)) continue; if (p.gt !== p.x) { p.gt = p.x; p.gy = y(p.x, p.z); } put(p.x, p.gy + 2.35 + bounce, p.z, kind, l < 70 && kind !== 'know' ? p.who.name : '', true); }
      if (goal && goal.x != null && !goal.area && !(goal.who && folk.has(goal.who) && goal.d < 240)) { const l = Math.hypot(goal.x - s.x, goal.z - s.z); if (l > 5) put(goal.x, (goal.gy ?? (goal.gy = y(goal.x, goal.z))) + (l > 60 ? 6 + l * .03 : 3), goal.z, goal.back ? 'back' : goal.side ? 'side' : 'main', W.course({ d: l, name: '', deg: 0 }).split(' · ')[0], true); }
      if (atlas.way) { const w = atlas.way, l = Math.hypot(w.x - s.x, w.z - s.z); if (l > 8) put(w.x, (w.gy ?? (w.gy = y(w.x, w.z))) + 5 + l * .03, w.z, 'way', l < 995 ? Math.round(l) + ' m' : (l / 1000).toFixed(1) + ' km'); }
      if (goal && goal.follow && !bird.q.hidden) put(bird.q.x, bird.q.y + .95, bird.q.z, 'feather', Math.round(Math.hypot(bird.q.x - s.x, bird.q.z - s.z)) + ' m', true); for (const q of L.sites) { if (Q.state.sites[q.id]) continue; const l = Math.hypot(q.x - s.x, q.z - s.z); if (l < 55 && l > q.r + 1.5) put(q.x, (q.gy ?? (q.gy = y(q.x, q.z))) + (q.tier < 3 ? 1.9 : 3), q.z, 'look', ''); }
      for (const G of guards.values()) for (const z of G.list) if (z.state === 'chase') put(z.x, z.gy + 2.3, z.z, 'foe', ''); answer.marks(put); for (const b of bubbles) if (b.t > 0) put(b.z.x, (b.z.gy || 0) + 2.25, b.z.z, 'text', b.text);
      for (let i = n; i < pool.length; i++) if (!pool[i].off) { pool[i].off = true; pool[i].e.hidden = true; }
    }

    /* the line that says what is asked, how far and which way */
    /** The chapel's pool: gone once its valves have been turned as they should. */
    function drain() { const A = Q.state.active.vessel, q = g.city.sights.find((v) => v.site.id === 'vessel'), dry = !!(q && (Q.state.done.vessel || A && A.i > place.missions.find((m) => m.id === 'vessel').steps.findIndex((v) => v.kind === 'order'))); if (q && !!q.site.dry !== dry) { q.site.dry = dry; q.changed = true; } }
    function refresh() {
      drain();
      if (!s) return; const st = Q.state; let q = st.track && st.active[st.track] ? { ...Q.goal(st.track), title: Q.M.get(st.track).title, side: !!Q.M.get(st.track).side } : null; if (!q) { const l = Q.lead(); if (l) q = { ...l, title: story ? 'Find ' + l.first : l.first }; }
      if (!q && !story) { const L2 = Q.offers().map((m) => ({ m, p: Q.whereIs(m.by) })).filter((v) => v.p).sort((a, b) => Math.hypot(a.p.x - s.x, a.p.z - s.z) - Math.hypot(b.p.x - s.x, b.p.z - s.z))[0]; if (L2) q = { x: L2.p.x, z: L2.p.z, r: 3, side: true, who: L2.m.by, title: people[L2.m.by].name, text: 'Somebody has a small problem' }; }
      const same = goal && q && goal.x === q.x && goal.z === q.z; if (q && same) q.gy = goal.gy; goal = q; if (UI) UI.goal.hidden = !q; if (!q) { if (!atlas.way) atlas.path = null; return; } if (UI.t !== q.title) UI.title.textContent = UI.t = q.title; if (UI.x !== q.text) UI.text.textContent = UI.x = q.text; UI.goal.classList.toggle('side', !!q.side);
    }
    function route() { const t = atlas.way || (goal && goal.x != null ? goal : null); if (!t || goal && goal.follow && !atlas.way) { atlas.path = null; return; } if (atlas.way && Math.hypot(t.x - s.x, t.z - s.z) < 14) { atlas.way = atlas.path = null; note('You are there.'); return; } atlas.path = ways.from(s.x, s.z, t.x, t.z); }
    function needle() {
      if (!goal) return; const st = Q.state, a = st.track && st.active[st.track]; let t = '', turn = null; const to = goal.follow ? (bird.q.hidden ? null : bird.q) : goal.x != null ? goal : null; if (to) { const b = W.bearing(s.x, s.z, to.x, to.z); goal.d = b.d; turn = b.a - (render.view ? render.view.yaw : s.yaw); t = goal.area && b.d < goal.r ? 'Somewhere here' : goal.r && b.d < Math.max(4, goal.r) ? 'Here' : W.course(b); } if (a && a.clock != null) t = (t ? t + ' · ' : '') + Math.ceil(a.clock) + ' s';
      if (UI.far.textContent !== t) UI.far.textContent = t; UI.arrow.style.visibility = turn == null ? 'hidden' : ''; if (turn != null) UI.arrow.style.transform = 'rotate(' + (turn * 180 / Math.PI).toFixed(0) + 'deg)'; const P = Q.puzzle; UI.puzzle.hidden = !P; if (P) { if (UI.pz !== P.say) UI.puzzle.firstChild.textContent = UI.pz = P.say; UI.puzzle.lastChild.style.transform = 'scaleX(' + clamp(P.done || 0, 0, 1).toFixed(3) + ')'; }
    }
    let doing = null; function act() { if (!doing || over) return; const q = doing; doing = null; UI.act.hidden = true; q.run(); refresh(); }

    /* the hooks of islandflight.js */
    const start = () => { const a = story ? Q.whereIs('archie') : null, c = a ? W.kerb(L.G, a.x + 30, a.z + 34, [{ x: a.x, z: a.z, r: 24 }]) : null; if (!c) return null; return { x: c.x, z: c.z, yaw: Math.atan2(a.x - c.x, -(a.z - c.z)) }; };
    const hooks = {
      paused: false, sprint: true, tips: (m) => (m === 'walk' ? 'WASD move · Shift run · Drag look · E talk or look · M map · J casebook · 4 Drive' : m === 'drive' ? 'WASD drive · Space brake · Drag look · M map · J casebook · 1 Walk' : 'WASD fly · E up · Q down · Drag look · M map · 1 Walk'),
      at(surf) { surface = surf; if (game) { const q = game.at, fly = q.mode === 'fly' || surf.blocked(q.x, q.z, .6); return fly && Number.isFinite(q.y) && q.mode === 'fly' ? { x: q.x, z: q.z, y: q.y, yaw: q.yaw || 0, mode: 'fly' } : { ...(surf.blocked(q.x, q.z, .6) ? W.kerb(L.G, q.x, q.z) : { x: q.x, z: q.z }), yaw: q.yaw || 0, mode: q.mode === 'drive' ? 'drive' : 'walk' }; } return start() || o.begin(surf); },
      frame(dt, st, r) {
        s = st; render = r; clock += dt; if (!UI) return; if (!spawned && r.life && r.life.settle) settle(r.life); r.movers = movers; if (dt <= 0) return;
        if (push) { push.t -= dt; const v = 9 * dt, x = s.x + push.x * v, z = s.z + push.z * v; if (free(x, z)) { s.x = x; s.z = z; } if (push.t <= 0) push = null; }
        const up = s.mode === 'fly' ? Math.max(0, s.agl || 0) : 0, m = { x: s.x, z: s.z, up, mode: s.mode, yaw: s.yaw, speed: s.speed }; if (!quiet) Q.tick(dt, m); bird.tick(dt); flockTick(dt); orderTick(dt); folkTick(dt); bob(dt); answer.tick(dt, m); held(); for (const b of bubbles) b.t -= dt; while (bubbles.length && bubbles[0].t <= 0) bubbles.shift();
        slow += dt; if (slow > .22) { slow = 0; itemsTick(); refresh(); doing = quiet ? null : answer.act() || Q.act(m); const t = doing ? doing.label : ''; UI.act.hidden = !doing; if (doing && UI.act.dataset.t !== t) { UI.act.dataset.t = t; UI.act.textContent = t; } walk(up); if ((visits = (visits + 1) % 9) === 0) route(); if (clock - saved > 20) save(); const w = d.clientWidth, h = d.clientHeight; UI.w = w; UI.h = h; }
        needle(); marks();
      },
      chart: (c, st) => { const n = now(); if (n - (hooks.drawn || 0) < .09) return; hooks.drawn = n; atlas.small(c, { x: st.x, z: st.z, yaw: st.yaw + (st.orbit || 0), mode: st.mode }); },
      map, near: (x, z, r) => [...folk.values()].filter((p) => p.robe && !p.m.hidden && Math.hypot(p.x - x, p.z - z) < r).map((p) => ({ kind: 'person', x: p.x, y: p.m.y, z: p.z, h: p.h, ref: { o: p } })),
      key(e) { if (atlas.isOpen) return atlas.key(e); if (over) { if (e.code === 'Escape') { if (!e.repeat) close(); return true; } return !['Tab', 'Enter', 'Space'].includes(e.code); } if (hud && hud.open) return false; if (e.repeat) return false; if ((e.code === 'KeyE' || e.code === 'KeyF') && doing && s.mode === 'walk') { act(); return true; } if (e.code === 'KeyM') { map(); return true; } if (e.code === 'KeyJ' || e.code === 'KeyI') { book(e.code === 'KeyI' ? 'things' : 'missions'); return true; } if (e.code === 'KeyG' && !UI.crumb.hidden) { crumbs(); return true; } return false; },
      hits(list, by) { for (const h of list) Q.hit(h.kind, by); answer.hits(list, by); },
    };
    function map() { if (!s || over) return; hooks.paused = true; atlas.open(d, { x: s.x, z: s.z, yaw: s.yaw, mode: s.mode }, () => { hooks.paused = !!(hud && hud.open || over); route(); refresh(); d.querySelector('.scene')?.focus({ preventScroll: true }); }); }
    function walk(up) {
      if (up > 14) return; const v = V.visit(s.x, s.z); if (v && v.fresh) { atlas.walked(v.piece); if (v.street) pay(10, answer.old(v.name)); } const q = W.districtAt(D, s.x, s.z), id = q ? q.id : ''; if (id && id !== district && !quiet && !titled) { const first = district !== ''; district = id; if (first || !game) { UI.place.replaceChildren(el('b', '', q.name), el('span', '', answer.echo() || (Q.state.known['d:' + id] ? '' : q.note))); UI.place.classList.remove('on'); void UI.place.offsetWidth; UI.place.classList.add('on'); } Q.state.known['d:' + id] = 1; }
    }

    /* saving */
    let soon = 0; function saveSoon() { clearTimeout(soon); soon = setTimeout(save, 1200); }
    function snapshot() {
      if (!s) return null; const st = Q.state, m = st.track && Q.M.get(st.track), l = Q.lead(); return { v: 1, version: root.OZONE_VERSION, when: Date.now(), mode: place.mode, params: story ? null : o.params, seed: place.seed, wild: o.wild, who: me.id, ride: ride.id, at: { x: +s.x.toFixed(2), z: +s.z.toFixed(2), y: +s.y.toFixed(2), yaw: +s.yaw.toFixed(3), mode: s.mode, hour: s.hour }, quest: st, seen: V.pack(), score: S.pack(), way: atlas.way ? { x: atlas.way.x, z: atlas.way.z, name: atlas.way.name } : null, head: { title: st.ending ? T.ENDINGS[st.ending].name : m ? m.title : l ? 'Find ' + l.first : story ? 'Pigeon City' : 'A random city', act: story ? st.act : 0, walked: Math.round(V.share() * 100), points: S.total(), cycle: st.cycle } };
    }
    function save(slot) { saved = clock; const q = snapshot(); if (!q || quiet) return false; const ok = slot ? saves.put(slot, q) : saves.auto(q); if (!ok && !save.told) { save.told = true; note('This browser will not keep a saved game. Use “Save to a file” in the menu.', true); } return ok; }

    function attach(dialog, h) {
      d = dialog; hud = h; UI = { w: d.clientWidth, h: d.clientHeight }; const goalBox = UI.goal = el('button', 'pc-goal'); goalBox.type = 'button'; goalBox.title = 'Hide or show the words'; UI.title = el('b'); UI.text = el('span', 'pc-goal-text'); const line = el('span', 'pc-goal-far'); UI.arrow = el('i'); UI.arrow.innerHTML = svg('M12 3l6 17-6-4-6 4z'); UI.far = el('span'); line.append(UI.arrow, UI.far); UI.puzzle = el('span', 'pc-puzzle'); UI.puzzle.append(el('span'), el('i')); UI.puzzle.hidden = true; goalBox.append(UI.title, UI.text, line, UI.puzzle); goalBox.hidden = true; const slim = (v) => { goalBox.classList.toggle('slim', v); goalBox.setAttribute('aria-expanded', String(!v)); }; slim(keep.get('slim', false)); goalBox.onclick = () => { const v = !goalBox.classList.contains('slim'); slim(v); keep.set('slim', v); d.querySelector('.scene')?.focus({ preventScroll: true }); };
      UI.marks = el('div', 'pc-marks'); UI.marks.setAttribute('aria-hidden', 'true'); UI.note = el('p', 'pc-note'); UI.note.setAttribute('role', 'status'); UI.banner = el('div', 'pc-banner'); UI.banner.setAttribute('role', 'status'); UI.found = el('div', 'pc-found'); UI.found.setAttribute('role', 'status'); UI.place = el('div', 'pc-place'); UI.act = el('button', 'pc-act'); UI.act.type = 'button'; UI.act.hidden = true; UI.act.onclick = () => { act(); d.querySelector('.scene')?.focus({ preventScroll: true }); }; UI.crumb = el('button', 'pc-crumb'); UI.crumb.type = 'button'; UI.crumb.innerHTML = svg('M4 14c0-5 4-8 9-8s7 3 7 6-2 3-2 6H6c0-2-2-2-2-4zM9 9l2 2M13 8l2 3'); UI.crumb.append(el('span', '', 'Throw crumbs')); UI.crumb.hidden = true; UI.crumb.onclick = () => { crumbs(); d.querySelector('.scene')?.focus({ preventScroll: true }); };
      UI.case = el('button', 'pc-casebtn'); UI.case.type = 'button'; UI.case.title = 'Casebook (J)'; UI.case.setAttribute('aria-label', 'Casebook: missions, things, what you know'); UI.case.innerHTML = svg('M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12M9 8h6M9 11h4'); UI.case.onclick = () => book(); d.append(UI.marks, UI.goal, UI.place, UI.banner, UI.note, UI.found, UI.act, UI.crumb, UI.case);
      UI.print = el('button', 'pc-print'); UI.print.type = 'button'; UI.print.hidden = true; UI.held = ''; d.append(UI.print);
      UI.hunt = el('div', 'pc-hunt'); UI.hunt.hidden = true; UI.hunt.setAttribute('role', 'status'); UI.hunt.append(el('b'), el('span'), el('i')); UI.hunt.children[0].setAttribute('role', 'img'); d.append(UI.hunt);
      if (!game) { if (story) setTimeout(() => d.isConnected && opening(T.OPENING), 900); else { quiet = false; setTimeout(() => banner('Random city', 'Nobody has been here yet', 'Blue diamonds are people with odd jobs.'), 1400); } } else { quiet = false; banner('Welcome back', Q.state.ending ? T.ENDINGS[Q.state.ending].name : 'Pigeon City', ''); }
      const bye = () => save(); doc.addEventListener('visibilitychange', () => { if (doc.hidden && d.isConnected) bye(); }); root.addEventListener('pagehide', bye); d.addEventListener('close', () => { save(); answer.reset(); atlas.shut(); clearTimeout(soon); root.removeEventListener('pagehide', bye); quiet = true; });
    }
    if (game) Q.state.vars.mayhem = Math.min(20, Q.state.vars.mayhem); // nobody begins in the middle of a chase
    answer = root.PigeonAnswer.create({
      Q, S, L, ways, movers, guards, rnd, y, free, land, flocks, birds: GREY, robe, bump, note, sheet, pay, keep, story, sky: o.sky,
      get s() { return s; }, get render() { return render; }, get surface() { return surface; }, get UI() { return UI; }, get quiet() { return quiet; },
      get busy() { return !!(over || titled || Q.puzzle || d.classList.contains('talking') || Q.actives().some((m) => ['seek', 'follow', 'end'].includes(Q.step(m.id).do))); },
      lamps: (v) => render.lamps && render.lamps(v), near: (x, z) => V.near(x, z), bubble: (z, text) => { if (bubbles.filter((b) => b.t > 0).length < 3) bubbles.push({ z, t: 2.6, text }); },
      move(x, z) { s.x = x; s.z = z; s.y = y(x, z) + 1.7; s.orbit = 0; atlas.path = null; }, walk() { if (s.mode !== 'walk') d.querySelector('[data-mode=walk]')?.click(); },
    }); atlas.foes = () => answer.foes();
    mk.goose = { m: { mesh: SH.goose(), x: 0, y: -99, z: 0, yaw: 0, scale: 1, hidden: true } }; movers.push(mk.goose.m);
    return { hooks, attach, save, snapshot, book, map, Q, atlas, place, guards, bird, answer, V, crumbs, close, project, get over() { return over; }, get goal() { return goal; }, get s() { return s; }, get doing() { return doing; }, act, land, movers, folk };
  }
  return { ready, create, guard, posts, RANKS };
});
