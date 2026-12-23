/* OZONE — games played in the engine.
 *
 * The editor opens straight on the map loader (maploader.js); the games have a site of their own, OZONE Games (games/),
 * reached from the editor's OZONE Games button. In the editor this card still plays a game on the square in hand or a
 * level being tested (Navigate ▸ Game); on a game's own page (OZONE_GAME) it is that game's levels.
 *
 * PLAY      Pick a game and it is played on a 1 km square of Nova Scotia chosen at random, with a procedural forest grown
 *           on it. The games are Botany Blast (games/botanyblast/), Acorn Alley (games/acornalley/) and Deadfall (games/deadfall/).
 *
 * WHERE     A point is drawn inside coarse outlines of the province's land (below), kept a little back from the coast.
 *           The outlines are rough on purpose: before the full load, a small read of the elevation data checks that the
 *           square is on LiDAR coverage and is mostly land, and another point is drawn if it is not.
 *
 * The first part is a pure core (no DOM), tested in test/launch.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneLaunch = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // Coarse land outlines of Nova Scotia, [longitude, latitude], each a simple polygon inside the coast.
  const NS_LAND = [
    { name: 'South-west', ring: [[-65.95, 43.95], [-65.6, 44.5], [-64.6, 45.0], [-64.3, 44.95], [-63.7, 44.75], [-64.35, 44.45], [-64.75, 44.1], [-65.3, 43.8], [-65.6, 43.65]] },
    { name: 'Central and Eastern Shore', ring: [[-64.3, 44.95], [-63.7, 44.75], [-62.6, 44.95], [-61.6, 45.2], [-61.5, 45.55], [-62.6, 45.6], [-63.3, 45.3], [-63.9, 45.05]] },
    { name: 'Cumberland and Colchester', ring: [[-64.7, 45.42], [-64.3, 45.45], [-63.4, 45.42], [-62.75, 45.6], [-63.3, 45.75], [-64.0, 45.8], [-64.2, 45.6]] },
    { name: 'Southern Cape Breton', ring: [[-61.3, 45.65], [-60.9, 45.6], [-60.2, 45.75], [-60.3, 45.95], [-61.2, 45.95]] },
    { name: 'Cape Breton Highlands', ring: [[-61.0, 46.3], [-60.45, 46.4], [-60.5, 46.85], [-60.85, 46.8], [-61.1, 46.45]] },
  ];
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(a) / 2; };
  function inside(ring, x, y) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  const TOTAL = NS_LAND.reduce((s, p) => s + (p.area = area(p.ring)), 0);
  /** A point on Nova Scotia's land, by area: { lat, lon, region }. `rand` is a 0..1 source (Math.random by default). */
  function randomPoint(rand) {
    rand = rand || Math.random; let t = rand() * TOTAL, P = NS_LAND[NS_LAND.length - 1]; for (const p of NS_LAND) { if (t < p.area) { P = p; break; } t -= p.area; }
    const xs = P.ring.map((q) => q[0]), ys = P.ring.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let k = 0; k < 200; k++) { const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0); if (inside(P.ring, x, y)) return { lat: +y.toFixed(5), lon: +x.toFixed(5), region: P.name }; }
    const c = P.ring.reduce((s, q) => [s[0] + q[0] / P.ring.length, s[1] + q[1] / P.ring.length], [0, 0]); return { lat: +c[1].toFixed(5), lon: +c[0].toFixed(5), region: P.name };
  }
  /** Is a square worth loading, from a small read of it: `valid` the share of cells with elevation (0..1), `relief` max − min (m). */
  const worth = (valid, relief) => valid >= 0.88 && relief >= 4;
  // A game's files and levels live in games/<id>/ (games/README.md).
  const GAMES = [{ id: 'botanyblast', dir: 'games/botanyblast/', logo: 'games/botanyblast/logo.webp', name: 'Botany Blast', blurb: 'Find the plants of Nova Scotia hidden across the landscape. Each find shows a species card and joins your list.', size: 1000 },
    { id: 'acornalley', dir: 'games/acornalley/', logo: 'games/acornalley/logo.webp', name: 'Acorn Alley', blurb: 'The roads are the maze: gather the acorns before the raccoons catch you. A golden acorn turns the chase around.', size: 1000 },
    { id: 'deadfall', dir: 'games/deadfall/', logo: 'games/deadfall/logo.webp', name: 'Deadfall', blurb: 'First person, at dusk: the dead come over the ground in waves. Put them down before they reach you.', size: 1000 },
    // `own`: played on a page of its own, which is not the explorer; it has no levels
    { id: 'pigeoncity', dir: 'games/pigeoncity/', own: true, logo: 'games/pigeoncity/logo.webp', name: 'Pigeon City', blurb: 'A new city every time, and one dial: Normal to Unhinged. Score for the mayhem you cause and the intel you gather.', size: 1000 }];
  return { NS_LAND, randomPoint, inside, worth, GAMES };
});

