/* DEADFALL — ON THE ISLAND: puts the dead, the two other groups, what was left behind, the truck, the day and the night, and the
 * missions (rules.js Quest, story.js) into the explorer's island (islandflight.js, its `play` hooks), and shows on the screen how
 * one is doing. The rules are rules.js; who moves how is actors.js; where things stand is world.js.
 *   DeadfallPlay.ready({ g, seed })           before the island is opened: the plan, and what the game builds on it → plan | null
 *   DeadfallPlay.create({ root, g, plan, G, me, keep, picture, quest, at, seed, sky }) → { hooks, attach(d), save(), snapshot() } */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallPlay = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const R = need('DeadfallRules', './rules.js'), A = need('DeadfallActors', './actors.js'), W = need('DeadfallWorld', './world.js'), T = need('DeadfallStory', './story.js'), SH = need('DeadfallShapes', './shapes.js');
  const TAU = Math.PI * 2, DEAD = 62.83185307, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  /* who they were (citizens.js CAST): the town's ordinary people, and a few of its odd ones for the worst of them */
  const CASTS = { runner: [60, 44, 23, 5, 31, 8], screamer: [59, 68], brute: [62, 63], cordon: [66, 67], tally: [56, 53, 33, 35] };
  const SPECIAL = { clinic: [['antibiotics', 1], ['bandage', 2]], depot: [['fuel', 1], ['scrap', 3]], mast: [['round', 6], ['medkit', 1]] };

  function ready({ g, seed }) {
    const WK = root.OzoneCityWorks; if (WK) WK.plan(g); const plan = W.plan(g, seed); if (!plan) return null;
    const sites = [{ ...plan.home, kind: 'home', far: 260 }, { ...plan.places.mast, kind: 'mast', far: 1100 }, { ...plan.places.pier, kind: 'pier', far: 260 }, ...plan.camps.map((q) => ({ ...q, kind: 'camp', colour: T.FACTIONS[q.id].colour, far: 340 }))];
    g.city.sights = sites.map((q) => ({ x: q.x, z: q.z, far: q.far, build: (at) => SH.site(q, at) })); g.city.name = 'Deadfall'; return plan;
  }

  function create(o) {
    const { g, plan, G, me, keep } = o, doc = root.document, CZ = root.OzoneCitizens, PH = root.OzoneCityPhysics, rnd = Math.random, pick = (L) => L[Math.floor(rnd() * L.length) % L.length], fmt = (n) => Math.round(n).toLocaleString('en-US');
    const el = (t, c, text) => { const e = doc.createElement(t); if (c) e.className = c; if (text != null) e.textContent = text; return e; }, svg = (p, c) => '<svg viewBox="0 0 24 24" class="' + (c || '') + '" aria-hidden="true"><path d="' + p + '"/></svg>';
    const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
    for (const k of ['opened', 'left', 'cleared', 'fallen']) G[k] = G[k] || {}; G.chat = G.chat || 0; if (!G.truckAt) G.truckAt = null;
    const Q = R.Quest.create({ missions: T.MISSIONS, state: o.quest, emit }), map = root.DeadfallMap.create({ g, picture: o.picture, doc });
    let d = null, UI = null, s = null, render = null, surface = null, clock = 0, slow = 9, over = null, firing = false, lastMode = 'walk', saved = 0, dirty = true, lure = null, doing = null, goal = null, led = new Float32Array(0), kick = 0, lastClick = -9, horde = 0, chatT = 50, skyT = 9, aiming = false, aimT = 0, swingT = 0, bloom = 0, raise = 0, flashT = 0, lastBash = -9, tgt = 0, zoom = 1, glass = 1, fpK = 0, muzzle = [0, 0, 0], phase = R.phase(G.hour), party = null, partyT = 70, gen = false, ended = false, holding = false;
    const Z = [], men = [], movers = [], shown = new Map(), fires = [], bubbles = [], canvasOf = () => d.querySelector('.scene');
    const ARM = 251.3274123, GFX = { sharp: { name: 'Sharp', width: 2400, target: 28, min: .85 }, balanced: { name: 'Balanced', width: 1600, target: 30, min: .62 }, fast: { name: 'Fast', width: 1100, target: 45, min: .5 } }, gfx = () => GFX[keep.get('gfx', 'balanced')] || GFX.balanced;
    const WX = ['cumulus', 'clear', 'hazy', 'cumulus', 'winter', 'smoke', 'cumulus', 'overcast'], wx = () => WX[((o.seed | 0) + G.day * 3) % WX.length]; // the day's sky: most have a sun in them
    function weather() { const sel = d && d.querySelector('.sky-select'), id = wx(); if (sel && sel.value !== id && [...sel.options].some((q) => q.value === id)) sel.value = id; skyT = 9; }
    const y = (x, z) => surface.sample(x, z).y, wallAt = (x, z) => surface.blocked(x, z, .35), dark = () => R.dark(G.hour), home = plan.home;
    const safe = () => far(s, home) < home.r && !Z.some((q) => q.alive && q.state === 'chase' && far(q, s) < 14);
    const bins = (list, size) => { const m = new Map(); for (const q of list) { const k = Math.floor(q.x / size) + 4096 * Math.floor(q.z / size); if (!m.has(k)) m.set(k, []); m.get(k).push(q); } return { size, near(x, z, r) { const out = []; for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) for (const q of m.get(i + 4096 * j) || []) if (Math.hypot(q.x - x, q.z - z) < r) out.push(q); return out; } }; };
    const spots = bins(plan.spots, 96), caches = bins(plan.caches, 128), wrecks = bins(plan.wrecks, 128);

    /* ---- sound: a few noises, made here */
    const snd = (() => {
      let ac = null; const on = () => { if (keep.get('mute', false)) return null; if (!ac) try { ac = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { return null; } if (ac.state === 'suspended') ac.resume(); return ac; };
      function hiss(dur, f0, f1, vol, type = 'lowpass') { const c = on(); if (!c) return; const n = Math.ceil(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), D = b.getChannelData(0); for (let i = 0; i < n; i++) D[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2; const src = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(); src.buffer = b; f.type = type; f.frequency.setValueAtTime(f0, c.currentTime); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), c.currentTime + dur); v.gain.value = vol; src.connect(f); f.connect(v); v.connect(c.destination); src.start(); }
      function tone(f0, f1, dur, vol, type = 'sine', at = 0) { const c = on(); if (!c) return; const q = c.createOscillator(), v = c.createGain(), t = c.currentTime + at; q.type = type; q.frequency.setValueAtTime(f0, t); q.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.0008, t + dur); q.connect(v); v.connect(c.destination); q.start(t); q.stop(t + dur + .02); }
      return {
        shot(id, k = 1) { if (id === 'shotgun') { hiss(.42, 2600, 180, .75 * k); tone(120, 40, .3, .5 * k); } else if (id === 'rifle') { hiss(.5, 5200, 260, .7 * k); tone(170, 45, .34, .5 * k); } else { hiss(.2, 4200, 500, .5 * k); tone(210, 70, .12, .35 * k); } },
        swing() { hiss(.16, 900, 2600, .16, 'bandpass'); }, thud() { tone(130, 50, .13, .5); hiss(.08, 1400, 300, .3); }, click() { tone(1500, 900, .03, .12, 'square'); }, take() { tone(520, 780, .09, .14, 'triangle'); tone(780, 1040, .1, .12, 'triangle', .08); },
        hurt() { tone(160, 70, .22, .4, 'sawtooth'); }, groan(k = 1) { tone(90 + rnd() * 50, 55 + rnd() * 20, .7 + rnd() * .5, .09 * k, 'sawtooth'); }, radio() { hiss(.12, 2400, 2000, .1, 'bandpass'); tone(880, 880, .07, .06, 'square', .12); }, good() { tone(440, 440, .12, .12, 'triangle'); tone(660, 660, .2, .12, 'triangle', .12); }, burn() { hiss(.9, 700, 2200, .3); },
      };
    })();

    /* ---- words that come and go, and panels the island waits behind */
    function note(text, long) { if (!UI || !text) return; UI.note.textContent = text; UI.note.classList.remove('on'); void UI.note.offsetWidth; UI.note.classList.add('on'); clearTimeout(note.t); note.t = setTimeout(() => UI && UI.note.classList.remove('on'), long ? 7000 : 3600); }
    const radios = []; function radio(title, text) { if (!text) return; radios.push([title, text]); if (radios.length === 1) nextRadio(); }
    function nextRadio() { if (!UI || !radios.length) return; const [title, text] = radios[0]; UI.radio.replaceChildren(el('small', '', 'Radio · Ostrander'), el('b', '', title), el('span', '', text)); UI.radio.classList.add('on'); snd.radio(); setTimeout(() => { if (!UI) return; UI.radio.classList.remove('on'); radios.shift(); setTimeout(nextRadio, 500); }, 3200 + text.length * 52); }
    function pop(points, label, cls) { if (!UI || !points) return; const p = el('p', cls || ''); p.append(el('b', '', (points > 0 ? '+' : '') + fmt(points)), doc.createTextNode(' ' + label)); UI.pop.prepend(p); while (UI.pop.children.length > 5) UI.pop.lastChild.remove(); setTimeout(() => p.remove(), 2600); dirty = true; }
    function banner(small, big, text) { if (!UI) return; UI.banner.replaceChildren(el('small', '', small), el('b', '', big), el('span', '', text || '')); UI.banner.classList.remove('on'); void UI.banner.offsetWidth; UI.banner.classList.add('on'); }
    const queue = []; function panel(node, opt = {}) { if (over) { queue.push([node, opt]); return; } const box = el('div', 'df-over ' + (opt.cls || '')); box.append(node); d.append(box); over = { box, onclose: opt.onclose, esc: opt.esc }; hooks.paused = true; firing = false; doc.exitPointerLock && doc.pointerLockElement && doc.exitPointerLock(); const f = node.querySelector('[data-first]') || node.querySelector('button'); f && f.focus({ preventScroll: true }); }
    function close() { if (!over) return; const q = over; over = null; q.box.remove(); hooks.paused = false; q.onclose && q.onclose(); if (over) return; const n = queue.shift(); if (n) { panel(...n); return; } canvasOf()?.focus({ preventScroll: true }); dirty = true; }
    const sheet = (label, cls) => { const n = el('article', 'df-sheet ' + (cls || '')); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', label); return n; };

    /* ---- what the missions say has happened */
    function emit(type, e) {
      if (type === 'start') { const m = e.mission; setTimeout(() => { banner('Mission ' + (T.MISSIONS.indexOf(m) + 1) + ' of ' + T.MISSIONS.length, m.title, m.brief); radio(m.title, m.radio); }, 900); if (m.id === 'boat') G.hour = Math.min(G.hour < 6 ? 16 : G.hour, 17.5); }
      else if (type === 'step') { if (UI) { UI.goal.classList.add('new'); setTimeout(() => UI && UI.goal.classList.remove('new'), 1600); } snd.good(); }
      else if (type === 'got') give(e.items);
      else if (type === 'done') { const m = e.mission; G.tally.missions++; pop(R.award(G, m.points, 'Missions'), m.title, 'gold'); ranked(R.learn(G, m.xp)); give(m.give); radio(m.title, m.done); snd.good(); gen = false; holding = false; setTimeout(save, 600); }
      else if (type === 'end') setTimeout(ending, 2600);
      dirty = true;
    }
    function ranked(i) { if (!i) return; const K = R.RANKS[i]; banner('Rank', K.name, K.say || ''); snd.good(); }
    /** Things into the pack: list of [id, n]. → what would not go. */
    function give(list, quiet) {
      const out = []; for (const [id, n] of list || []) { const left = R.add(G, id, n); if (n - left > 0 && !quiet) toast('+' + (n - left) + ' ' + R.nameOf(id)); if (left) out.push([id, left]); }
      if (out.length) note(T.NOTES.full); dirty = true; Q.on('pack', { count: (id) => R.count(G, id) }); return out;
    }
    function toast(text) { if (!UI) return; const p = el('p', '', text); UI.got.prepend(p); while (UI.got.children.length > 6) UI.got.lastChild.remove(); setTimeout(() => p.remove(), 3000); }

    /* ---- the dead */
    function spawn(x, z, kind, opt) {
      if (Z.length >= 90) return null; const K = R.KINDS[kind], u = rnd(), cast = CASTS[kind] ? pick(CASTS[kind]) : u < .07 ? 61 : Math.floor(u * 9973) % 58;
      const q = { x, z, kind, hp: K.hp, alive: true, state: 'idle', home: [x, z], h: rnd() * TAU, gait: rnd() * 6, r: K.r, tall: K.h, look: CZ ? CZ.code(Math.floor(rnd() * 64), cast) : 0, big: !!K.big, gy: y(x, z), pace: .85 + .3 * rnd(), dead: true, ...opt }; Z.push(q); return q;
    }
    const okSpot = (q) => far(q, home) > 46 && !plan.camps.some((c) => far(q, c) < c.r + 12) && !surface.blocked(q.x, q.z, .45);
    function ring(r0, r1) { const L = spots.near(s.x, s.z, r1).filter((q) => far(q, s) > r0); for (let i = 0; i < 6 && L.length; i++) { const q = pick(L); if (okSpot(q)) return q; } return null; }
    /** More of them, from out of sight, making for where the player is. */
    function send(n, r0 = 55, r1 = 105) { let k = 0; for (let i = 0; i < n; i++) { const q = ring(r0, r1); if (!q) continue; const z = spawn(q.x + rnd() - .5, q.z + rnd() - .5, R.kindOf(G, rnd(), rnd())); if (z) { z.state = 'seek'; z.tx = s.x; z.tz = s.z; z.t = 0; k++; } } return k; }
    function director() {
      let n = 0; for (let i = Z.length - 1; i >= 0; i--) { const q = Z[i], l = far(q, s); if (!q.alive || l > (q.nest != null ? 300 : 150)) { if (q.alive && q.nest != null) continue; Z.splice(i, 1); continue; } if (q.nest == null && l < 115) n++; }
      const want = safe() ? 0 : Math.min(50, R.crowd(G, plan.districtAt(s.x, s.z))) + (holding ? 10 : 0); for (let i = 0; i < 3 && n + i < want; i++) { const q = ring(holding ? 34 : 44, 104); if (q) { const z = spawn(q.x, q.z, R.kindOf(G, rnd(), rnd())); if (z && holding) { z.state = 'seek'; z.tx = s.x; z.tz = s.z; } } }
      for (const N of plan.nests) {
        if (G.cleared[N.k]) continue; const l = far(N, s);
        if (!N.live && l < 135) { N.live = []; for (let i = 0; i < N.n; i++) { const a = rnd() * TAU, r = 2 + rnd() * N.r, x = N.x + Math.cos(a) * r, z = N.z + Math.sin(a) * r; if (surface.blocked(x, z, .5)) continue; const q = spawn(x, z, N.boss && !i ? 'brute' : R.kindOf(G, rnd() * 1.4, rnd()), { nest: N.k }); if (q) N.live.push(q); } }
        else if (N.live && l > 300) { for (const q of N.live) { const i = Z.indexOf(q); if (i >= 0) Z.splice(i, 1); } N.live = null; }
        else if (N.live && N.live.every((q) => !q.alive) && (N.live.length || l < 30)) { G.cleared[N.k] = 1; G.tally.nests++; N.live = null; pop(R.award(G, N.boss ? 1500 : 500, 'Nests'), 'Nest cleared', 'gold'); ranked(R.learn(G, 40)); snd.good(); }
      }
    }
    /** One of them, or one of the others, goes down where it stood. */
    function fell(q, ux = 0, uz = 0) { q.alive = false; if (!PH || !render.loose) return; const b = PH.rigid('person', q.x, q.gy, q.z, q.h, { variant: q.look, phase: -1.45 }); b.dead = q.dead ? DEAD * (q.big ? 2 : 1) : 0; b.v = [ux * 2.6, 1.5, uz * 2.6]; b.w = [uz * 3.2, (rnd() - .5) * 2, -ux * 3.2]; render.loose.add([b]); }
    function hit(q, by, ux, uz) {
      if (q.f) return hitMan(q, by, ux, uz); const res = R.strike(G, q, by); mark(by.head); dirty = true;
      if (!res.killed) { if (q.state !== 'chase') { q.state = 'chase'; q.t = 0; } if (!q.big) { const push = by.melee ? .8 : Math.min(.6, by.damage * .13), nx = q.x + ux * push, nz = q.z + uz * push; if (!wallAt(nx, nz)) { q.x = nx; q.z = nz; } q.hitT = by.melee ? .55 : .28; } return; }
      fell(q, ux, uz); pop(res.points, R.KINDS[q.kind].name + (by.head ? ' · head' : by.melee ? ' · bar' : by.road ? ' · road' : '') + (res.chain > 1 ? '  ×' + R.mult(G).toFixed(1) : '')); ranked(res.ranked); Q.on('kill', { kind: q.kind });
      const guns = R.ORDER.filter((k) => !R.WEAPONS[k].melee && G.weapons[k]); if (guns.length && !by.road && rnd() < .2) { const a = R.WEAPONS[pick(guns)].ammo; give([[a, a === '9mm' ? 3 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 2)]]); }
    }
    function mark(head) { if (!UI) return; UI.hit.className = 'df-hit on' + (head ? ' head' : ''); clearTimeout(mark.t); mark.t = setTimeout(() => UI && (UI.hit.className = 'df-hit'), 130); }
    function hurt(n, why) { if (ended || over) return; if (!pose.act) play1('hit', .45); snd.hurt(); UI.pain.classList.remove('on'); void UI.pain.offsetWidth; UI.pain.classList.add('on'); dirty = true; if (R.hurt(G, n)) die(why); }
    function die(why) {
      const lost = R.death(G).lost, n = sheet('You went down', 'dark'); n.append(el('small', '', why === 'shot' ? 'Shot' : 'Pulled down'), el('h2', '', 'You went down'), el('p', '', pick(T.NOTES.dead)), el('p', 'dim', (lost ? fmt(lost) + ' points lost. ' : '') + 'Half your ammunition and some of what you carried are gone.')); const b = button('Get up', 'go', close); b.dataset.first = 1; n.append(b);
      panel(n, { esc: false, onclose() { if (s.mode !== 'walk') d.querySelector('[data-mode=walk]')?.click(); s.x = home.x; s.z = home.z; s.y = y(home.x, home.z) + 1.7; s.yaw = home.h + Math.PI / 2; Z.length = 0; for (const N of plan.nests) N.live = null; G.hour = (G.hour + 3) % 24; skyT = 9; for (const k in G.standing) if (G.standing[k] < -24) G.standing[k] = -20; for (const m of men) m.angry = 0; save(); } });
    }

    /* ---- the other two groups */
    function spawnMan(f, x, z, post) { const q = { f, x, z, post, hp: f === 'cordon' ? 6 : 4.5, alive: true, state: 'post', h: post.h ?? rnd() * TAU, r: .4, tall: 1.8, look: CZ ? CZ.code(Math.floor(rnd() * 64), pick(CASTS[f])) : 0, gy: y(x, z), gait: 0 }; men.push(q); return q; }
    function provoke(f, n) { const was = R.attitude(G, f); R.shift(G, f, n); for (const m of men) if (m.f === f) m.angry = 45; if (was !== 'hostile' || n < -20) note(T.FACTIONS[f].name + ': ' + T.NOTES.hostile); dirty = true; }
    function hitMan(m, by, ux, uz) {
      mark(by.head); m.hp -= by.damage * (by.head ? 2.5 : 1); m.hitT = .3; provoke(m.f, -45); if (m.hp > 0) return;
      fell(m, ux, uz); G.tally.men++; G.fallen[m.f] = (G.fallen[m.f] || 0) + 1; pop(R.award(G, 180, 'Rivals'), T.FACTIONS[m.f].short); ranked(R.learn(G, 20)); give([[m.f === 'cordon' ? '9mm' : 'shell', 3 + Math.floor(rnd() * 5)]]);
    }
    function say(m, kind) { if ((m.said || 0) > clock || bubbles.length > 2) return; m.said = clock + 5; bubbles.push({ m, t: 3.2, text: pick(T.FACTIONS[m.f][kind]) }); if (kind === 'warn') note(T.FACTIONS[m.f].name + ': ' + T.NOTES.warned); }
    function tickMen(dt, me2) {
      for (let i = men.length - 1; i >= 0; i--) if (!men[i].alive) men.splice(i, 1);
      for (const m of men) {
        const C = plan.camps.find((c) => c.id === m.f), mood = R.attitude(G, m.f), l = far(m, s);
        A.man(m, dt, me2, {
          mood, inside: !m.roam && C && Math.hypot(s.x - C.cx, s.z - C.cz) < C.inner, blocked: wallAt, rnd,
          sees() { if ((m.seeT || 0) < clock) { m.seeT = clock + .35; m.see = A.sight((x, z) => surface.blocked(x, z, .2), m.x, m.z, s.x, s.z); } return m.see; },
          foe() { let best = null, b = 24; for (const q of Z) { if (!q.alive) continue; const v = far(q, m); if (v < b) { b = v; best = q; } } return best; },
          shoot(m2, z) { if (l < 90) { const a = hand({ x: m2.x, z: m2.z, gy: m2.gy || 0, yaw: m2.h + Math.PI / 2 }, 1), to = z ? [z.x, (z.gy || 0) + 1.3, z.z] : [s.x + (rnd() - .5) * 1.6, s.y - .5 + (rnd() - .5), s.z + (rnd() - .5) * 1.6]; trace(a, to); } if (l < 220) snd.shot(m2.f === 'cordon' ? 'rifle' : 'pistol', clamp(1.1 - l / 160, .08, .7)); if (z) { if (rnd() < .55) { z.hp -= 2.2; z.hitT = .15; if (z.hp <= 0) fell(z, Math.cos(m2.h), Math.sin(m2.h)); } return; } const p = A.hitChance(l, s.speed || 0, dark()) * (s.mode === 'drive' ? .5 : 1); if (rnd() < p) hurt(m2.f === 'cordon' ? 13 : 9, 'shot'); else render.fx && render.fx.sparks(s.x + (rnd() - .5) * 3, s.y - 1.2 + rnd(), s.z + (rnd() - .5) * 3); },
          say, provoke: () => provoke(m.f, -30),
        });
      }
    }
    function camps() {
      for (const C of plan.camps) {
        const l = far(C, s);
        if (!C.men && l < 200) { C.men = []; const posts = [{ x: C.gate.x + Math.cos(C.h + Math.PI / 2) * 2.2, z: C.gate.z + Math.sin(C.h + Math.PI / 2) * 2.2, h: C.h }, ...C.posts], n = Math.max(2, posts.length - (G.fallen[C.id] || 0)); for (let i = 0; i < n && i < posts.length; i++) C.men.push(spawnMan(C.id, posts[i].x, posts[i].z, posts[i])); }
        else if (C.men && l > 290) { for (const m of C.men) { const i = men.indexOf(m); if (i >= 0) men.splice(i, 1); } C.men = null; }
      }
      // a party of one group or the other, out in the town
      if (party && (party.every((m) => !m.alive) || far(party[0], s) > 230)) { for (const m of party) { const i = men.indexOf(m); if (i >= 0) men.splice(i, 1); } party = null; partyT = 80 + rnd() * 90; }
      if (!party && (partyT -= .25) < 0 && !safe() && G.day + Q.state.i > 1) { const q = ring(60, 100), f = rnd() < .5 ? 'cordon' : 'tally'; partyT = 40; if (q && !plan.camps.some((c) => far(c, s) < 220)) { const to = ring(18, 44) || q; party = [0, 1, 2].map((i) => { const m = spawnMan(f, q.x + i * 1.2, q.z + i * .8, { x: to.x + i * 1.6, z: to.z - i * 1.1 }); m.roam = true; return m; }); } }
    }

    /* ---- the weapon in hand: seen, heard, and what it does */
    const gunM = { mesh: null, x: 0, y: 0, z: 0, yaw: 0, tip: 0, roll: 0, scale: 1, hidden: true, clean: true }, flashM = { mesh: null, x: 0, y: 0, z: 0, yaw: 0, tip: 0, roll: 0, scale: 1, hidden: true }, tracers = [], manGuns = []; movers.push(gunM, flashM);
    const LONG = { pistol: .17, shotgun: .72, rifle: .86 };
    const GRIP = { scale: 1.2, bar: [0, 0, 0], pistol: [0, 0, 0], shotgun: [0, 0, 0], rifle: [0, 0, 0] }; // where each sits in the hand's slot (m: along, up, across)
    /* THE SURVIVOR. The player is a rigged figure (figures/survivor.glb: KayKit's hooded rogue, CC0, packed by tools/pack-kaykit.py)
     * with clips for what is done with a weapon. Its legs keep the engine's gait; over that, on everything from the spine up, are
     * laid a HOLD (how what is carried is held: a long gun in both hands, a pistol brought up when aimed) and an ACT (one shot,
     * one blow, a reload, a throw, a flinch), which plays once and fades. What is held is drawn at the right hand's slot. */
    const FIGURE = { name: 'The survivor', glb: 'figures/survivor.glb', height: 1.74, pace: 1.2, slots: ['handslot.r'],
      clips: { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', back: 'Walking_Backwards', aim1: '1H_Ranged_Aiming', shoot1: '1H_Ranged_Shoot', load1: '1H_Ranged_Reload', aim2: '2H_Ranged_Aiming', shoot2: '2H_Ranged_Shoot', load2: '2H_Ranged_Reload',
        ready: '2H_Melee_Idle', chop: '1H_Melee_Attack_Chop', chop2: '2H_Melee_Attack_Chop', kick: 'Unarmed_Melee_Attack_Kick', hit: 'Hit_A', throw: 'Throw', use: 'Interact', item: 'Use_Item' } };
    const pose = { hold: null, k: 0, act: null, t: 0, rate: 1, from: 0, to: 0 }, two = () => G.hold === 'shotgun' || G.hold === 'rifle';
    /** Play a clip once over the hold: `span`, the seconds it should take (its own length, with none); `from` and `to`, the part of it played (0–1). */
    function play1(act, span, from = 0, to = 1) { pose.act = act; pose.t = 0; pose.from = from; pose.to = to; pose.span = span || 0; }
    FIGURE.over = (M, gait, dt) => {
      const C = M.clips, F = root.OzoneFigure, mask = M.upper || (M.upper = F.maskFrom(M, /^spine$/)), Wp = R.held(G), gun = !Wp.melee, up = gun && (aiming || aimT > 0), want = !gun ? null : two() ? 'aim2' : up ? 'aim1' : null, out = [];
      if (want && want !== pose.hold) { pose.hold = want; } pose.k += ((want ? 1 : 0) - pose.k) * Math.min(1, dt * 12); pose.clock = (pose.clock || 0) + dt;
      if (pose.hold && pose.k > .01) out.push({ clip: C[pose.hold], time: pose.clock % C[pose.hold].dur, weight: pose.k * (two() && !up ? .999 : 1), mask });
      if (G.reloadT > 0 && gun) { if (!pose.loading) { pose.loading = true; play1(two() ? 'load2' : 'load1', G.reloadT); } } else pose.loading = false;
      if (pose.act) { const c = C[pose.act], len = c.dur * (pose.to - pose.from), span = pose.span || len; pose.t += dt; const f = pose.t / span;
        if (f >= 1) pose.act = null; else out.push({ clip: c, time: c.dur * (pose.from + (pose.to - pose.from) * f), weight: Math.min(1, f * span / .08, (1 - f) * span / .14), mask }); }
      return out;
    };
    /** Where the hand of one who is armed is: o { x, z, gy, yaw (0 north) }, k from carried (0) to aimed (1). */
    function hand(o, k, up = 0, f0 = 0) { const f = .43 + .19 * k + f0, u = 1.1 + .3 * k + up, r = .27 - .04 * k, sn = Math.sin(o.yaw), cs = Math.cos(o.yaw); return [o.x + sn * f + cs * r, o.gy + u, o.z - cs * f + sn * r]; }
    function trace(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz); if (len < 5 || tracers.length > 14) return; const m = { mesh: SH.tracer(), x: a[0], y: a[1], z: a[2], yaw: Math.atan2(dx, -dz), tip: -Math.asin(clamp(dy / len, -1, 1)), roll: 0, scale: 1 }; movers.push(m); tracers.push({ m, a, d: [dx / len, dy / len, dz / len], len, t: 2.2 }); }
    /* THE GLASS. Holding the right button (or C, which stays until pressed again) brings what is held up to the eye: a pistol or
     * a shotgun is looked along, over the shoulder and a little nearer; the rifle is looked through, from the eye, four times nearer,
     * and the wheel turns its glass from 2.5 to 8. Looked through, a shot goes where the cross is. */
    const first = () => !!keep.get('first', false), view = () => { keep.set('first', !first()); note(first() ? 'Through your own eyes.' : 'Over the shoulder.'); };
    const GLASS = [2.5, 4, 6, 8], NEAR = { pistol: 1.5, shotgun: 1.3 }, scoped = () => aiming && G.hold === 'rifle' && s.mode === 'walk' && G.reloadT <= 0 && !over;
    function look(dt) {
      const sc = scoped(), want = !aiming || s.mode !== 'walk' || over ? 1 : sc ? GLASS[glass] : NEAR[G.hold] || 1; zoom += (want - zoom) * Math.min(1, dt * 12); if (Math.abs(want - zoom) < .01) zoom = want; s.zoom = zoom; s.seeWalker = !first() && !(sc && zoom > 1.6);
      const on = sc && zoom > 1.6; if (UI.scoped !== on) { UI.scoped = on; d.classList.toggle('df-scoped', on); } if (on) { const t = GLASS[glass] + '×'; if (UI.power.textContent !== t) UI.power.textContent = t; }
    }
    function carry(dt) {
      aimT = Math.max(0, aimT - dt); swingT = Math.max(0, swingT - dt); bloom = Math.max(0, bloom - dt * 2.4); flashT = Math.max(0, flashT - dt);
      for (let i = tracers.length - 1; i >= 0; i--) { const q = tracers[i]; q.t += dt * 230; if (q.t >= q.len) { movers.splice(movers.indexOf(q.m), 1); tracers.splice(i, 1); continue; } q.m.x = q.a[0] + q.d[0] * q.t; q.m.y = q.a[1] + q.d[1] * q.t; q.m.z = q.a[2] + q.d[2] * q.t; }
      look(dt); const walk = s.mode === 'walk' && !ended, seen = walk && s.seeWalker !== false, Wp = R.held(G), up = !Wp.melee && (aiming || aimT > 0); raise += ((up ? 1 : 0) - raise) * Math.min(1, dt * 16);
      const own = walk && !seen && !UI.scoped; s.stance = !walk ? 0 : swingT > .2 ? 3 : up ? 2 : 1; gunM.hidden = !seen && !own; flashM.hidden = gunM.hidden || flashT <= 0; if (!walk) return;
      if (own) { gunM.axes = flashM.axes = null; // through one's own eyes: what is held is in the corner of the view, and comes to the middle when aimed
        fpK += ((aiming ? 1 : 0) - fpK) * Math.min(1, dt * 14); gunM.scale = 1; const raise = fpK, pt = clamp(s.pitch || 0, -1.3, 1.3), cp = Math.cos(pt), sp = Math.sin(pt), sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), F = [sn * cp, sp, -cs * cp], U = [-sn * sp, cp, cs * sp], Rt = [cs, 0, sn], bob = Math.sin(clock * 9) * Math.min(.012, Math.abs(s.speed || 0) * .004);
        const back = Wp.melee && swingT > .2, down = Wp.melee && !back && swingT > 0 ? swingT / .2 : 0, f = Wp.melee ? .5 + .15 * down : .5 - .1 * raise + (G.hold === 'pistol' ? .08 : 0) - kick * .03, r = Wp.melee ? .24 : .2 * (1 - raise), u = (Wp.melee ? -.42 + (back ? .3 : 0) : -.2 + .1 * raise - (G.reloadT > 0 ? .12 : 0)) + bob, e = [s.x, s.eyeY ?? s.y, s.z];
        const p = [0, 1, 2].map((i) => e[i] + F[i] * f + Rt[i] * r + U[i] * u), tip = -pt + (Wp.melee ? (back ? -.6 : .35 + 1.0 * down) : -kick * .1 + (G.reloadT > 0 ? .5 : 0));
        gunM.mesh = SH.weapon(G.hold); gunM.x = p[0]; gunM.y = p[1]; gunM.z = p[2]; gunM.yaw = s.yaw; gunM.tip = tip; const L = LONG[G.hold] || .2; muzzle = [p[0] + F[0] * L + U[0] * .045, p[1] + F[1] * L + U[1] * .045, p[2] + F[2] * L + U[2] * .045];
        if (!flashM.hidden) { flashM.mesh = flashM.mesh || SH.flash(); flashM.x = muzzle[0]; flashM.y = muzzle[1]; flashM.z = muzzle[2]; flashM.yaw = s.yaw; flashM.tip = tip; }
        const k = 1 + bloom * 1.3 + Math.min(.9, Math.abs(s.speed || 0) * .14) - (aiming ? .25 : 0); if (Math.abs(k - (UI.k || 0)) > .04) { UI.k = k; UI.cross.style.setProperty('--k', k.toFixed(2)); } return;
      }
      const H = s.playModel && s.playModel() && s.slots && s.slots['handslot.r'];
      if (H) { // in the survivor's hand: the slot's x is the way a held thing points, its y the way a blade stands
        const X = H.axes.slice(0, 3), Y = H.axes.slice(3, 6), Zs = H.axes.slice(6, 9), ax = [-Zs[0], -Zs[1], -Zs[2], Y[0], Y[1], Y[2], X[0], X[1], X[2]], k = GRIP.scale, g = GRIP[G.hold] || GRIP.bar, p = [0, 1, 2].map((i) => H.at[i] + X[i] * g[0] + Y[i] * g[1] + Zs[i] * g[2]);
        gunM.scale = k; gunM.mesh = SH.weapon(G.hold); gunM.x = p[0]; gunM.y = p[1]; gunM.z = p[2]; gunM.axes = ax; const L = (LONG[G.hold] || .2) * k; muzzle = [0, 1, 2].map((i) => p[i] + X[i] * L + Y[i] * .045 * k);
        if (!flashM.hidden) { flashM.mesh = flashM.mesh || SH.flash(); flashM.x = muzzle[0]; flashM.y = muzzle[1]; flashM.z = muzzle[2]; flashM.axes = ax; }
        const kk = 1 + bloom * 1.3 + Math.min(.9, Math.abs(s.speed || 0) * .14) - (aiming ? .25 : 0); if (Math.abs(kk - (UI.k || 0)) > .04) { UI.k = kk; UI.cross.style.setProperty('--k', kk.toFixed(2)); } return;
      }
      gunM.axes = flashM.axes = null;
      const o = { x: s.x, z: s.z, gy: s.y - 1.7, yaw: s.figureYaw ?? s.yaw }, sn = Math.sin(o.yaw), cs = Math.cos(o.yaw); let p, tip;
      if (Wp.melee) { const back = swingT > .2, down = !back && swingT > 0 ? swingT / .2 : 0; p = back ? hand(o, 0, .82, -.3) : hand(o, 0, -.1 * down, .12 * down); tip = back ? -.75 : .5 + 1.05 * down; }
      else { p = hand(o, raise, G.reloadT > 0 ? -.1 : 0); tip = (1 - raise) * .28 - raise * clamp(s.pitch || 0, -.6, .6) * .7 - kick * .14 + (G.reloadT > 0 ? .55 : 0); }
      gunM.scale = 1.2; gunM.mesh = SH.weapon(G.hold); gunM.x = p[0]; gunM.y = p[1]; gunM.z = p[2]; gunM.yaw = o.yaw; gunM.tip = tip;
      const L = LONG[G.hold] || .2, ct = Math.cos(tip), st = Math.sin(tip); muzzle = [p[0] + sn * ct * L, p[1] - st * L + .045, p[2] - cs * ct * L];
      if (!flashM.hidden) { flashM.mesh = flashM.mesh || SH.flash(); flashM.x = muzzle[0]; flashM.y = muzzle[1]; flashM.z = muzzle[2]; flashM.yaw = o.yaw; flashM.tip = tip; }
      if (!seen) { const v = render.view; if (v) muzzle = [v.x + Math.sin(v.yaw) * .5, v.y - .12, v.z - Math.cos(v.yaw) * .5]; }
      const k = 1 + bloom * 1.3 + Math.min(.9, Math.abs(s.speed || 0) * .14) - (aiming ? .25 : 0); if (Math.abs(k - (UI.k || 0)) > .04) { UI.k = k; UI.cross.style.setProperty('--k', k.toFixed(2)); }
    }
    /** What is under the cross: its name and how much is left of it, so that nobody is shot by mistake. */
    function target() {
      const v = render.view; let h = null; if (v && s.mode === 'walk' && !over) { const Wp = R.held(G), dir = [Math.sin(v.yaw) * v.cp, v.sp, -Math.cos(v.yaw) * v.cp], back = Math.hypot(s.x - v.x, s.z - v.z), from = [v.x + dir[0] * back, v.y + dir[1] * back, v.z + dir[2] * back], range = Math.min(Wp.melee ? 12 : Wp.range, 90); h = A.rayHit(from, dir, Z.concat(men), A.wall((x, z) => surface.blocked(x, z, .05), from, dir, range), .16); }
      const q = h && h.who, cls = !q ? '' : q.f && R.attitude(G, q.f) !== 'hostile' && !(q.angry > 0) ? ' other' : ' foe'; if (UI.crossCls !== cls) { UI.crossCls = cls; UI.cross.className = 'df-cross' + cls; } UI.target.hidden = !q; if (!q) return;
      const full = q.hp0 || (q.hp0 = Math.max(q.hp, q.kind ? R.KINDS[q.kind].hp : q.hp)), name = q.f ? T.FACTIONS[q.f].short + ' · ' + R.attitude(G, q.f) : R.KINDS[q.kind].name + (h.head ? ' · head' : ''); if (UI.tName.textContent !== name) UI.tName.textContent = name; UI.tBar.style.transform = 'scaleX(' + clamp(q.hp / full, 0, 1).toFixed(2) + ')'; UI.target.className = 'df-target' + cls;
    }
    /** A blow at whatever is within reach and ahead. */
    function blow(W, fx, fz) { let any = false; snd.swing(); for (const q of Z.concat(men)) { if (!q.alive) continue; const dx = q.x - s.x, dz = q.z - s.z, l = Math.hypot(dx, dz); if (l > W.range + q.r || l > .9 && (dx * fx + dz * fz) / l < Math.cos(W.arc)) continue; any = true; hit(q, { damage: W.damage, melee: true }, fx, fz); } if (any) snd.thud(); A.noise(Z, s.x, s.z, W.noise); swingT = .34; play1(R.held(G).melee ? 'chop' : 'kick', R.held(G).melee ? .5 : .6, R.held(G).melee ? .12 : .1, R.held(G).melee ? .75 : .8); UI.cross.classList.remove('swing'); void UI.cross.offsetWidth; UI.cross.classList.add('swing'); return any; }
    /** The bar, or the butt of whatever is held, without putting it away. */
    function bash() { if (!s || s.mode !== 'walk' || over || clock - lastBash < .6) return; lastBash = clock; const B = R.WEAPONS.bar; blow({ range: B.reach - .3, arc: B.arc, damage: B.damage * .8 * R.perks(G).damage, noise: B.noise }, Math.sin(s.yaw), -Math.cos(s.yaw)); dirty = true; }
    /** Nothing left for what is held: the next thing that will fire, or the bar. */
    function fallback() { const Wp = R.held(G), next = R.ORDER.slice().reverse().find((k) => G.weapons[k] && !R.WEAPONS[k].melee && ((G.mags[k] || 0) > 0 || G.ammo[R.WEAPONS[k].ammo] > 0)) || 'bar'; R.hold(G, next); snd.click(); note('No ' + R.AMMO[Wp.ammo].toLowerCase() + ' left: ' + R.WEAPONS[next].name.toLowerCase() + '.'); firing = false; dirty = true; }
    function fire() {
      const t = clock; if (!R.canFire(G, t)) { const Wp = R.held(G); if (!Wp.melee && !(G.mags[G.hold] > 0) && G.reloadT <= 0 && t - lastClick > .45) { lastClick = t; if (!G.ammo[Wp.ammo]) { fallback(); return; } snd.click(); R.reload(G); dirty = true; } return; }
      const f = R.fire(G, t), fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw); dirty = true; kick = 1;
      if (f.melee) { blow(f, fx, fz); return; }
      snd.shot(G.hold); UI.flash.classList.remove('on'); void UI.flash.offsetWidth; UI.flash.classList.add('on'); flashT = .07; flashM.roll = rnd() * TAU; flashM.scale = G.hold === 'shotgun' ? 1.6 : G.hold === 'rifle' ? 1.3 : 1; aimT = 1.8; play1(two() ? 'shoot2' : 'shoot1', Math.max(.16, Math.min(.5, R.held(G).every * .95)), .1, .7);
      const v = render.view, pt = Math.atan2(v.sp, v.cp), back = Math.hypot(s.x - v.x, s.z - v.z), list = Z.concat(men), steady = Math.abs(s.speed || 0) < .4, sc = scoped(), sway = (1 + Math.min(1.5, Math.abs(s.speed || 0) * .25)) * (1 + bloom * 1.4) * (sc ? .25 : aiming ? .45 : steady ? .7 : 1) * (G.hold === 'rifle' && !sc ? 5 : 1), assist = f.pellets > 1 ? .04 : sc ? .03 : aiming ? .1 : .16;
      bloom = Math.min(1, bloom + (f.pellets > 1 ? .6 : G.hold === 'rifle' ? .7 : .3));
      for (let i = 0; i < f.pellets; i++) {
        const a = v.yaw + (rnd() - .5) * 2 * f.spread * sway, p = pt + (rnd() - .5) * 2 * f.spread * sway, dir = [Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p)], from = [v.x + dir[0] * back, v.y + dir[1] * back, v.z + dir[2] * back];
        const w = A.wall((x, z) => surface.blocked(x, z, .05), from, dir, f.range), h = A.rayHit(from, dir, list, w, assist), l = h ? h.t : Math.min(w, 70), end = [from[0] + dir[0] * l, from[1] + dir[1] * l, from[2] + dir[2] * l];
        if (i < 3) trace(muzzle, end); if (h) { hit(h.who, { damage: f.damage, head: h.head }, dir[0], dir[2]); render.fx && i < 2 && render.fx.sparks(end[0], end[1], end[2]); } else if (render.fx && w < f.range) render.fx.sparks(end[0], end[1], end[2]);
      }
      A.noise(Z, s.x, s.z, f.noise); if (f.noise > 50 && clock > horde && rnd() < .13 + .12 * dark() && !safe()) { horde = clock + 28; if (send(3 + Math.floor(rnd() * 4))) note(T.NOTES.horde); }
    }
    function swap(by = 1) { aiming = false; const have = R.ORDER.filter((k) => G.weapons[k]), i = have.indexOf(G.hold); if (have.length < 2) return; R.hold(G, have[(i + by + have.length) % have.length]); snd.click(); dirty = true; }
    function heal() { const r = R.use(G, 'bandage') || R.use(G, 'medkit') || R.use(G, 'ration'); if (r) { play1('item', 1.1); toast('+' + r.healed + ' health'); snd.take(); } else note(G.hp >= R.perks(G).maxHp ? 'You are whole.' : 'Nothing to bind it with.'); dirty = true; }
    function throwIt(id) {
      if (s.mode !== 'walk' || !R.take(G, id)) { if (s.mode === 'walk') note('No ' + R.nameOf(id).toLowerCase() + '.'); return; } play1('throw', .7, .15, .85); const fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw); let l = id === 'flare' ? 13 : 11; while (l > 2 && surface.blocked(s.x + fx * l, s.z + fz * l, .3)) l -= 1.5; const x = s.x + fx * l, z = s.z + fz * l, gy = y(x, z); dirty = true; snd.swing();
      if (id === 'flare') { if (lure) movers.splice(movers.indexOf(lure.m), 1); const m = { mesh: SH.flare(), x, y: gy, z, yaw: rnd() * TAU, scale: 1 }; movers.push(m); lure = { x, z, y: gy, t: 40, m }; A.noise(Z, x, z, 60); }
      else { fires.push({ x, z, y: gy, t: 9, k: 0 }); snd.burn(); A.noise(Z, x, z, 35); }
    }
    function burning(dt) {
      if (lure && (lure.t -= dt) < 0) { movers.splice(movers.indexOf(lure.m), 1); lure = null; } if (lure && (lure.k = (lure.k || 0) + dt) > .6) { lure.k = 0; render.fx && render.fx.sparks(lure.x, lure.y + .15, lure.z); }
      for (let i = fires.length - 1; i >= 0; i--) { const f = fires[i]; f.t -= dt; if ((f.k += dt) > .5) { f.k = 0; for (const q of Z.concat(men)) if (q.alive && far(q, f) < 4.2) hit(q, { damage: 1.7 }, 0, 0); if (far(s, f) < 2.6 && s.mode === 'walk') hurt(5, 'fire'); } if (f.t < 0) fires.splice(i, 1); }
    }

    /* ---- what was left behind, the truck, the wrecks */
    function things() {
      for (const c of caches.near(s.x, s.z, 120)) { if (G.opened[c.k] || shown.has(c.k)) continue; const m = { mesh: SH.crate(c.kind, !!c.mark), x: c.x, y: y(c.x, c.z), z: c.z, yaw: plan.spots.length ? (c.k * 2.4) % TAU : 0, scale: 1 }; movers.push(m); shown.set(c.k, { c, m }); }
      for (const [k, q] of shown) if (G.opened[k] || far(q.c, s) > 150) { movers.splice(movers.indexOf(q.m), 1); shown.delete(k); }
      const L = render.life && render.life.sent; if (!L) return; for (const w of plan.wrecks) if (w.o && w.in && !L.includes(w.o)) w.gone = true; L.length = 0;
      const near = wrecks.near(s.x, s.z, 230).filter((w) => !w.gone).sort((a, b) => far(a, s) - far(b, s)).slice(0, 48); for (const w of plan.wrecks) w.in = false; for (const w of near) { w.o = w.o || { x: w.x, z: w.z, h: w.h, v: 0, variant: w.variant, model: Math.floor(w.u * 10) % 10, spin: 0 }; w.in = true; L.push(w.o); }
      if (G.truck && G.truckAt && s.mode !== 'drive') L.push(truckCar || (truckCar = { x: 0, z: 0, h: 0, v: 0, variant: 3, model: 7, spin: 0 })), Object.assign(truckCar, { x: G.truckAt.x, z: G.truckAt.z, h: (G.truckAt.yaw || 0) - Math.PI / 2 });
    } let truckCar = null;
    function search(c) {
      const rest = G.left[c.k], first = !rest, list = rest || (SPECIAL[c.kind] || R.loot(c.kind, plan.seed * 31 + c.k, R.HARD[G.hard].loot).map((q) => [q.id, q.n])), C = c.id && plan.places[c.id] && plan.places[c.id].camp;
      if (C && first && R.attitude(G, C) !== 'friendly') { provoke(C, -35); note('That was theirs. ' + T.FACTIONS[C].name + ' will remember it.', true); }
      const left = give(list); snd.take(); if (first) { G.tally.caches++; pop(R.award(G, c.mark ? 60 : 25, 'Salvage'), 'Salvage'); ranked(R.learn(G, 5)); if (c.saved) { G.tally.saved++; pop(R.award(G, 300, 'Survivors'), 'Survivor sent home', 'gold'); note(T.NOTES.rescued, true); } }
      if (left.length) G.left[c.k] = left; else { delete G.left[c.k]; G.opened[c.k] = 1; } if (c.id) Q.on('search', { id: c.id }); dirty = true;
    }
    function roadkill() { const v = Math.abs(s.speed || 0); if (v < 3.5) return; for (const q of Z) if (q.alive && far(q, s) < 1.9 + q.r) { hit(q, { damage: v * .45, road: true }, Math.sin(s.yaw), -Math.cos(s.yaw)); s.speed *= q.big ? .55 : .9; snd.thud(); } }

    /* ---- what can be done here (E) */
    function acts() {
      if (s.mode !== 'walk' || over) return null; const st = Q.step(), P = plan.places;
      if (st && st.do === 'give' && P[st.at] && far(P[st.at], s) < Math.max(9, P[st.at].r || 0)) {
        const fuel = Q.mission().id === 'spark'; if (R.count(G, st.item) >= (st.n || 1) && (!fuel || R.count(G, 'fuel') >= 1)) return { label: st.text, run() { R.take(G, st.item, st.n || 1); if (fuel) { R.take(G, 'fuel', 1); G.truck = true; G.tank = 100; G.truckAt = { x: home.x + Math.cos(home.h) * 3.2, z: home.z + Math.sin(home.h) * 3.2, yaw: home.h }; } if (Q.mission().id === 'air') { gen = true; A.noise(Z, s.x, s.z, 160); } Q.on('give', { id: st.at }); snd.good(); } };
      }
      let c = null, b = 2.7; for (const q of caches.near(s.x, s.z, 3)) { if (G.opened[q.k]) continue; const l = far(q, s); if (l < b) { b = l; c = q; } } if (c) return { label: G.left[c.k] ? 'Take the rest' : c.saved ? 'Search · somebody is in there' : 'Search', run: () => search(c) };
      for (const C of plan.camps) if (far(C.gate, s) < 6.5 && R.attitude(G, C.id) !== 'hostile' && !men.some((m) => m.f === C.id && m.state === 'fight')) return { label: 'Trade with ' + T.FACTIONS[C.id].name, run: () => trade(C.id) };
      if (G.truck && G.truckAt && far(G.truckAt, s) < 5.5) { if (G.tank < 60 && R.count(G, 'fuel')) return { label: 'Pour in a fuel can', run() { R.take(G, 'fuel'); G.tank = 100; snd.take(); dirty = true; } }; return { label: 'Drive', run: () => d.querySelector('[data-mode=drive]')?.click() }; }
      if (far(home, s) < 11 && G.drawn !== G.day && G.weapons.pistol) return { label: 'Draw the day’s ammunition', run() { G.drawn = G.day; const L = [['9mm', 14], ['bandage', 1]]; if (G.weapons.shotgun) L.push(['shell', 5]); if (G.weapons.rifle) L.push(['round', 4]); give(L); snd.take(); note('Ostrander: “That is the day’s. Make it count.”'); } };
      if (far(home, s) < 11 && (G.hour >= 19 || G.hour < 5)) return { label: 'Sleep until morning', run: sleep };
      return null;
    }
    function sleep() { if (!safe()) { note(T.NOTES.unsafe); return; } G.hour = 6.6; G.day++; G.tally.days++; G.hp = Math.min(R.perks(G).maxHp, G.hp + 45); for (const k in G.fallen) G.fallen[k] = 0; pop(R.award(G, 150 * G.day, 'Days'), 'Day ' + G.day, 'gold'); banner('Day ' + G.day, 'First light', T.NOTES.day); Z.length = 0; weather(); save(); dirty = true; }
    function act() { if (!doing || over) return; const q = doing; doing = null; UI.act.hidden = true; play1('use', .8); q.run(); dirty = true; }

    /* ---- panels: the pack, the journal, a trade, the end */
    function pack() {
      const n = sheet('Pack', 'wide'), body = el('div', 'df-pack'); const draw = () => {
        const P = R.perks(G), grid = el('div', 'df-slots'), say = el('p', 'df-say', 'Pick something.'); body.replaceChildren(el('h2', '', 'Pack'), el('small', '', G.pack.length + ' of ' + P.slots + ' pockets'));
        const Wp = el('div', 'df-row'); for (const k of R.ORDER) if (G.weapons[k]) { const w = R.WEAPONS[k], b = button(w.name + (w.ammo ? '  ' + (G.mags[k] || 0) + ' / ' + G.ammo[w.ammo] : ''), G.hold === k ? 'on' : '', () => { R.hold(G, k); draw(); }); Wp.append(b); } body.append(Wp);
        for (let i = 0; i < P.slots; i++) { const q = G.pack[i], b = el('button', 'slot' + (q ? '' : ' none')); b.type = 'button'; if (q) { const I = R.ITEMS[q.id]; b.append(el('b', '', I.name), el('i', '', '×' + q.n)); b.onclick = () => { const row = el('span', 'df-row'); say.replaceChildren(el('b', '', I.name), doc.createTextNode(' ' + I.say), row); if (I.heal) row.append(button('Use', '', () => { const r = R.use(G, q.id); if (r) snd.take(); draw(); })); if (!I.quest) row.append(button('Drop one', '', () => { R.take(G, q.id, 1); draw(); })); }; } else b.disabled = true; grid.append(b); }
        const mk = el('div', 'df-row'); for (const r of R.RECIPES) { const b = button('Make ' + R.nameOf(r.make).toLowerCase() + ' (' + Object.entries(r.from).map(([k, v]) => v + ' ' + R.nameOf(k).toLowerCase()).join(' + ') + ')', '', () => { if (R.craft(G, r)) snd.take(); draw(); }); b.disabled = !R.canCraft(G, r); mk.append(b); }
        const done = button('Close', 'go', close); done.dataset.first = 1; body.append(grid, say, el('h3', '', 'Make'), mk, done); dirty = true;
      }; draw(); n.append(body); panel(n, { onclose: () => Q.on('pack', { count: (id) => R.count(G, id) }) });
    }
    function journal() {
      const n = sheet('Journal', 'wide'), m = Q.mission(), gl = Q.goal(), P = R.perks(G), rk = R.rank(G), nx = R.RANKS[rk + 1], list = el('dl'), row = (a, b) => list.append(el('dt', '', a), el('dd', '', String(b)));
      n.append(el('small', '', me.name + ' · ' + R.RANKS[rk].name + (nx ? ' · ' + (nx.xp - G.xp) + ' to ' + nx.name : '')), el('h2', '', m ? m.title : 'After the boat'), el('p', '', m ? m.brief : T.ENDING.after)); if (gl) n.append(el('p', 'now', gl.text + (gl.count ? '  ·  ' + gl.count : '')));
      n.append(el('h3', '', 'The others')); for (const f in T.FACTIONS) { const F = T.FACTIONS[f], p = el('p', 'df-fac'), a = R.attitude(G, f), i = el('i'); i.style.background = F.colour; p.append(i, el('b', '', F.name + ' · ' + ({ hostile: 'Shoot on sight', wary: 'Wary: keep outside the gate', friendly: 'You may come in' })[a] + ' (' + G.standing[f] + ')'), doc.createTextNode(' ' + F.say)); n.append(p); }
      n.append(el('h3', '', 'The count')); row('Score', fmt(G.score)); row('Day', G.day); row('The fallen put down', G.tally.kills); row('To the head', G.tally.heads); row('With the bar', G.tally.melee); row('Best run', G.tally.best); row('Nests cleared', G.tally.nests + ' of ' + plan.nests.length); row('Caches searched', G.tally.caches); row('Survivors sent home', G.tally.saved); row('Times carried back', G.tally.deaths); if (G.tally.shots) row('Shots that struck', Math.round(100 * Math.min(1, G.tally.hits / G.tally.shots)) + '%'); row('Health, pockets', P.maxHp + ', ' + P.slots); n.append(list);
      const more = el('details'); more.append(el('summary', '', 'How it came to this')); for (const t of T.BACKSTORY) more.append(el('p', '', t)); n.append(more); const done = button('Close', 'go', close); done.dataset.first = 1; n.append(done); panel(n);
    }
    function trade(f) {
      const n = sheet(T.FACTIONS[f].name, 'wide'), body = el('div'), F = T.FACTIONS[f], X = R.TRADE[f]; let said = F.gate + ': “' + pick(F.calm) + '”'; const draw = () => {
        const sell = el('div', 'df-col'), buy = el('div', 'df-col'); body.replaceChildren(el('small', '', F.camp + ' · ' + R.attitude(G, f) + ' (' + G.standing[f] + ')'), el('h2', '', F.name), el('p', '', said), el('p', 'now', 'You carry ' + R.count(G, 'ration') + ' rations.'));
        X.sells.forEach((q, i) => { const b = button(q.n + ' × ' + R.nameOf(q.id) + ' for ' + q.cost + ' rations', '', () => { const r = R.buy(G, f, i); said = r === 'ok' ? 'Done.' : r === 'poor' ? 'Not enough rations.' : 'You cannot carry that.'; if (r === 'ok') snd.take(); draw(); }); b.disabled = R.count(G, 'ration') < q.cost; buy.append(b); });
        X.takes.forEach((q, i) => { const b = button('Give ' + q.n + ' ' + R.nameOf(q.id).toLowerCase() + ' for ' + q.gives + ' ration', '', () => { const r = R.sell(G, f, i); said = r === 'ok' ? 'Counted.' : 'You do not have that.'; if (r === 'ok') snd.take(); draw(); }); b.disabled = R.count(G, q.id) < q.n; sell.append(b); });
        { const q = X.gift, b = button('Make a present of ' + q.n + ' ' + R.nameOf(q.id).toLowerCase() + ' (they think better of you)', '', () => { said = R.gift(G, f) === 'ok' ? 'That will be remembered.' : 'You do not have that.'; draw(); }); b.disabled = R.count(G, q.id) < q.n; sell.append(b); }
        const cols = el('div', 'df-cols'); cols.append(buy, sell); const done = button('Walk away', 'go', close); done.dataset.first = 1; body.append(cols, done); dirty = true;
      }; draw(); n.append(body); panel(n, { onclose: () => Q.on('pack', { count: (id) => R.count(G, id) }) });
    }
    function ending() {
      if (ended) return; ended = true; G.won = true; R.award(G, 5000 + 400 * G.tally.saved, 'The boat'); const pages = T.ENDING.text; const turn = (i) => {
        const n = sheet(T.ENDING.title, 'dark end'); n.append(el('small', '', 'Day ' + G.day), el('h2', '', T.ENDING.title), el('p', '', pages[i])); if (i < pages.length - 1) n.append(button('Go on', 'go', () => { close(); turn(i + 1); })); else n.append(button('Go on', 'go', () => { close(); card(); })); panel(n, { esc: false });
      }; turn(0); save();
    }
    function card() {
      const gr = R.grade(G.score), n = sheet('Final count', 'dark end'), list = el('dl'); n.append(el('small', '', me.name + ' · ' + R.HARD[G.hard].name), el('h2', '', gr.letter + ' · ' + gr.name), el('p', 'df-total', fmt(G.score)));
      for (const [k, v] of Object.entries(G.board).sort((a, b) => b[1] - a[1])) list.append(el('dt', '', k), el('dd', '', fmt(v))); n.append(list, el('p', 'dim', T.ENDING.after)); const best = keep.get('best', 0); if (G.score > best) keep.set('best', G.score);
      const B = el('div', 'df-row'); B.append(button('Stay on the island', 'go', () => { close(); ended = false; }), button('Back to the door', '', () => { close(); d.close(); })); n.append(B); panel(n, { esc: false });
    }
    function menu() {
      if (over) { if (over.menu) close(); return; } const n = sheet('Paused'), B = el('div', 'df-col'); n.append(el('small', '', 'Day ' + G.day + ' · ' + R.RANKS[R.rank(G)].name), el('h2', '', 'Deadfall'), el('p', 'df-total', fmt(G.score)));
      const go = button('Keep going', 'go', close); go.dataset.first = 1; const mute = () => 'Sound: ' + (keep.get('mute', false) ? 'off' : 'on'), mb = button(mute(), '', () => { keep.set('mute', !keep.get('mute', false)); mb.textContent = mute(); });
      const order = ['balanced', 'sharp', 'fast'], pic = () => 'Picture: ' + gfx().name, pb = button(pic(), '', () => { keep.set('gfx', order[(order.indexOf(keep.get('gfx', 'balanced')) + 1) % 3]); hooks.quality = gfx(); pb.textContent = pic(); }); pb.title = 'Sharp draws more of the screen’s own pixels; Fast draws fewer and holds a higher rate.';
      const vw = () => 'View: ' + (first() ? 'first person' : 'third person'), vb = button(vw(), '', () => { view(); vb.textContent = vw(); });
      B.append(go, button('Journal', '', () => { close(); journal(); }), button('Pack', '', () => { close(); pack(); }), button('Map', '', () => { close(); openMap(); }), vb, pb, mb, button('Save and leave the island', '', () => { close(); d.close(); }), button('All games', '', () => { close(); save(); root.location.href = 'games/'; })); let seen = ''; try { const c = canvasOf(), q = root.OzoneQuality && root.OzoneQuality.state('island'), gl = c.getContext('webgl2'), x = gl && gl.getExtension('WEBGL_debug_renderer_info'); seen = 'Drawing ' + c.width + ' × ' + c.height + (q && q.fps ? ' at ' + Math.round(q.fps) + ' frames a second' : '') + (x ? ' · ' + gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''); } catch (e) { /* not told */ }
      n.append(B, el('p', 'dim', hooks.tips('walk') + ' · Shift run · Q next weapon · H bind · G flare · B firebomb · J journal. Aimed, the rifle is looked through: the wheel turns its glass from 2.5 to 8 times.'), el('p', 'dim df-seen', seen)); panel(n); over.menu = true;
    }

    /* ---- where to: over the picture, and on the maps */
    const pool = []; function project(x, h, z) { const v = render.view; if (!v) return null; const dx = x - v.x, dy = h - v.y, dz = z - v.z, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), f = dx * sn - dz * cs, r = dx * cs + dz * sn, q = f * v.cp + dy * v.sp, up = dy * v.cp - f * v.sp; if (q < .3) return null; return { x: .5 + .5 * v.k * r / q / v.asp, y: .5 - .5 * v.k * up / q, d: q }; }
    function marks() {
      let n = 0; const put = (x, h, z, cls, label, glyph) => { const p = project(x, h, z); if (!p || p.x < -.04 || p.x > 1.04 || p.y < -.04 || p.y > 1.02) return; let m = pool[n]; if (!m) { m = pool[n] = { e: el('div', 'df-mark') }; m.e.append(el('i'), el('span')); UI.marks.append(m.e); } if (m.cls !== cls) { m.cls = cls; m.e.className = 'df-mark ' + cls; } if (m.label !== label) { m.label = label; m.e.lastChild.textContent = label; } m.e.style.transform = 'translate(' + (p.x * UI.w).toFixed(1) + 'px,' + Math.max(22, p.y * UI.h).toFixed(1) + 'px) translate(-50%,-100%)'; if (m.off) { m.off = false; m.e.hidden = false; } n++; };
      if (goal && goal.x != null) { const l = far(goal, s); if (l > 4) put(goal.x, (goal.gy ?? (goal.gy = y(goal.x, goal.z))) + (l > 60 ? 6 + l * .03 : 2.6), goal.z, 'goal', l < 995 ? Math.round(l) + ' m' : (l / 1000).toFixed(1) + ' km'); }
      for (const q of shown.values()) { const l = far(q.c, s); if (l < (q.c.mark ? 90 : 16)) put(q.c.x, q.m.y + 1.25, q.c.z, q.c.mark ? 'cache key' : 'cache', ''); }
      for (const C of plan.camps) { const l = far(C, s); if (l < 240 && l > 9) put(C.gate.x, y(C.gate.x, C.gate.z) + 4.2, C.gate.z, 'camp ' + C.id, T.FACTIONS[C.id].camp); }
      if (G.truck && G.truckAt && s.mode === 'walk' && far(G.truckAt, s) > 7) put(G.truckAt.x, y(G.truckAt.x, G.truckAt.z) + 3, G.truckAt.z, 'truck', 'Truck');
      for (const b of bubbles) put(b.m.x, b.m.gy + 2.2, b.m.z, 'say ' + b.m.f, b.text);
      for (let i = n; i < pool.length; i++) if (!pool[i].off) { pool[i].off = true; pool[i].e.hidden = true; }
    }
    function refresh() {
      const gl = Q.goal(); let to = null; if (gl) { const st = Q.step(), ids = Array.isArray(gl.at) ? gl.at.filter((id) => !gl.found[id]) : gl.at ? [gl.at] : st.alt ? [st.alt] : []; let b = 1e9; for (const id of ids) { const p = plan.places[id]; if (!p) continue; const l = far(p, s); if (l < b) { b = l; to = p; } } }
      const same = goal && to && goal.x === to.x && goal.z === to.z; goal = gl ? { ...gl, x: to ? to.x : null, z: to ? to.z : null, gy: same ? goal.gy : undefined } : null; UI.goal.hidden = !gl; if (!gl) return; if (UI.t !== gl.title) UI.title.textContent = UI.t = gl.title; const text = gl.text + (gl.count ? '  ·  ' + gl.count : ''); if (UI.x !== text) UI.text.textContent = UI.x = text;
      UI.bar.hidden = gl.progress == null; if (gl.progress != null) UI.bar.firstChild.style.transform = 'scaleX(' + gl.progress.toFixed(3) + ')';
    }
    function needle() { let t = '', turn = null; if (goal && goal.x != null) { const b = W.bearing(s.x, s.z, goal.x, goal.z); turn = b.a - (render.view ? render.view.yaw : s.yaw); t = b.d < Math.max(5, goal.r || 0) ? 'Here' : W.course(b); } if (UI.far.textContent !== t) UI.far.textContent = t; UI.arrow.style.visibility = turn == null ? 'hidden' : ''; if (turn != null) UI.arrow.style.transform = 'rotate(' + (turn * 180 / Math.PI).toFixed(0) + 'deg)'; }
    function mapMarks(all) {
      const L = [{ x: home.x, z: home.z, kind: 'home', label: T.PLACES.home, far: true }]; for (const C of plan.camps) L.push({ x: C.x, z: C.z, kind: C.id, label: T.FACTIONS[C.id].camp, far: all });
      if (all) { for (const N of plan.nests) if (!G.cleared[N.k] && (N.seen || N.boss)) L.push({ x: N.x, z: N.z, kind: 'nest', label: '' }); L.push({ x: plan.places.mast.x, z: plan.places.mast.z, kind: 'place', label: T.PLACES.mast }, { x: plan.places.pier.x, z: plan.places.pier.z, kind: 'place', label: T.PLACES.pier }); }
      else { for (const q of shown.values()) L.push({ x: q.c.x, z: q.c.z, kind: 'cache' }); for (const q of Z) if (q.alive && q.state === 'chase') L.push({ x: q.x, z: q.z, kind: 'dead' }); for (const m of men) if (m.alive) L.push({ x: m.x, z: m.z, kind: m.f, colour: T.FACTIONS[m.f].colour + 'cc' }); }
      if (G.truck && G.truckAt) L.push({ x: G.truckAt.x, z: G.truckAt.z, kind: 'truck', label: all ? 'Truck' : '', far: true }); if (goal && goal.x != null) L.push({ x: goal.x, z: goal.z, kind: 'goal', label: all ? goal.title : '', far: true }); return L;
    }
    function openMap() { if (!s || over) return; hooks.paused = true; firing = false; doc.exitPointerLock && doc.pointerLockElement && doc.exitPointerLock(); map.open(d, { x: s.x, z: s.z, yaw: s.yaw }, mapMarks(true), [['goal', 'What is asked'], ['home', 'The Cannery'], ['cordon', 'The Cordon'], ['tally', 'The Tallymen'], ['nest', 'A nest you have seen'], ['truck', 'The truck']], () => { hooks.paused = !!over; canvasOf()?.focus({ preventScroll: true }); }); }

    /* ---- how one is doing: the corner of the screen */
    function paint() {
      dirty = false; const P = R.perks(G), Wp = R.held(G), h = Math.floor(G.hour), mn = Math.floor((G.hour - h) * 60), set = (e, t) => { if (e.textContent !== t) e.textContent = t; };
      UI.hp.firstChild.style.transform = 'scaleX(' + clamp(G.hp / P.maxHp, 0, 1).toFixed(3) + ')'; UI.hp.classList.toggle('low', G.hp < P.maxHp * .3); set(UI.hpN, String(Math.ceil(G.hp)));
      set(UI.weapon, Wp.name); const dry = !Wp.melee && !(G.mags[G.hold] > 0) && !G.ammo[Wp.ammo]; set(UI.ammo, Wp.melee ? '' : G.reloadT > 0 ? 'reloading' : dry ? 'empty' : (G.mags[G.hold] || 0) + ' / ' + G.ammo[Wp.ammo]); UI.ammo.classList.toggle('dry', dry);
      const arms = R.ORDER.filter((k) => G.weapons[k]).map((k) => { const K = R.WEAPONS[k], n = K.melee ? '' : ' ' + ((G.mags[k] || 0) + G.ammo[K.ammo]); return (k === G.hold ? '>' : K.melee || n !== ' 0' ? '' : '!') + (R.ORDER.indexOf(k) + 1) + ' ' + k + n; }).join('|'); if (UI.armsT !== arms) { UI.armsT = arms; UI.arms.replaceChildren(...arms.split('|').map((t) => el('span', t[0] === '>' ? 'on' : t[0] === '!' ? 'out' : '', t.replace(/^[>!]/, '')))); } set(UI.score, fmt(G.score)); UI.chain.hidden = G.chain < 2; if (G.chain > 1) set(UI.chain, G.chain + ' in a row  ×' + R.mult(G).toFixed(1));
      set(UI.day, 'Day ' + G.day + ' · ' + String(h).padStart(2, '0') + ':' + String(mn - mn % 10).padStart(2, '0') + (dark() > .5 ? ' · night' : '')); set(UI.rank, R.RANKS[R.rank(G)].name);
      set(UI.items, [['bandage', 'Bandage'], ['medkit', 'Kit'], ['ration', 'Ration'], ['flare', 'Flare'], ['firebomb', 'Firebomb']].filter(([k]) => R.count(G, k)).map(([k, nm]) => nm + ' ' + R.count(G, k)).join('  ·  ') + (G.truck ? '  ·  Tank ' + Math.round(G.tank) + '%' : ''));
      for (const f in T.FACTIONS) { const e = UI.fac[f]; e.className = 'df-chip ' + R.attitude(G, f); }
    }

    /* ---- the hooks of islandflight.js */
    function slowTick() {
      director(); camps(); things(); for (const N of plan.nests) if (!N.seen && far(N, s) < 90) N.seen = G['n' + N.k] = 1;
      const st = Q.step(); if (st) { const P = plan.places; if (st.do === 'reach' && P[st.at] && far(P[st.at], s) < (st.r || 8)) Q.on('at', { id: st.at }); else if (st.do === 'search') { for (const id of st.at) { const c = plan.caches.find((q) => q.id === id); if (c && G.opened[c.k] && !Q.state.found[id]) { Q.on('search', { id }); break; } } } else if (st.do === 'clear') { const N = plan.nests.find((q) => q.id === st.at); if (!N || G.cleared[N.k]) Q.on('clear', { id: st.at }); } else if (st.do === 'have') Q.on('pack', { count: (id) => R.count(G, id) }); }
      refresh(); doing = acts(); const t = doing ? doing.label : ''; UI.act.hidden = !doing; if (doing && UI.act.dataset.t !== t) { UI.act.dataset.t = t; UI.act.lastChild.textContent = t; }
      UI.w = d.clientWidth; UI.h = d.clientHeight; const ph = R.phase(G.hour); if (ph !== phase) { phase = ph; if (ph === 'night') { note(T.NOTES.night, true); if (!safe()) setTimeout(() => { if (!hooks.paused && send(8, 60, 110)) note(T.NOTES.hordeNight, true); }, 20000); } else if (ph === 'day') note(T.NOTES.day); }
      if ((skyT += .25) > 2.5 && s.skyAt) { skyT = 0; s.skyAt(G.hour); } UI.safe.hidden = !(far(s, home) < home.r); if (rnd() < .06 && Z.some((q) => q.alive && far(q, s) < 22)) snd.groan(.8);
      if ((chatT -= .25) < 0 && !radios.length && G.chat < T.CHATTER.length && !over) { chatT = 150 + rnd() * 80; radio('On the set', T.CHATTER[G.chat++]); } if (clock - saved > 20) save(); dirty = true;
    }
    function buffers() {
      const n = Z.length + men.length; if (led.length !== n * 6) led = new Float32Array(n * 6); let j = 0, k = 0;
      for (const q of Z.concat(men)) { if (q.moved && (k++ + Math.floor(clock * 30)) % 4 === 0 || q.gy == null) q.gy = y(q.x, q.z); if (!q.alive) { led[j + 1] = -999; j += 6; continue; } led[j] = q.x; led[j + 1] = q.gy; led[j + 2] = q.z; led[j + 3] = q.h + (q.dead ? DEAD * (q.big ? 2 : 1) : q.f ? ARM * (q.aim ? 2 : 1) : 0); led[j + 4] = q.look; led[j + 5] = q.moved ? q.gait : -1; j += 6; }
      let g = 0; for (const m of men) { if (!m.alive || far(m, s) > 70) continue; let M = manGuns[g]; if (!M) { M = manGuns[g] = { mesh: null, x: 0, y: 0, z: 0, yaw: 0, tip: 0, roll: 0, scale: 1.15, clean: true }; movers.push(M); } g++; const yw = m.h + Math.PI / 2, p = hand({ x: m.x, z: m.z, gy: m.gy || 0, yaw: yw }, m.aim ? 1 : 0); M.mesh = SH.weapon(m.f === 'cordon' ? 'rifle' : 'shotgun'); M.x = p[0]; M.y = p[1]; M.z = p[2]; M.yaw = yw; M.tip = m.aim ? 0 : .3; M.hidden = false; } for (; g < manGuns.length; g++) manGuns[g].hidden = true;
      render.led = led; const E = fires.map((f) => ({ kind: 'fire', x: f.x, y: f.y + .2, z: f.z })); if (lure) E.push({ kind: 'steam', x: lure.x, y: lure.y + .3, z: lure.z }); if (gen) E.push({ kind: 'plume', x: plan.places.mast.x + 10, y: y(plan.places.mast.x + 10, plan.places.mast.z) + 2, z: plan.places.mast.z });
      for (const C of plan.camps) if (far(C, s) < 170) E.push({ kind: 'fire', x: C.gate.x + Math.cos(C.h) * -1 + Math.cos(C.h + Math.PI / 2) * -6, y: (C.gy ?? (C.gy = y(C.gate.x, C.gate.z))) + .9, z: C.gate.z + Math.sin(C.h) * -1 + Math.sin(C.h + Math.PI / 2) * -6 }); render.emitters = E;
    }
    const hooks = {
      paused: false, ruin: 1, aim: true, modes: ['walk', 'drive'], cast: me.who, figure: FIGURE, vehicle: 'raptor', sky: wx(), quality: gfx(),
      tips: (m) => (m === 'drive' ? 'WASD drive · Space brake · Mouse look · M map · 1 walk' : 'WASD move · Click or F fire · Right button or C aim · V strike · R reload · 1–4 weapon · T view · E use · Tab pack · M map'),
      can(mode) { if (mode !== 'drive') return true; if (!G.truck) { note(T.NOTES.noTruck); return false; } if (G.tank <= 0) { note(T.NOTES.noFuel); return false; } if (!G.truckAt || far(G.truckAt, s) > 9) { note('The truck is ' + W.course(W.bearing(s.x, s.z, G.truckAt.x, G.truckAt.z)) + ' of here.'); return false; } return true; },
      lane: () => (G.truckAt ? { x: G.truckAt.x, z: G.truckAt.z, yaw: G.truckAt.yaw || 0 } : null),
      at(surf) { surface = surf; const q = o.at; if (q && !surf.blocked(q.x, q.z, .5)) return { x: q.x, z: q.z, yaw: q.yaw || 0, mode: 'walk' }; return { x: home.x + Math.cos(home.h) * 3, z: home.z + Math.sin(home.h) * 3, yaw: home.h + Math.PI / 2, mode: 'walk' }; },
      frame(dt, st, r) {
        s = st; render = r; if (!UI) return; r.movers = movers; s.shoulder = .6; if (dt <= 0) return; clock += dt; if (R.tick(G, dt) === 'day') { for (const k in G.fallen) G.fallen[k] = 0; pop(R.award(G, 150 * G.day, 'Days'), 'Day ' + G.day, 'gold'); banner('Day ' + G.day, 'First light', T.NOTES.day); weather(); } if (G.reloadT > 0 || G.chainT > 0) dirty = true;
        if (firing && s.mode === 'walk') fire(); if (kick > 0) { kick = Math.max(0, kick - dt * 7); } carry(dt); if ((tgt = (tgt + 1) % 4) === 0) target();
        if (s.mode !== lastMode) { if (lastMode === 'drive') G.truckAt = { x: s.x - Math.cos(s.yaw) * 2.3, z: s.z - Math.sin(s.yaw) * 2.3, yaw: s.yaw }; lastMode = s.mode; dirty = true; d.classList.toggle('df-driving', s.mode === 'drive'); }
        if (s.mode === 'drive') { G.tank = Math.max(0, G.tank - Math.abs(s.speed || 0) * dt * .011); roadkill(); if (G.tank <= 0) { note(T.NOTES.noFuel, true); d.querySelector('[data-mode=walk]')?.click(); } }
        const me2 = { x: s.x, z: s.z, safe: safe(), mode: s.mode }, night = dark();
        for (const q of Z) if (q.alive) A.dead(q, dt, me2, { K: R.KINDS[q.kind], blocked: wallAt, night, lure, rnd, bite: (z) => hurt(R.KINDS[z.kind].dmg * (s.mode === 'drive' ? .35 : 1), 'bite'), call: (z) => { if (A.noise(Z, z.x, z.z, 70) > 2) note('A caller. The rest have heard it.'); snd.groan(2.4); } });
        tickMen(dt, me2); burning(dt); for (const b of bubbles) b.t -= dt; while (bubbles.length && bubbles[0].t <= 0) bubbles.shift();
        const st2 = Q.step(); holding = !!(st2 && st2.do === 'hold' && plan.places[st2.at] && far(plan.places[st2.at], s) < st2.r); if (st2 && st2.do === 'hold') { Q.tick(dt, holding); dirty = true; }
        buffers(); slow += dt; if (slow > .25) { slow = 0; slowTick(); } needle(); marks(); if (dirty) paint();
      },
      chart(c, st) { const n = clock; if (n - (hooks.drawn || -1) < .12) return; hooks.drawn = n; map.small(c, { x: st.x, z: st.z, yaw: render && render.view ? render.view.yaw : st.yaw }, mapMarks(false)); },
      map: openMap, menu,
      key(e) {
        if (map.isOpen) { if (['Escape', 'KeyM'].includes(e.code) && !e.repeat) map.shut(); return true; }
        if (over) { if (e.code === 'Escape') { if (!e.repeat && over.esc !== false) close(); return true; } return !['Tab', 'Enter', 'Space'].includes(e.code); }
        if (e.code === 'KeyF') { if (s.mode === 'walk') firing = true; return true; } if (e.repeat) return ['KeyR', 'KeyQ', 'KeyE', 'KeyG', 'KeyB', 'KeyH', 'KeyV', 'KeyC', 'Tab'].includes(e.code) || s.mode === 'walk' && /^Digit[1-4]$/.test(e.code);
        if (s.mode === 'walk' && /^Digit[1-4]$/.test(e.code)) { const id = R.ORDER[+e.code[5] - 1]; if (!G.weapons[id]) note('No ' + R.WEAPONS[id].name.toLowerCase() + ' yet.'); else if (R.hold(G, id)) snd.click(); dirty = true; return true; }
        switch (e.code) { case 'KeyR': if (R.reload(G)) snd.click(); dirty = true; return true; case 'KeyQ': swap(); return true; case 'KeyV': bash(); return true; case 'KeyC': aiming = !aiming; return true; case 'KeyT': view(); return true; case 'KeyE': if (doing) act(); return true; case 'KeyG': throwIt('flare'); return true; case 'KeyB': throwIt('firebomb'); return true; case 'KeyH': heal(); return true; case 'KeyM': openMap(); return true; case 'KeyJ': journal(); return true; case 'Tab': case 'KeyI': pack(); return true; default: return false; }
      },
      on() {}, tick() {},
    };

    /* ---- saving */
    function snapshot() { if (!s) return null; const m = Q.mission(); return { v: 1, version: root.OZONE_VERSION, when: Date.now(), seed: o.seed, who: me.id, G, quest: Q.state, at: { x: +s.x.toFixed(2), z: +s.z.toFixed(2), yaw: +s.yaw.toFixed(3) }, head: { title: m ? m.title : 'After the boat', day: G.day, score: G.score, rank: R.RANKS[R.rank(G)].name } }; }
    function save() { saved = clock; const q = snapshot(); if (!q) return false; if (s.mode === 'drive') G.truckAt = { x: s.x, z: s.z, yaw: s.yaw }; keep.set('save', q); if (G.score > keep.get('best', 0)) keep.set('best', G.score); return true; }

    function attach(dialog) {
      d = dialog; d.classList.add('df-on'); UI = { w: d.clientWidth, h: d.clientHeight, fac: {} }; const add = (cls, tag = 'div') => { const e = el(tag, cls); d.append(e); return e; };
      UI.marks = add('df-marks'); UI.marks.setAttribute('aria-hidden', 'true'); UI.pain = add('df-pain'); UI.flash = add('df-flash'); UI.cross = add('df-cross'); UI.hit = add('df-hit'); UI.target = add('df-target'); UI.tName = el('span'); const tb0 = el('i'); UI.tBar = el('b'); tb0.append(UI.tBar); UI.target.append(UI.tName, tb0); UI.target.hidden = true; const sco = add('df-scope'); UI.power = el('span'); sco.append(el('i'), UI.power);
      const stat = add('df-stat'); UI.hp = el('div', 'df-hp'); UI.hp.append(el('i')); UI.hpN = el('b'); const hpRow = el('div', 'df-hprow'); hpRow.append(UI.hp, UI.hpN); UI.weapon = el('b', 'df-weapon'); UI.ammo = el('span', 'df-ammo'); const wr = el('div', 'df-wrow'); wr.append(UI.weapon, UI.ammo); UI.items = el('small', 'df-items'); UI.arms = el('div', 'df-arms'); stat.append(hpRow, wr, UI.arms, UI.items);
      const top = add('df-top'); UI.score = el('b'); UI.chain = el('span', 'df-chain'); UI.chain.hidden = true; UI.day = el('small'); UI.rank = el('small', 'df-rank'); const fr = el('div', 'df-facs'); for (const f in T.FACTIONS) { const e = UI.fac[f] = el('span', 'df-chip', T.FACTIONS[f].short); e.style.setProperty('--c', T.FACTIONS[f].colour); fr.append(e); } top.append(UI.score, UI.chain, UI.day, UI.rank, fr);
      UI.goal = add('df-goal'); UI.title = el('b'); UI.text = el('span'); const line = el('span', 'df-far'); UI.arrow = el('i'); UI.arrow.innerHTML = svg('M12 3l6 17-6-4-6 4z'); UI.far = el('span'); line.append(UI.arrow, UI.far); UI.bar = el('span', 'df-bar'); UI.bar.append(el('i')); UI.bar.hidden = true; UI.goal.append(UI.title, UI.text, line, UI.bar); UI.goal.hidden = true;
      UI.note = add('df-note', 'p'); UI.note.setAttribute('role', 'status'); UI.radio = add('df-radio'); UI.radio.setAttribute('role', 'status'); UI.banner = add('df-banner'); UI.pop = add('df-pop'); UI.got = add('df-got'); UI.safe = add('df-safe'); UI.safe.textContent = 'The Cannery · safe'; UI.safe.hidden = true;
      UI.act = add('df-act', 'button'); UI.act.type = 'button'; UI.act.append(el('kbd', '', 'E'), el('span')); UI.act.hidden = true; UI.act.onclick = () => { act(); canvasOf()?.focus({ preventScroll: true }); };
      const pad = add('df-pad'), tb = (text, label, fn, cls) => { const b = el('button', cls || '', text); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.onclick = () => { fn(); canvasOf()?.focus({ preventScroll: true }); }; pad.append(b); return b; };
      const fb = tb('Fire', 'Fire', () => {}, 'fire'); fb.onpointerdown = (e) => { e.preventDefault(); firing = true; }; fb.onpointerup = fb.onpointercancel = fb.onpointerleave = () => { firing = false; }; tb('Reload', 'Reload (R)', () => { R.reload(G); dirty = true; }); tb('Swap', 'Next weapon (Q)', () => swap()); tb('Strike', 'Strike with the bar (V)', bash); tb('Aim', 'Aim, or look through the rifle’s glass (C)', () => { aiming = !aiming; }); tb('View', 'First or third person (T)', view); tb('Bind', 'Bind a wound (H)', heal); tb('Flare', 'Throw a flare (G)', () => throwIt('flare')); tb('Pack', 'Pack (Tab)', pack); tb('Journal', 'Journal (J)', journal);
      const cv = canvasOf(), down = (e) => { if (e.button === 2 && !hooks.paused) { aiming = true; return; } if (e.button !== 0 || hooks.paused || s.mode !== 'walk') return; if (e.pointerType === 'mouse' || e.pointerType == null) { if (doc.pointerLockElement !== cv && cv.requestPointerLock) { try { const p = cv.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch (err) { /* as it is */ } } firing = true; } }, up = (e) => { if (e && e.button === 2) aiming = false; else firing = false; };
      const move = (e) => { if (doc.pointerLockElement !== cv || hooks.paused || !s) return; const k = .0023 / zoom; s.yaw += e.movementX * k; s.pitch = clamp(s.pitch - e.movementY * k, -1.3, 1.25); }, keyup = (e) => { if (e.code === 'KeyF') firing = false; }, wheel = (e) => { if (hooks.paused) return; if (scoped()) { glass = clamp(glass + (e.deltaY > 0 ? -1 : 1), 0, GLASS.length - 1); return; } swap(e.deltaY > 0 ? 1 : -1); };
      cv.addEventListener('pointerdown', down); doc.addEventListener('pointerup', up); doc.addEventListener('mousemove', move); doc.addEventListener('keyup', keyup); cv.addEventListener('wheel', wheel, { passive: true }); d.addEventListener('cancel', (e) => e.preventDefault());
      const bye = () => save(), hide = () => { if (doc.hidden && d.isConnected) bye(); }; doc.addEventListener('visibilitychange', hide); root.addEventListener('pagehide', bye);
      d.addEventListener('close', () => { save(); map.shut(); doc.removeEventListener('pointerup', up); doc.removeEventListener('mousemove', move); doc.removeEventListener('keyup', keyup); doc.removeEventListener('visibilitychange', hide); root.removeEventListener('pagehide', bye); doc.exitPointerLock && doc.pointerLockElement && doc.exitPointerLock(); UI = null; });
      weather();
      for (const N of plan.nests) N.seen = !!G['n' + N.k]; for (const N of plan.nests) N.live = null; for (const C of plan.camps) C.men = null; for (const w of plan.wrecks) { w.gone = false; w.in = false; w.o = null; }
      if (!Q.state.begun) setTimeout(() => d.isConnected && Q.begin(), 1200); else setTimeout(() => { const m = Q.mission(); banner('Day ' + G.day, m ? m.title : 'After the boat', m ? Q.goal().text : T.ENDING.after); }, 1200);
    }
    return { hooks, attach, save, snapshot, Q, G, Z, men, plan, movers, spawn, send, fire, hit, bash, act, pack, journal, trade, menu, openMap, pose, play1, GRIP, aim(v) { aiming = !!v; }, get s() { return s; }, get doing() { return doing; }, get over() { return over; }, close };
  }
  return { ready, create, CASTS };
});
