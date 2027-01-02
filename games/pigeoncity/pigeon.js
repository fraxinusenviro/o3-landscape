/* PIGEON CITY — an OZONE game: the Story, in a city that is always the same one (world.js, story.js), or a Random City that nobody has
 * been to; and one dial, from Normal to Unhinged. You are one of the people of the city, with a vehicle; there is nothing to set but
 * walking, driving and flying. Points for mayhem and for intel (score.js). What happens in the city is play.js; saved games are save.js.
 *
 * The city is laid out (islandworker.js) while the visitor chooses: what the dial sets — how people talk, wear, mayhem (city.js
 * vibe) — does not change the streets, so it is put on when they go in. The city itself is the explorer's (islandflight.js open,
 * its `play` option). Classic script; the pure parts are tested in test/pigeoncity.test.js. */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else { root.PigeonCity = api; api.start(); } })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  /* Who one can be: three of the city's ordinary people, who are told more, two of its odd ones, who do more damage, and one whom one makes oneself
   * (workshop.js). who: citizens.js CAST. (3.5: six, who can each be dressed as one likes, where there were twelve who could not. 4.12: three more,
   * who are nobody on the street: the woman in denim, the man in a T-shirt and the skeleton of the walking figures.) */
  const PEOPLE = [
    { id: 'mechanic', who: 17, name: 'Winston Baptiste', say: 'Mechanic. Can hear what is wrong with you.' },
    { id: 'nonna', who: 26, name: 'Nonna Graziella', say: 'Retired. Knows everyone, forgives a few.' },
    { id: 'rat', who: 60, name: 'Nibs', odd: true, say: 'The mask is on loan. The whiskers are not.' },
    { id: 'realtor', who: 47, name: 'Simone Achterberg', say: 'Realtor. Has shown this street to eleven couples and will show it to you.' },
    { id: 'bear', who: 63, name: 'Gerald', odd: true, say: 'A bear, or a man fully committed to being one.' },
    { id: 'denim', who: 70, name: 'Margot Delacroix', say: 'Between castings. Walks everywhere as though it were one.' },
    { id: 'tee', who: 71, name: 'Marcus Oyelaran', say: 'Off shift. Came out for milk two hours ago.' },
    { id: 'bones', who: 72, name: 'Mr. Bones', say: 'Lost the weight. Kept the smile.' },
    { id: 'own', who: 44, name: 'Your own', say: 'Nobody yet. Start from any face in the city, and dress it.' },
  ];
  const RIDES = [
    { id: 'raptor', name: 'Raptor 4×4', say: 'Heavy. Wins most arguments.' }, { id: 'wrx', name: 'Subaru WRX STI', say: 'Fast. Corners are a suggestion.' },
    { id: 'atv', name: 'ATV', say: 'Fits where cars do not. So will you.' },
  ];
  const MODES = { story: 'Story', random: 'Random city', free: 'Free play' };
  const LEAN = { odd: { mayhem: 1.25 }, plain: { intel: 1.25 } };
  // The sky goes with the dial. Those that leave a street dark (golden hour, afterglow, synthwave, an eclipse) are not among them.
  const SKIES = [[12, ['clear', 'cumulus', 'hazy']], [34, ['cumulus', 'clear', 'hazy', 'overcast']], [56, ['hazy', 'cumulus', 'overcast', 'painterly']], [86, ['squall', 'painterly', 'storm', 'moonbreak', 'hazy']], [101, ['alien', 'painterly', 'moonbreak', 'smoke', 'squall']]];
  const skyFor = (n, r) => { const L = SKIES.find((q) => n < q[0])[1]; return L[Math.floor(r * L.length) % L.length]; };
  const MORNINGS = ['cumulus', 'clear', 'hazy']; // the story's: it is always a clear morning
  /** A city nobody has seen, from numbers 0..1 drawn by rnd. Always an island (3.5), with the sea all round it. */
  /** The coasts a new city may be on (coast.js PRESETS): those with the room for one. */
  const SHORES = ['atlantic', 'barrier', 'spits', 'cobble', 'macrotidal'];
  function dream(I, C, rnd = Math.random, coast = null) { // coast: coast.js, for one on a made shore (4.15)
    const pick = (L) => L[Math.floor(rnd() * L.length) % L.length], id = pick(['harbour', 'industrial', 'industrial', 'hillside', 'hillside', 'metro', 'village']), base = C.preset(id, {}), seed = 1 + Math.floor(rnd() * 999999);
    const near = (v, by) => Math.max(0, Math.min(100, Math.round(v + (rnd() - .5) * 2 * by)));
    const city = C.normalize2({ ...base, setting: 'island', arch: 1 + Math.floor(rnd() * 999999), pop: Math.min(60000, Math.max(6000, Math.round(base.pop * (.6 + .8 * rnd())))), style: rnd() < .5 ? base.style : pick(C.STYLES),
      curvature: near(base.curvature, 15), downtown: Math.max(35, near(base.downtown, 20)), height: Math.round(base.height * (.7 + .8 * rnd())), parks: Math.min(20, near(base.parks, 6)), pedestrians: 75, traffic: 65, parking: 60, furniture: 80 });
    const at = coast ? { shore: coast.drawn(seed, SHORES) } : {}; if (coast) city.setting = 'coastal';
    return { seed, size: 1000, relief: 30 + Math.round(rnd() * 35), forest: 35 + Math.round(rnd() * 35), island: I.settings({ ...I.NEW, auto: true, city, ...at }) };
  }
  /** Whether a city came out as one: some seeds leave little but a crossroads. */
  const real = (g) => !!(g && g.city && g.centres && g.centres.length && g.buildings.length > 350 && g.roads.length > 60);
  /** Where one begins: on the pavement of a street near the middle of town, looking along it. */
  function begin(g, surface) {
    const c = g.centres[0], out = [];
    for (const r of g.roads) {
      if (!r.city || r.bridge || r.line.length < 2) continue;
      for (let i = 1; i < r.line.length; i++) {
        const a = r.line[i - 1], b = r.line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 14) continue; const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, d = Math.hypot(x - c.x, z - c.z); if (d > 900) continue;
        out.push({ d: Math.abs(d - 60) - Math.min(60, l), x, z, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, half: r.half });
      }
    }
    out.sort((p, q) => p.d - q.d);
    for (const q of out.slice(0, 400)) for (const side of [1, -1]) { const x = q.x - q.dz * side * (q.half + 1.4), z = q.z + q.dx * side * (q.half + 1.4); if (!surface.blocked(x, z, .7) && !(surface.sample(x, z).depth > 0)) return { x, z, yaw: Math.atan2(q.dx, -q.dz) }; }
    return { x: c.x, z: c.z, yaw: 0 };
  }

  /** Where one's vehicle stands when it is taken: in the lane of the street close by, clear of the traffic, the way one was looking. Null: no street. */
  function lane(g, surface, s, life) {
    let best = null, far = 16;
    for (const r of g.roads) { if (!r.city && !(r.track && r.paved)) continue; for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1], b = r.line[i], X = b[0] - a[0], Z = b[1] - a[1], l = Math.hypot(X, Z); if (l < 4) continue; const t = Math.max(0, Math.min(l, ((s.x - a[0]) * X + (s.z - a[1]) * Z) / l)), d = Math.hypot(a[0] + X / l * t - s.x, a[1] + Z / l * t - s.z);
      if (d < far) { far = d; best = { a, l, t, dx: X / l, dz: Z / l, half: r.half, one: r.track }; }
    } }
    if (!best) return null; const q = best, way = !q.one && Math.sin(s.yaw) * q.dx - Math.cos(s.yaw) * q.dz < 0 ? -1 : 1, dx = q.dx * way, dz = q.dz * way; let spare = null;
    for (const on of [0, 6, -6, 12, -12, 18, -18, 26, -26]) { const t = q.t + on; if (t < 0 || t > q.l) continue; const x = q.a[0] + q.dx * t - dz * q.half * .3, z = q.a[1] + q.dz * t + dx * q.half * .3; if (surface.blocked(x, z, 1.3)) continue;
      const at = { x, z, yaw: Math.atan2(dx, -dz) }; spare = spare || at; if (!life || !life.near(x, z, 7).some((o) => o.kind !== 'person' && o.kind !== 'lamp' && Math.abs((o.x - x) * dx + (o.z - z) * dz) < 6 && Math.abs((o.x - x) * dz - (o.z - z) * dx) < 2.2)) return at; }
    return spare;
  }

  /* ============================================================================================================ the page */
  function start() {
    const doc = root.document, $ = (id) => doc.getElementById(id), I = root.OzoneIsland, C = root.OzoneCity, CZ = root.OzoneCitizens, Score = root.PigeonScore;
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const keep = { get(k, d) { try { return JSON.parse(root.localStorage.getItem('pigeoncity.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { root.localStorage.setItem('pigeoncity.' + k, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
    if (root.navigator.serviceWorker && root.location.protocol.startsWith('http')) {
      root.navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}); const had = !!root.navigator.serviceWorker.controller; let done = false;
      root.navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done && !busy) { done = true; root.location.reload(); } }); // a newer game has come: take it, while nothing is being played
    }
    if (!I || !C || !root.IslandFlight || !doc.createElement('canvas').getContext('webgl2')) { $('splashNote').textContent = 'Pigeon City needs WebGL2, which this browser does not offer.'; return; }
    const W = root.PigeonWorld, Play = root.PigeonPlay, Save = root.PigeonSave, saves = Save.create(root.localStorage); let busy = false; $('version').textContent = root.OZONE_VERSION || '';
    const pickd = { who: 'mechanic', ride: 'raptor', wild: 60, when: 0, ...keep.get('pick', {}) }, picked = () => { pickd.when = Date.now(); keep.set('pick', pickd); };

    /* the cities, laid out in the background, one after the other: the story's, then one nobody has seen */
    const laid = new Map(); let line = Promise.resolve();
    const lay = (p) => new Promise((ok, no) => { let w = null; const here = () => { try { ok({ p, g: I.generate(p) }); } catch (e) { no(e); } }; try { w = new root.Worker('islandworker.js'); w.onmessage = (e) => { w.terminate(); ok({ p, g: e.data }); }; w.onerror = (e) => { e.preventDefault(); w.terminate(); here(); }; w.postMessage(p); } catch (e) { here(); } });
    const unseen = (tries = 5) => lay(dream(I, C, Math.random, $('shore').checked ? root.OzoneCoast : null)).then((q) => (real(q.g) || tries <= 0 ? q : unseen(tries - 1))), kindOf = (mode) => (mode === 'story' ? 'story' : 'new');
    function city(kind) { if (!laid.has(kind)) { const q = line.then(() => (kind === 'story' ? lay(W.params(I, C)) : unseen())); q.catch(() => laid.delete(kind)); laid.set(kind, q); line = q.catch(() => {}); } return laid.get(kind); }
    function layOut() { $('cityNote').textContent = 'Laying out the streets…'; Promise.all([city('story'), city('new')]).then(() => { if (!busy) $('cityNote').textContent = $('resume').hidden ? 'Every city is an island. The story’s is always the same one.' : 'You can go on as somebody else, or in something else.'; }, (e) => { console.error(e); $('cityNote').textContent = 'A city fell over. Press to try again.'; }); }

    /* the lobby: a dial, who, and what with; and the workshop, where both are changed */
    const shop = root.PigeonWorkshop.create({ keep }), own = PEOPLE.find((q) => q.id === 'own'), mine = () => { const m = shop.own(); own.who = m.who; own.name = m.name || 'Your own'; own.odd = !!CZ.CAST[m.who].odd; own.say = m.name ? 'One of a kind.' : 'Nobody yet. Start from any face in the city, and dress it.'; }; mine();
    const ridePic = (i, q) => { const d = shop.pic(q); i.style.backgroundImage = d ? 'url(' + d + ')' : ''; i.style.backgroundSize = d ? 'contain' : ''; i.style.backgroundPosition = d ? '50%' : RIDES.indexOf(q) / (RIDES.length - 1) * 100 + '% 50%'; };
    function cards(box, list, key, say, paint) {
      const set = (id, focus) => { pickd[key] = id; for (const b of box.children) { const on = b.dataset.id === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); } say.replaceChildren(...((q) => [el('b', '', q.name), doc.createTextNode(' ' + q.say)])(list.find((q) => q.id === id))); };
      for (const q of list) { const b = el('button', 'card'); b.type = 'button'; b.dataset.id = q.id; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', q.name); b.title = q.name; paint(b, q); b.onclick = () => { set(q.id); picked(); }; box.append(b); }
      box.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = list.findIndex((q) => q.id === pickd[key]); set(list[(i + d + list.length) % list.length].id, true); picked(); };
      const put = (id) => set(list.some((q) => q.id === id) ? id : list.some((q) => q.id === pickd[key]) ? pickd[key] : list[0].id); put(pickd[key]); return put;
    }
    const beWho = cards($('people'), PEOPLE, 'who', $('whoSay'), (b, q) => { const c = el('canvas'); c.width = c.height = 144; b.append(c); if (q.odd && q.id !== 'own' && !shop.pic(q)) b.classList.add('odd'); shop.face(c, q); if (q.id === 'own' && !shop.pic(q)) b.classList.add('blank'); });
    $('dress').onclick = () => { const q = PEOPLE.find((p) => p.id === pickd.who); shop.person(q, () => { mine(); const b = $('people').querySelector('[data-id=' + q.id + ']'); b.classList.toggle('odd', !!q.odd && q.id !== 'own' && !shop.pic(q)); b.classList.toggle('blank', q.id === 'own' && !shop.pic(q)); b.title = q.name; b.setAttribute('aria-label', q.name); shop.face(b.querySelector('canvas'), q); beWho(q.id); picked(); }); };
    const beIn = cards($('rides'), RIDES, 'ride', $('rideSay'), (b, q) => { const i = el('i', 'ride-pic'); ridePic(i, q); b.append(i, el('span', '', q.name)); });
    $('tune').onclick = () => { const q = RIDES.find((r) => r.id === pickd.ride); shop.vehicle(q, () => { ridePic($('rides').querySelector('[data-id=' + q.id + '] .ride-pic'), q); }); };
    const wild = $('wild'), knob = $('knob'), svg = knob.querySelector('svg'), ticks = svg.querySelector('.ticks');
    for (let i = 0; i <= 20; i++) { const t = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); t.setAttribute('d', 'M0-101V' + (i % 5 ? -97 : -94)); t.setAttribute('transform', 'rotate(' + (-120 + i * 12) + ')'); ticks.append(t); }
    function turn(n) {
      n = Math.max(0, Math.min(100, Math.round(n))); pickd.wild = n; wild.value = n; const name = C.vibeOf({ mayhem: n }).name; $('mood').textContent = name; wild.setAttribute('aria-valuetext', name);
      svg.querySelector('.hand').setAttribute('transform', 'rotate(' + (-120 + n * 2.4) + ')'); svg.querySelector('.fill').style.strokeDasharray = n + ' 200';
      const H = [[143, 211, 182], [255, 209, 102], [255, 77, 46]], k = n / 50, i = Math.min(1, Math.floor(k)), f = k - i; $('lobby').style.setProperty('--heat', 'rgb(' + [0, 1, 2].map((j) => Math.round(H[i][j] + (H[i + 1][j] - H[i][j]) * f)).join(' ') + ')'); $('lobby').classList.toggle('goat', n >= 86);
    }
    wild.oninput = () => turn(+wild.value); wild.onchange = picked;
    const aim = (e) => { const r = svg.getBoundingClientRect(), a = Math.atan2(e.clientX - (r.left + r.width / 2), (r.top + r.height * 110 / 176) - e.clientY) * 180 / Math.PI; turn((Math.max(-120, Math.min(120, a)) + 120) / 2.4); };
    let held = null; svg.onpointerdown = (e) => { held = e.pointerId; svg.setPointerCapture(held); aim(e); e.preventDefault(); wild.focus({ preventScroll: true }); }; svg.onpointermove = (e) => { if (e.pointerId === held) aim(e); }; svg.onpointerup = svg.onpointercancel = () => { held = null; picked(); };
    turn(pickd.wild);
    /** As whom, in what and how unhinged a kept game was last played: chosen beforehand, and still to be changed. */
    const as = (g) => { shop.take(g); mine(); beWho(g.who); beIn(g.ride); if (Number.isFinite(g.wild)) turn(g.wild); };
    { const c = $('shore'); c.checked = !!keep.get('shore', false); c.onchange = () => { keep.set('shore', c.checked); laid.delete('new'); if (!busy) layOut(); }; }
    const buttons = [$('go'), $('free'), $('random'), $('resume')];
    let chosen = null; // the kept game that Continue goes on with; null: the last one
    const onward = () => (chosen && saves.get(chosen) ? chosen : (saves.latest() || {}).id); { const g = saves.latest(); if (g && g.when > pickd.when) as(saves.get(g.id)); }
    const audio = root.OzoneAudio, noise = $('sound'), hear = () => { const on = audio && audio.on(); noise.textContent = !on ? 'Sound: off' : audio.heard() ? 'Sound: on' : 'Tap for sound'; noise.setAttribute('aria-pressed', String(!!on)); };
    noise.onclick = () => { if (audio.on() && audio.heard()) audio.mute(true); else audio.mute(false); hear(); }; root.addEventListener('ozone-audio', hear); hear();
    { const Mu = root.OzoneMusic, b = $('music'); if (Mu && b) { const say = () => { b.textContent = 'Music: ' + (Mu.on() ? 'on' : 'off'); b.setAttribute('aria-pressed', String(Mu.on())); }; b.onclick = () => { Mu.set(!Mu.on()); say(); }; say(); } else if (b) b.hidden = true; } // (4.7) the soundtrack (music.js)
    function lobby(on) {
      $('lobby').hidden = !on; busy = !on; if (!on) return; layOut(); for (const b of buttons) b.disabled = false; const last = saves.list().find((q) => q.id === onward()), told = saves.latest('story'); $('resume').hidden = !last; $('go').textContent = told ? 'New story' : 'Play the story'; $('go').classList.toggle('second', !!last); $('saved').hidden = !last;
      if (last) { $('resume').replaceChildren(el('b', '', 'Continue'), el('span', '', (last.mode === 'random' ? 'Random city: ' : '') + (last.head.title || '') + ', ' + Save.ago(last.when))); }
    }
    async function begins(b, mode, game) {
      if (b.disabled) return; chosen = null; for (const q of buttons) q.disabled = true; busy = true; root.OzoneAudio?.start?.(); $('cityNote').textContent = 'Laying out the streets…';
      try { const kind = kindOf(mode), q = game && mode !== 'story' ? await lay(game.params) : await city(kind); if (!game || mode === 'story') laid.delete(kind); await root.OzoneNursery; await Promise.race([root.PigeonModels.load(), new Promise((ok) => setTimeout(ok, 12000))]); $('cityNote').textContent = 'Opening the gates…'; const cast = await shop.dress(PEOPLE.find((q) => q.id === pickd.who)).catch((e) => { console.error(e); CZ.dress(null); return PEOPLE.find((q) => q.id === pickd.who).who; }); await new Promise((ok) => root.requestAnimationFrame(() => setTimeout(ok, 30))); enter({ ...q, mode, game, cast }); $('lobby').hidden = true; } catch (e) { console.error(e); laid.delete(kindOf(mode)); lobby(true); $('cityNote').textContent = 'That city would not open: ' + e.message + ' Press to try again.'; }
    }
    $('go').onclick = () => { const b = $('go'); if (!b.dataset.sure && !saves.shelve('story')) { b.dataset.sure = 1; b.textContent = 'Replace the last story?'; $('cityNote').textContent = 'All three slots are full. Press again to begin anew, or free one under Saved games.'; return; } delete b.dataset.sure; begins(b, 'story'); }; $('random').onclick = () => begins($('random'), 'random'); $('free').onclick = () => begins($('free'), 'free');
    const load = (id) => { const g = saves.get(id); if (g) begins($('resume'), g.mode, g); }; $('resume').onclick = () => { const id = onward(); if (id) load(id); };
    const choose = (id) => { const g = saves.get(id); if (!g) return; chosen = id; as(g); shelfBox.close(); lobby(true); $('resume').focus(); };
    /** The saved games: to go on with, to throw away, to bring from a file. */
    const describe = (q) => (MODES[q.mode] || MODES.random) + (q.head.act ? ', act ' + q.head.act : '') + ' · ' + (q.head.walked || 0) + '% walked · ' + (q.head.points || 0).toLocaleString('en-US') + ' points · ' + Save.ago(q.when), slotName = (q) => (q.auto ? (q.back ? 'Earlier autosave' : 'Autosave') : 'Slot ' + q.id.slice(-1));
    function shelf(box, onload, word = 'Play') {
      const paint = () => { const L = saves.list(); box.replaceChildren(); if (!L.length) box.append(el('p', 'none', 'No saved games yet. The game saves itself as you play.')); for (const q of L) { const li = el('div', 'save'), t = el('div'), go = el('button', 'go', word), x = el('button', '', 'Delete'); t.append(el('b', '', q.head.title || 'Pigeon City'), el('span', '', slotName(q) + ' · ' + describe(q))); go.type = x.type = 'button'; go.onclick = () => onload(q.id); x.onclick = () => { if (x.dataset.sure) { saves.drop(q.id); paint(); } else { x.dataset.sure = 1; x.textContent = 'Really delete?'; } }; li.append(t, go, x); box.append(li); } }; paint(); return paint;
    }
    const takeFile = (then) => { const f = el('input'); f.type = 'file'; f.accept = '.json,application/json'; f.onchange = async () => { try { const g = Save.fromText(await f.files[0].text()), slot = saves.slots.find((k) => !saves.get(k)) || 'slot3'; if (!saves.put(slot, g)) throw Error('This browser will not keep saved games.'); then(slot); } catch (e) { then(null, e.message); } }; f.click(); };
    const toFile = (g) => { const a = el('a'); a.href = URL.createObjectURL(new Blob([Save.toText(g)], { type: 'application/json' })); a.download = 'pigeon-city-' + new Date(g.when).toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    const shelfBox = $('saves'); $('saved').onclick = $('fromFile').onclick = null; $('saved').onclick = () => { shelf($('saveList'), choose, 'Choose'); $('saveSay').textContent = ''; shelfBox.showModal(); }; $('savesX').onclick = () => { shelfBox.close(); lobby(true); }; $('fromFile').onclick = () => takeFile((slot, why) => { if (slot) { shelf($('saveList'), choose, 'Choose'); $('saveSay').textContent = 'Added as slot ' + slot.slice(-1) + '.'; } else $('saveSay').textContent = why; });

    /* in the city */
    function chart(g) { // the small map's picture
      const { n, H, sea, cell } = g, c = el('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
      for (let k = 0; k < H.length; k++) { const l = Math.max(.6, Math.min(1.4, 1 + ((H[k + 1] || 0) - (H[k - 1] || 0)) * .6 / cell)), q = sea[k] ? [38, 84, 98] : [82 * l, 104 * l, 82 * l]; for (let a = 0; a < 3; a++) im.data[4 * k + a] = q[a]; im.data[4 * k + 3] = 255; }
      x.putImageData(im, 0, 0); return c;
    }
    function enter({ p, g, mode, game, cast }) {
      const me = PEOPLE.find((q) => q.id === pickd.who), ride = RIDES.find((q) => q.id === pickd.ride), mood = C.vibe(pickd.wild, g.city.settings);
      Object.assign(g.city.settings, mood); Object.assign(p.island.city, mood); g.city.name = 'Pigeon City'; picked();
      const S = Score.create({ lean: me.odd ? LEAN.odd : LEAN.plain }), now = () => root.performance.now() / 1000; let hud = null, after = null; if (game) S.unpack(game.score);
      root.OzoneMusic?.seed?.(mode === 'story' ? 1 : p.seed); // each city its own tune
      const place = Play.ready({ g, mode, seed: mode === 'story' ? 1 : p.seed, I, isle: !game || !!game.isle }), picture = chart(g), sky = mode === 'story' ? MORNINGS[Math.floor(Math.random() * MORNINGS.length)] : skyFor(pickd.wild, Math.random()), run = Play.create({ root, damage: keep.get('damage', true) !== false, sky, cast, place, S, game, ground: picture, keep, saves, me, ride, wild: pickd.wild, made: () => shop.give(me.id, ride.id), params: mode === 'story' ? null : p, begin: (surface) => begin(g, surface) });
      const play = Object.assign(run.hooks, {
        sea: true, // a city on a made coast has its tide and its waves (coastplay.js); any other, the still sea
        cast, vehicle: ride.id, fitted: (id, spec) => (shop.changed(id) ? root.PigeonGarage.spec(id, spec, shop.fit(id)) : spec), built: (id, parts, spec) => (shop.changed(id) ? root.PigeonGarage.build(id, parts, spec, shop.fit(id)) : parts), sky, driveLayout: keep.get('steer', 'stick'), lane: (surface, s, life) => lane(g, surface, s, life), menu: () => hud && hud.menu(true),
        on(type, e) {
          let r = null;
          if (type === 'hits') { r = S.hits(e.hits.map((h) => { const k = h.kind === 'person' ? CZ.of(h.variant || 0) : -1, o = k >= 0 && CZ.CAST[k] && CZ.CAST[k].odd ? CZ.CAST[k].kind : null; return o ? { ...h, odd: o } : h; }), { by: e.by, t: now() }); run.hooks.hits(e.hits, e.by); }
          else if (type === 'struck') run.struck(e); else if (type === 'parted') run.pets.parted(e.key); else { if (type === 'ask' && e.id === 'adopt') run.pets.asked(e.key); r = S[type] && ['meet', 'ask'].includes(type) && S[type](e); }
          if (r && hud) hud.pop(r);
        },
        tick: (q) => hud && hud.tick(q),
      });
      root.IslandFlight.open(g, picture, p, null, null, play);
      const d = [...doc.querySelectorAll('dialog')].find((q) => q.travel); if (!d) throw Error('no picture.');
      root.PigeonCity.game = { S, play, d, g, p, run }; // for the console and the browser checks
      hud = makeHud(d, S, play, { me, ride, run, mode, best: keep.get('best', 0), now, hurts: (v) => keep.set('damage', v), end() { d.close(); }, load(id) { after = () => { const g = saves.get(id); if (g) as(g); load(id); }; d.close(); }, next() { after = () => begins($(mode), mode); d.close(); } }); run.attach(d, hud);
      d.addEventListener('close', () => { const t = S.total(); if (t > keep.get('best', 0)) keep.set('best', t); play.on = play.tick = play.menu = play.frame = play.chart = null; hud = null; lobby(true); if (after) after(); });
    }
    /* Pictures for what is always on the screen: how one goes, and on a small screen the two scores. */
    const PICT = {
      walk: ['Walk', '<circle cx="13" cy="4" r="2.1" fill="currentColor"/><path d="M12.6 8.6 11 14.2l3.4 3 .9 4.6M11 14.2 9.8 18l-3 3.6M12.6 8.6 8.6 10.6 7.6 14M12.9 9l2.3 3.4 3.2.9"/>'],
      drive: ['Drive', '<path d="M3.4 17.6v-4.2l1.9-1.6 1.8-4.6a1.8 1.8 0 0 1 1.7-1.2h6.4a1.8 1.8 0 0 1 1.7 1.2l1.8 4.6 1.9 1.6v4.2zM5.6 11.7h12.8M6.8 14.6h1.4M15.8 14.6h1.4M5.6 17.8v2M18.4 17.8v2"/>'],
      fly: ['Fly', '<path d="M22 6.2 19.3 4.9a2.7 2.7 0 0 0-4.3 1.5l-.8 3.2L3 3.2c.2 4.9 2.4 8.3 6.3 10.3L4.2 20l6-1.7c5.2.5 8.6-2.5 8.9-7.2V7.8z" fill="currentColor" stroke-width="1"/>'],
      mayhem: ['Mayhem', '<path d="m12 2.5 2.1 5.2 4.9-2.6-1.6 5.3 5.1 1.6-5.1 1.7 1.6 5.2-4.9-2.5L12 21.5l-2.1-5.1L5 18.9l1.6-5.2L1.5 12l5.1-1.6L5 5.1l4.9 2.6z" fill="currentColor" stroke="none"/>'],
      intel: ['Intel', '<path d="M2 12c2.7-4.3 6-6.5 10-6.5s7.3 2.2 10 6.5c-2.7 4.3-6 6.5-10 6.5S4.7 16.3 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'],
      lore: ['Lore', '<path d="M4.5 20.5 5.4 8.2l2.1-1.4L9 8.6l.7 11.9M14.3 20.5 15 7.8l1.8-1.4 2 1.6.8 12.5M3.6 6.4 5 3.2l14.6.5.9 2.9zM2 20.5h20"/>'],
      siren: ['', '<path d="M7 18v-5a5 5 0 0 1 10 0v5z" fill="currentColor"/><path d="M4.5 21h15M12 5V2.5M5.5 7.5 3.7 5.7M18.5 7.5l1.8-1.8"/>'],
      brake: ['', '<circle cx="11" cy="13" r="8.2"/><circle cx="11" cy="13" r="2.6"/><path d="M11 7.7v.01M6.2 11v.01M7.5 17v.01M14.5 17v.01"/><path d="m14.6 3.3 2-1.3a12.5 12.5 0 0 1 5.3 8.6l-2.3.5a2 2 0 0 1-2.2-1.1 8 8 0 0 0-2.7-3.7 2 2 0 0 1-.1-3z" fill="currentColor" stroke="none"/>'],
    }, pict = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + PICT[k][1] + '</svg>';
    function makeHud(d, S, play, o) {
      [...d.querySelectorAll('nav [data-mode]')].forEach((b) => { const k = b.dataset.mode; if (!PICT[k]) return; b.innerHTML = pict(k); b.title = PICT[k][0]; b.setAttribute('aria-label', PICT[k][0]); });
      // Down the left: what one is asked to do (play.js), the race (racing.js), and how one goes. One column, so that none is ever over another.
      const left = el('div', 'pc-left'), stop = d.querySelector('.brake'); left.append(d.querySelector('nav')); stop.innerHTML = pict('brake'); stop.append(el('span', '', 'Brake'));
      const box = el('div', 'pc-hud'), pop = el('div', 'pc-pop'), bar = el('i'), fmt = (n) => n.toLocaleString('en-US');
      const field = (cls, label) => { const f = el('div', 'pc-f ' + cls), b = el('b', '', '0'); f.innerHTML = pict(cls); f.append(el('span', '', label), b); box.append(f); return b; };
      const M = field('mayhem', 'Mayhem'), N = field('intel', 'Intel'), O = field('lore', 'Lore'), X = el('div', 'pc-chain'), xb = el('span'), xm = el('b'); X.append(xb, xm, bar); box.append(X); X.hidden = true;
      const speed = el('div', 'pc-speed'), fast = el('b'), unit = el('span'), dial = [], open = el('button', 'pc-open oz-due'), menu = el('section', 'pc-menu'); open.type = 'button'; open.title = 'Menu: score, saving, way out (Esc)'; open.setAttribute('aria-label', 'Menu: score, saving, way out'); open.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>'; menu.hidden = true; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Score');
      { const way = 'M17 48C32 22 62 13 119 17', line = (cls, at) => '<path class="' + cls + '" d="' + way + '"' + (at == null ? '' : ' pathLength="70" stroke-dasharray="0 ' + (at * 10 + .7) + ' 8.6 99"') + '/>'; let t = ''; for (let i = 0; i < 7; i++) t += line('n', i);
        speed.innerHTML = '<svg viewBox="0 0 150 96" aria-hidden="true"><defs><linearGradient id="pcFade"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><linearGradient id="pcDark"><stop offset=".45" stop-color="#0b1d22" stop-opacity=".82"/><stop offset="1" stop-color="#0b1d22" stop-opacity="0"/></linearGradient></defs><path d="M150 92H30C10 92 3 80 3 66 3 34 40 6 100 6h50z" fill="url(#pcDark)"/><path d="M150 92H30C10 92 3 80 3 66 3 34 40 6 100 6" fill="none" stroke="url(#pcFade)" stroke-width="2"/>' + line('rim') + line('groove') + t + '</svg>'; dial.push(...speed.querySelectorAll('.n')); const p = el('p'); p.append(fast, unit); speed.append(p); }
      d.append(box, pop, speed, open, left, menu);
      const shown = { m: 0, n: 0, o: 0 }; O.parentNode.hidden = true; // until something old has been found
      function paint() { const s = S.state; if (shown.m !== s.mayhem) { shown.m = s.mayhem; M.textContent = fmt(s.mayhem); } if (shown.n !== s.intel) { shown.n = s.intel; N.textContent = fmt(s.intel); } if (shown.o !== s.lore) { shown.o = s.lore; O.textContent = fmt(s.lore); O.parentNode.hidden = !s.lore; } const l = S.left(o.now()); X.hidden = !(l > 0 && s.chain > 1); if (!X.hidden) { xb.textContent = s.chain + ' in a row'; xm.textContent = S.mult() > 1 ? '×' + S.mult() : ''; bar.style.transform = 'scaleX(' + l.toFixed(3) + ')'; } }
      function show(on) {
        if (on && (o.run.over || o.run.atlas.isOpen)) return; play.paused = on; menu.hidden = !on; d.classList.toggle('pc-paused', on); if (!on) { d.querySelector('.scene').focus({ preventScroll: true }); return; }
        const q = S.sum(), best = Math.max(o.best, q.total), list = el('dl'), row = (a, b) => list.append(el('dt', '', a), el('dd', '', b)), btns = el('div', 'pc-btns');
        const left = (k) => (S.state.spent[k] ? ' (' + fmt(S.balance(k)) + ' to spend)' : ''); row('Mayhem', fmt(q.mayhem) + left('mayhem')); row('Intel', fmt(q.intel) + left('intel')); row('Lore', fmt(q.lore)); { const of = o.run.place.L.wilds || []; if (of.length) row('Old things found', of.filter((w) => S.state.finds.has(w.id)).length + ' of ' + of.length); } row('Longest chain', String(q.chain)); row('Things struck', fmt(q.knocks)); row('People and creatures met', String(q.met)); row('Things learned', String(q.asked)); row('Odd ones on record', q.odd + ' of ' + q.oddOf); row('Species on record', q.beasts + ' of ' + q.beastsOf);
        const add = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; btns.append(b); return b; };
        const go = add('Keep going', 'go', () => show(false)); if (root.OzoneGameUpdate) btns.append(root.OzoneGameUpdate.button(doc)); /* the game keeps itself as the page goes */ add('Casebook', '', () => { show(false); o.run.book(); }); if (o.run.mech && o.run.mech.L.length) add('Find a mechanic', '', () => { show(false); o.run.findMechanic(); }).title = 'Puts your marker on the nearest garage, or the nearest backyard that mends cars'; add('Pets', '', () => { show(false); o.run.petted(); }); add('Save or load', '', shelfIn); { const A = root.OzoneAudio, say = () => 'Sound: ' + (A && A.on() ? 'on' : 'off'), b = add(say(), '', () => { A.mute(A.on()); b.textContent = say(); }); } { const E = () => o.run.elements, sayW = () => 'Weather: ' + (E() && E().hold ? 'held (' + E().hold + ')' : 'the game decides'), w = add(sayW(), '', () => { if (E()) E().next(); w.textContent = sayW(); }); w.title = 'Left to the game, the weather changes by itself; or hold one';
          if (E() && E().paintSky) { const P = root.PigeonElements.SKIES(), box = el('label', 'pc-pick'), pick = el('select'); pick.append(new Option('the game decides', '')); for (const [id, name] of P) pick.append(new Option(name, id)); pick.value = E().sky || ''; pick.onchange = () => { E().paintSky(pick.value || null); }; box.append(el('span', '', 'Sky:'), pick); box.title = 'What kind of sky is over the city (4.10). It begins at its own hour, and the day goes on from there unless the time stands still'; btns.append(box); } const sayT = () => 'Time: ' + (E() && !E().clock.run ? 'stands still' : 'passes'), t = add(sayT(), '', () => { if (E()) E().pause(); t.textContent = sayT(); }); t.title = 'A day and a night go by in twenty-four minutes, or the hour stays where it is'; } { const Mu = root.OzoneMusic, say = () => 'Music: ' + (Mu && Mu.on() ? 'on' : 'off'), b = add(say(), '', () => { if (Mu) Mu.set(!Mu.on()); b.textContent = say(); }); } { const say = () => 'Compass: ' + (o.run.compass ? 'on' : 'off'), b = add(say(), '', () => { o.run.compass = !o.run.compass; b.textContent = say(); }); b.title = 'A strip along the top that turns with you, and shows where your marker and your task lie (K)'; } if (o.mode !== 'story') add('Another city', '', o.next); { const q = o.run.answer, say = () => 'Wardens: ' + (q.on ? 'on' : 'off'), b = add(say(), '', () => { q.on = !q.on; b.textContent = say(); }); b.title = 'Whether anybody comes after you when there has been too much mayhem'; } { const say = () => 'Vehicle damage: ' + (o.run.damage ? 'on' : 'off'), b = add(say(), '', () => { o.run.damage = !o.run.damage; o.hurts(o.run.damage); b.textContent = say(); }); b.title = 'Whether what you drive is dented and goes worse for what it runs into. Off, it is as new; on again, it is as you left it. Other people’s cars are harmed either way'; } { const L = [['stick', 'one thumb'], ['split', 'two thumbs'], ['classic', 'as before']], at = () => Math.max(0, L.findIndex((q) => q[0] === play.driveLayout)), say = () => 'Steering: ' + L[at()][1], b = add(say(), '', () => { play.driveLayout = L[(at() + 1) % L.length][0]; keep.set('steer', play.driveLayout); b.textContent = say(); d.travel.sync(); }); b.title = 'One thumb: the stick steers, goes and brakes. Two thumbs: the left one steers, the right one goes and brakes. As before: the stick of earlier versions.'; } add('Leave the city', '', o.end); const A = root.OzoneAudio; if (A && A.mute && A.state && !A.state.disabled) { const t = () => (A.state.muted ? 'Sound: off' : 'Sound: on'), b = add(t(), '', () => { A.mute(!A.state.muted); b.textContent = t(); }); } add('All games', '', () => { o.end(); root.location.href = 'games/'; });
        const head = el('header'); head.append(el('small', '', o.me.name + ' · ' + o.ride.name), el('h2', '', q.rank), el('p', 'pc-total', fmt(q.total)), el('small', '', q.total >= best && q.total ? 'Your best so far' : 'Best ' + fmt(best)));
        const book = el('ul', 'pc-book'); for (const n of S.state.notes.slice(0, 12)) { const li = el('li'); li.append(el('b', '', n.who), doc.createTextNode(' ' + n.line)); book.append(li); }
        menu.replaceChildren(head, list, btns); if (book.children.length) { const h = el('h3', '', 'What you have been told'); menu.append(h, book); } go.focus({ preventScroll: true });
      }
      function shelfIn() {
        const box = el('div', 'pc-saves'), head = el('header'), slots = el('div', 'pc-btns three'), said = el('p', 'pc-said'), back = el('div', 'pc-btns'); said.setAttribute('role', 'status'); head.append(el('h2', '', 'Save or load'), el('small', '', 'The game also saves itself every twenty seconds.')); const again = shelf(box, (id) => { o.run.save(); o.load(id); });
        for (const k of saves.slots) { const b = el('button', '', 'Save to slot ' + k.slice(-1)); b.type = 'button'; b.onclick = () => { said.textContent = o.run.save(k) ? 'Saved to slot ' + k.slice(-1) + '.' : 'This could not be saved here. Use a file.'; again(); }; slots.append(b); }
        const add = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; back.append(b); return b; }; const first = add('Back', 'go', () => show(true)); add('Save to a file', '', () => { const g = o.run.snapshot(); if (g) toFile(g); }); add('Load from a file', '', () => takeFile((slot, why) => { said.textContent = slot ? 'Added as slot ' + slot.slice(-1) + '.' : why; again(); })); menu.replaceChildren(head, slots, said, box, back); first.focus({ preventScroll: true });
      }
      open.onclick = () => show(true); menu.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); show(false); });
      d.addEventListener('cancel', (e) => e.preventDefault()); // Esc asks for the score, it does not throw the city away
      return {
        siren(to) { to.insertAdjacentHTML('beforeend', pict('siren')); }, get open() { return !menu.hidden; }, menu: () => show(menu.hidden),
        // What is learned is said below the score. Mayhem only counts up there: said for every collision, it was over the view all the time.
        pop(r) { if (r.side !== 'mayhem') { const p = el('p', r.side); p.append(el('b', '', '+' + fmt(r.points)), doc.createTextNode(' ' + r.label)); pop.prepend(p); while (pop.children.length > 4) pop.lastChild.remove(); setTimeout(() => p.remove(), 2600); } if (r.points >= 100) root.OzoneAudio?.chime?.(r.points >= 500 ? 2 : 1); paint(); },
        tick(q) {
          paint(); const drive = q.mode === 'drive' && !q.wait, v = Math.abs(q.speed), t = q.wait || (drive ? String(Math.round(v * 3.6)) : q.mode === 'fly' ? String(Math.round(q.agl)) : ''), k = q.wait || !t ? '' : drive ? 'km/h' : 'm up';
          if (fast.textContent !== t) fast.textContent = t; if (unit.textContent !== k) unit.textContent = k; if (speed.dataset.on !== (q.wait ? 'wait' : t && q.mode)) speed.dataset.on = q.wait ? 'wait' : t && q.mode;
          if (drive) { const n = lit(v, o.run.s); if (n !== shown.lit) { shown.lit = n; dial.forEach((e, i) => e.classList.toggle('on', i < n)); } }
        },
      };
    }

    lobby(true); $('lobby').hidden = true;
    // What a city takes a while to fetch is fetched while one chooses, so that people, cars and the vehicle are there at the start.
    setTimeout(async () => { for (const f of ['library/people.bin', 'library/cars.bin', 'library/cars.jpg', 'library/cars_m.jpg', { raptor: 'vehicles/raptor_4x4_mobile.glb', atv: 'vehicles/atv_4x4_mobile.glb', wrx: 'vehicles/wrx_sti.glb' }[pickd.ride]]) if (f) try { await (await root.fetch(f, { priority: 'low' })).blob(); } catch (e) { return; } }, 1200);
    const shut = () => { $('splash').classList.add('gone'); if (!busy) $('lobby').hidden = false; setTimeout(() => $('splash')?.remove(), 500); };
    $('splash').onclick = shut; setTimeout(() => $('splash')?.classList.contains('gone') || shut(), 2800);
  }
  /** How many of the seven parts of the dial are lit: all at the most this vehicle does on a good road (islandtravel.js, 26 m/s for a top of 1.08). */
  function lit(v, s) { const top = 26 * ((s && s.vehicle && s.vehicle.top) || 1.08) / 1.08; return v < .4 ? 0 : Math.max(1, Math.min(7, Math.round(v / top * 7))); }
  return { lit, MODES, PEOPLE, RIDES, LEAN, skyFor, dream, real, begin, lane, start };
});