/* ---------------------------------------------------------------------------------------------------- the launch card */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneLaunch && document.getElementById('launch')) (function () {
  'use strict';
  const L = window.OzoneLaunch, $l = (id) => document.getElementById(id), box = $l('launch'); let ctl = null;
  // A game's own page (games/<id>/index.html, tools/build-game-page.mjs) sets OZONE_GAME: the engine is that game alone —
  // the launcher opens on its levels, the editing surfaces are never shown, and leaving a game comes back to its levels.
  const KIOSK = (window.OZONE_GAME && L.GAMES.find((g) => g.id === window.OZONE_GAME)) || null;
  if (KIOSK) { document.body.dataset.play = KIOSK.id; document.body.dataset.kiosk = KIOSK.id; }
  const show = (pane) => { for (const p of box.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== pane; };
  const status = (m) => { $l('launchStatus').textContent = m || ''; };
  function open() { box.hidden = false; if (KIOSK) levels(KIOSK); else show('games'); }
  function close() { box.hidden = true; }
  /* Leaving a game: the game is closed, the editing chrome comes back, and the first question is asked again. */
  function leave() { if (window.OzonePause) OzonePause.detach(); if (window.BotanyGame) BotanyGame.quit(); if (window.AcornAlley) AcornAlley.quit(); if (window.ZombieRidge) ZombieRidge.quit(); if (!KIOSK) delete document.body.dataset.play; window.dispatchEvent(new Event('resize')); if (KIOSK) open(); else close(); }
  function leaveBtn() { if ($l('playLeave')) return; const a = document.querySelector('.top-actions'); if (!a) return; const b = document.createElement('button'); b.type = 'button'; b.id = 'playLeave'; b.className = 'play-leave'; b.title = KIOSK ? 'Leave the game and go back to the levels' : 'Leave the game and go back to the landscape'; b.innerHTML = '<span aria-hidden="true">✕</span> ' + (KIOSK ? 'Levels' : 'Leave game'); b.addEventListener('click', leave); a.append(b); }
  // Once the ground is ready: Play mode, the editing tools put away, the game's start card.
  function started(game, level, msg, place) {
    close(); document.body.dataset.play = game.id; where(level ? level.name : game.name, (level && level.place) || place || 'Nova Scotia'); leaveBtn(); window.dispatchEvent(new Event('resize'));
    if (typeof setMode === 'function' && !(level && level.start && level.start.mode === 'drive')) setMode('walk');
    if (msg && typeof showToast === 'function') showToast(msg);
    if (game.id === 'botanyblast' && window.BotanyGame) BotanyGame.open(level || null);
    if (game.id === 'acornalley' && window.AcornAlley) AcornAlley.open(level || null);
    if (game.id === 'deadfall' && window.ZombieRidge) ZombieRidge.open(level || null);
  }
  /** The top bar while a game is played: the level and where it is (the terrain's own label names its data source). */
  function where(name, place) { const n = $l('locationName'), s = $l('locationSub'); if (n) n.textContent = String(name).toUpperCase(); if (s) s.textContent = String(place).toUpperCase(); }
  const failed = (why) => { show('failed'); $l('launchWhy').textContent = why; };
  async function play(game) {
    const ML = window.HRDEMMapLoader; if (!ML || !ML.playRandom) return; show('loading'); $l('launchGame').textContent = game.name + ' · a random square'; ctl = new AbortController(); retry = () => play(game);
    try {
      const at = await ML.playRandom({ size: game.size, pick: () => L.randomPoint(), worth: L.worth, name: game.name }, status, ctl.signal); ctl = null;
      started(game, null, `${game.name} · a 1 km square in ${at.region}, Nova Scotia (${at.lat.toFixed(3)}, ${at.lon.toFixed(3)})`, at.region + ', Nova Scotia');
    } catch (e) { const stopped = ctl && ctl.signal.aborted; ctl = null; console.error(e); failed(stopped ? 'Stopped.' : 'The square could not be loaded: ' + (e.message || e) + '. This needs a connection to the elevation service.'); }
  }
  /** A level: published (an entry of the game's levels/index.json), a file from this device, or one already unpacked. */
  async function playLevel(game, from) {
    const LU = window.OzoneLevelUI; if (!LU) return; open(); show('loading'); retry = () => playLevel(game, from);
    $l('launchGame').textContent = game.name + ' · ' + (from.entry ? from.entry.name : from.file ? from.file.name : (from.level && from.level.name) || 'level');
    try {
      let src = from.level; if (from.entry) { status('Fetching the level…'); const r = await fetch(game.dir + 'levels/' + from.entry.file); if (!r.ok) throw new Error('the level file is not there (HTTP ' + r.status + ')'); src = await r.arrayBuffer(); }
      else if (from.file) src = await from.file.arrayBuffer();
      const lv = await LU.load(src, status); started(game, lv, `${game.name} · ${lv.name}` + (lv.place ? ' · ' + lv.place : ''));
    } catch (e) { console.error(e); failed('The level could not be opened: ' + (e.message || e) + '.'); }
  }
  let retry = null, GAME = L.GAMES[0];
  /** The game's logo over its levels, its name kept for screen readers. */
  function logo(game) { const h = $l('launchLevelsTitle'); let img = $l('launchLogo'); if (!img) { img = document.createElement('img'); img.id = 'launchLogo'; img.className = 'launch-logo'; img.alt = ''; h.before(img); }
    img.hidden = !game.logo; if (game.logo) img.src = game.logo; h.classList.toggle('sr-only', !!game.logo); }
  /** The game's levels: the published ones, and in the editor also a random square and a file from this device (a game's
   * own page offers its published levels alone). */
  async function levels(game) {
    GAME = game; show('levels'); $l('launchLevelsTitle').textContent = game.name; logo(game); const lb = $l('launchLevels');
    lb.innerHTML = '<p class="subtle-note">Reading the levels…</p>';
    let list = []; try { const r = await fetch(game.dir + 'levels/index.json', { cache: 'no-cache' }); if (r.ok) list = ((await r.json()).levels || []).filter((x) => x && x.file); } catch (e) { /* offline: the random square and a file remain */ }
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    lb.innerHTML = list.map((x, i) => `<button type="button" class="launch-card" data-level="${i}"><b>${esc(x.name)}</b><small>${esc(x.about || 'A square designed for ' + game.name + '.')}</small><em>${esc([x.place, x.size ? (x.size >= 1000 ? x.size / 1000 + ' km' : x.size + ' m') + ' square' : ''].filter(Boolean).join(' · '))}</em></button>`).join('')
      + (KIOSK ? '' : `<button type="button" class="launch-card" data-random="1"><b>Random square</b><small>A 1 km square of Nova Scotia chosen at random, its forest grown on it.</small><em>Needs a connection · about a minute</em></button>`
      + `<button type="button" class="launch-card" data-file="1"><b>Open a level file</b><small>A level exported from Design on this device (.o3level).</small><em>Not published yet? Try it here</em></button>`);
    if (KIOSK && !list.length) lb.innerHTML = '<p class="subtle-note">The levels could not be read. Check the connection and open the page again.</p>';
    lb._list = list;
  }
  const picker = document.createElement('input'); picker.type = 'file'; picker.accept = '.o3level,.json,.gz,application/json,application/gzip'; picker.hidden = true; box.append(picker);
  picker.addEventListener('change', () => { const f = picker.files && picker.files[0]; picker.value = ''; if (f) playLevel(GAME, { file: f }); });
  $l('launchGames').innerHTML = L.GAMES.map((g) => `<button type="button" class="launch-card" data-game="${g.id}">${g.logo ? `<img class="launch-card-logo" src="${g.logo}" alt="">` : ''}<b>${g.name}</b><small>${g.blurb}</small><em>${g.own ? 'A new city every time' : 'Designed levels · or a random square'}</em></button>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.back === 'close') close(); else if (b.dataset.back) { if (KIOSK && b.dataset.back !== 'levels') levels(KIOSK); else show(b.dataset.back); }
    else if (b.dataset.game) { const g = L.GAMES.find((q) => q.id === b.dataset.game); if (g.own) location.href = g.dir; else levels(g); } else if (b.id === 'launchStop') { if (ctl) ctl.abort(); }
    else if (b.dataset.level != null) playLevel(GAME, { entry: $l('launchLevels')._list[+b.dataset.level] }); else if (b.dataset.random) play(GAME); else if (b.dataset.file) picker.click();
    else if (b.id === 'launchRetry') (retry || (() => play(GAME)))();
  });
  // The editor's OZONE Games button: the games' own site, in a tab of its own so the work in hand stays open.
  { const g = $l('gamesOpen'); if (g) g.addEventListener('click', () => window.open('games/', '_blank', 'noopener')); }
  const gameOf = (id) => L.GAMES.find((g) => g.id === id) || L.GAMES[0];
  if (KIOSK) { $l('launchLevelsTitle').textContent = KIOSK.name; for (const e of box.querySelectorAll('.eyebrow')) e.textContent = KIOSK.name.toUpperCase() + ' / PLAY'; }
  // The Wind Farm Simulator is a tool beside the engine, on a page of its own (windsim/), as the games are: Home lists it with the labs
  // (shell.js is read after this file, so it is told once every script has run).
  if (!KIOSK) document.addEventListener('DOMContentLoaded', () => { if (window.OzoneShell && OzoneShell.register) OzoneShell.register({ id: 'windsim', name: 'Wind Farm Simulator', about: 'Lay out a wind farm on real or generated terrain: turbines placed for energy, roads and crane pads, noise, visibility and flicker', group: 'lab', icon: 'terrain', open: () => window.open('windsim/', '_blank', 'noopener') }); });
  window.OzoneLaunchUI = { kiosk: KIOSK ? KIOSK.id : null, open, close, leave, games: () => { if (KIOSK) { location.href = 'games/'; return; } open(); show('games'); }, play: (id) => play(gameOf(id)), levels: (id) => levels(gameOf(id)), playLevel: (level) => playLevel(gameOf(level.game), { level }) };
})();
