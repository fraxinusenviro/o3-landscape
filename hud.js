/* OZONE LANDSCAPE — one exploration HUD, in Studio's Explore, on an Island and on a Planet (1.80).
 *
 * The three renderers each showed how you travel, where you are and how to leave in a way of their own. This is the one
 * small bar they share: the ways of travelling (Walk — Shift runs — Fly, Orbit, Drive, and the Map where there is one), a
 * compass with the heading, the elevation, the speed, the coordinates, what the ground is, the time of day, the bookmarks
 * of this world, the way Home, and — on an island or a planet — Open in Studio.
 *
 * A renderer mounts it once and feeds it a small state a few times a second:
 *
 *     const hud = OzoneHud.mount(parent, { env: 'island', modes: ['walk', 'drive', 'fly'], onMode, onHome, onStudio,
 *                                          bookmarks: { key: () => worldKey, pose: () => pose, go: (pose) => … } });
 *     hud.update({ mode, heading, elevation, speed, x, z | lat, lon, biome, status, hour });
 *
 * and is told when a way of travelling is chosen. What travelling IS stays with the renderer; this file draws and asks.
 * It is not mounted on a game's own page (body[data-play]), and a renderer goes on without it when it is not there.
 *
 * The first part is a pure core (state to text; no DOM), tested in test/hud.test.js. */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneHud = M; })(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  const NAV = root.OzoneControls || (typeof require === 'function' && typeof module === 'object' ? require('./controls') : null), nav = () => NAV || root.OzoneControls || null;
  const LABEL = { ...(NAV ? NAV.MODE_LABEL : { walk: 'Walk', fly: 'Fly', orbit: 'Orbit', drive: 'Drive' }), map: 'Map' };
  const HINT = { walk: 'Walk · hold Shift to run', fly: 'Fly', orbit: 'Orbit: look down on a place and turn about it', drive: 'Drive a vehicle', map: 'The map: choose a place and travel there' };
  /** The ways of travelling in the order the bar shows them, of those an environment has. */
  const ORDER = ['walk', 'drive', 'fly', 'orbit'];
  const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const wrap360 = (d) => ((d % 360) + 360) % 360;
  /** The compass point of a heading in degrees clockwise from north. */
  const compass = (deg) => POINTS[Math.round(wrap360(deg) / 45) % 8];
  const fmtHeading = (deg) => (num(deg) ? String(Math.round(wrap360(deg)) % 360).padStart(3, '0') + '°' : '—');
  /** A height or distance: metres, then kilometres once they are easier to read. */
  function fmtMetres(m) { if (!num(m)) return '—'; const a = Math.abs(m); return a >= 100000 ? Math.round(m / 1000).toLocaleString('en-US') + ' km' : a >= 10000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m).toLocaleString('en-US') + ' m'; }
  /** A speed given in m/s, as km/h. */
  const fmtSpeed = (v) => (num(v) ? Math.round(Math.abs(v) * 3.6) + ' km/h' : '—');
  /** The time of day from hours (0…24), as HH:MM. */
  function fmtTime(h) { if (!num(h)) return ''; const t = ((h % 24) + 24) % 24, hh = Math.floor(t), mm = Math.floor((t - hh) * 60 + 1e-6); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }
  /** Where you are: latitude and longitude on a planet (or georeferenced ground), else metres east and north of the middle
   *  (the renderers' z runs south, so north is −z). */
  function fmtCoords(s) {
    if (!s) return '';
    if (num(s.lat) && num(s.lon)) { const lon = ((s.lon + 180) % 360 + 360) % 360 - 180; return Math.abs(s.lat).toFixed(3) + '° ' + (s.lat < 0 ? 'S' : 'N') + ' ' + Math.abs(lon).toFixed(3) + '° ' + (lon < 0 ? 'W' : 'E'); }
    if (num(s.x) && num(s.z)) { const e = Math.round(s.x), n = Math.round(-s.z); return 'E ' + (e < 0 ? '−' : '+') + Math.abs(e).toLocaleString('en-US') + ' · N ' + (n < 0 ? '−' : '+') + Math.abs(n).toLocaleString('en-US') + ' m'; }
    return '';
  }
  /** The buttons of the mode selector: [{ id, label, key, on, hint }], the Map last where there is one. */
  function modeItems(modes, mode, hasMap, mapOpen) {
    const have = modes && modes.length ? modes : ORDER, N = nav(), out = ORDER.filter((m) => have.includes(m)).map((m) => ({ id: m, label: LABEL[m], key: N ? N.keyOfMode(m) : '', on: m === mode && !mapOpen, hint: HINT[m] }));
    if (hasMap) out.push({ id: 'map', label: LABEL.map, key: 'M', on: !!mapOpen, hint: HINT.map });
    return out;
  }
  /**
   * What the bar says for a state. Pure.
   * state: { mode, running, heading (° clockwise from north), elevation (m, of the eye or the ground under it), agl (m),
   *          speed (m/s), lat, lon | x, z, biome, status, hour }
   * → { mode, modeLabel, heading, point, needle (° to turn the rose), elevation, agl, speed, coords, biome, time }
   */
  function view(state) {
    const s = state || {}, mode = s.mode || '';
    const up = num(s.agl) && s.agl > 3 && (mode === 'fly' || mode === 'orbit') ? fmtMetres(s.agl) + ' up' : '';
    return { mode, modeLabel: mode === 'walk' && s.running ? 'Run' : LABEL[mode] || '', heading: fmtHeading(s.heading), point: num(s.heading) ? compass(s.heading) : '', needle: num(s.heading) ? -wrap360(s.heading) : 0,
      elevation: num(s.elevation) ? fmtMetres(s.elevation) : '—', agl: up, speed: fmtSpeed(s.speed), coords: fmtCoords(s), biome: [s.biome, s.status].filter(Boolean).join(' · '), time: fmtTime(s.hour) };
  }
  /** One line for a kept pose, under its name in the list of bookmarks. */
  function poseText(pose) { if (!pose) return ''; return [LABEL[pose.mode] || '', fmtCoords(pose), num(pose.alt) ? fmtMetres(pose.alt) : num(pose.y) ? fmtMetres(pose.y) : ''].filter(Boolean).join(' · '); }
  /** Whether a game's own page is showing (the HUD keeps out of it). */
  const kiosk = () => { const d = root.document; return !!(root.OZONE_GAME || (root.OzoneLaunchUI && root.OzoneLaunchUI.kiosk) || (d && d.body && d.body.dataset && d.body.dataset.play)); };

  /* ============================================================================================================ the page */
  const svg = (d, n) => `<svg viewBox="0 0 24 24" width="${n || 18}" height="${n || 18}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
    silent: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
    walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M13 8l-3 4 3 3v6M10 12l-3 1M13 9.5l3 2.5 3 .5M10 16l-3 5"/>',
    drive: '<path d="M4 15l1.6-5.2A2 2 0 0 1 7.5 8.4h9a2 2 0 0 1 1.9 1.4L20 15v3H4z"/><circle cx="7.5" cy="18" r="1.6"/><circle cx="16.5" cy="18" r="1.6"/><path d="M5 12.5h14"/>',
    fly: '<path d="M3 13l18-8-6 16-3-7z"/><path d="M12 14l9-9"/>',
    orbit: '<circle cx="12" cy="12" r="3.2"/><path d="M3.5 14.5c1.5 3 14 1 17-5"/><path d="M20.5 9.5l-.4 3.2-3-.9"/>',
    map: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
    marks: '<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z"/>',
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    studio: '<path d="M3 18l5-9 4 6 3-4 6 7z"/><path d="M15 5l4 4M13 11l6-6"/>',
    look: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 7v3"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    rose: '<circle cx="12" cy="12" r="9.2" stroke-opacity=".45"/><path d="M12 3.2l2.6 7.2H9.4z" fill="currentColor" stroke="none"/><path d="M12 20.8l-2.2-6h4.4z" fill="currentColor" fill-opacity=".3" stroke="none"/>',
  };
  /**
   * Put the bar in `parent`. → { el, update(state), sync(), close(), destroy() }, or null where it has no business (no
   * DOM, a game's own page).
   * opts: { env, modes, map (true where there is a Map), onMode(mode), onMap(), onHome(), onStudio(), onLook(),
   *         bookmarks: { key() → world key, pose() → the pose now, go(pose, mark), describe(pose) → text },
   *         refocus() — called after a click, to give the keys back to the view }
   */
  function mount(parent, opts) {
    const doc = root.document; if (!doc || !parent || !parent.append || kiosk()) return null;
    const o = opts || {}, BM = root.OzoneBookmarks, marks = o.bookmarks && BM ? o.bookmarks : null;
    const el = (tag, attrs, html) => { const e = doc.createElement(tag); for (const k of Object.keys(attrs || {})) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v); } if (html != null) e.innerHTML = html; return e; };
    const bar = el('div', { class: 'ozn-hud', 'data-env': o.env || '', role: 'toolbar', 'aria-label': 'Exploration' });
    const modes = el('div', { class: 'ozn-hud-modes', role: 'radiogroup', 'aria-label': 'Way of travelling' }), studioBtns = []; let walkLabel = null;
    for (const m of modeItems(o.modes || (nav() && nav().modesOf(o.env)) || ORDER, '', !!(o.map && o.onMap), false)) {
      const b = el('button', { type: 'button', class: 'ozn-hud-btn ozn-hud-mode', role: 'radio', 'aria-checked': 'false', 'data-ozn-mode': m.id, title: m.hint + (m.key ? ' (' + m.key + ')' : ''), 'aria-label': m.label }, svg(ICON[m.id])), sp = el('span', { text: m.label });
      b.append(sp); modes.append(b); if (m.id === 'walk') walkLabel = sp;
    }
    const read = el('div', { class: 'ozn-hud-read' });
    const field = (name, title, more) => { const s = el('span', { class: 'ozn-hud-f' + (more ? ' ozn-hud-more' : ''), 'data-f': name, title }); read.append(s); return s; };
    const rose = el('span', { class: 'ozn-hud-rose', title: 'Compass: the pointer is north' }, svg(ICON.rose, 22));
    const F = { compass: field('compass', 'Heading'), elevation: field('elevation', 'Elevation above the sea'), agl: field('agl', 'Height above the terrain', true), speed: field('speed', 'Speed'), coords: field('coords', 'Where you are', true), biome: field('biome', 'The terrain here', true), time: field('time', 'Time of day', true) };
    const hdg = el('b', {}), pt = el('i', {}); F.compass.classList.add('ozn-hud-compass'); F.compass.append(rose, hdg, pt);
    const acts = el('div', { class: 'ozn-hud-acts' });
    const act = (id, label, title, cls, text) => { const b = el('button', { type: 'button', class: 'ozn-hud-btn' + (cls ? ' ' + cls : ''), 'data-act': id, title, 'aria-label': label }, svg(ICON[id])); if (text) b.append(el('span', { text })); if (id === 'studio') studioBtns.push(b); return b; };
    const fine = !root.matchMedia || !root.matchMedia('(pointer:coarse)').matches;
    const bLook = o.onLook && fine ? act('look', 'Mouse look', 'Mouse look: the pointer is taken and moving the mouse turns the view (L; Esc gives it back)') : null;
    const bMarks = act('marks', marks ? 'Bookmarks and more' : 'More', marks ? 'Bookmarks: keep this view, or go back to one' : 'More', marks ? '' : 'ozn-hud-nomarks'); bMarks.setAttribute('aria-expanded', 'false');
    const bStudio = o.onStudio ? act('studio', 'Open in Studio', 'Open the terrain around you as a Studio project, to edit it in detail', 'ozn-hud-wide ozn-hud-go', 'Open in Studio') : null;
    const bHome = o.onHome ? act('home', 'Home', 'Back to OZONE Landscape Home: Studio, Island, Planet', 'ozn-hud-wide') : null;
    const audio = root.OzoneAudio;
    const speaker = o.env !== 'studio' && audio && !audio.state.disabled ? act('mute', 'Mute sound', 'Mute sound') : null;
    function syncSound() {
      if (!speaker) return;
      const off = audio.state.muted || !audio.state.on;
      speaker.innerHTML = svg(off ? ICON.silent : ICON.mute);
      speaker.title = off ? 'Unmute sound' : 'Mute sound';
      speaker.setAttribute('aria-label', speaker.title);
      speaker.setAttribute('aria-pressed', String(off));
      speaker.classList.toggle('ozn-on', off);
    }
    if (speaker) { syncSound(); root.addEventListener('ozone-audio', syncSound); }
    acts.append(...[bLook, speaker, bMarks, bStudio, bHome].filter(Boolean));
    /* The panel: the rest of the read-out and the two ways out when the bar is small, and this world's bookmarks. */
    const panel = el('div', { class: 'ozn-hud-panel', hidden: true, role: 'group', 'aria-label': 'Bookmarks' });
    const detail = el('div', { class: 'ozn-hud-detail' }), D = { coords: el('span', {}), biome: el('span', {}), time: el('span', {}) }; detail.append(D.coords, D.biome, D.time);
    const name = el('input', { type: 'text', class: 'ozn-hud-name', maxlength: '48', placeholder: 'Name this view (optional)', 'aria-label': 'Name for the bookmark', autocomplete: 'off', spellcheck: 'false' });
    const bSave = el('button', { type: 'button', class: 'ozn-hud-btn ozn-hud-save', 'data-act': 'save', title: 'Keep this view as a bookmark of this world' }, svg(ICON.plus, 14)); bSave.append(el('span', { text: 'Save view' }));
    const head = el('div', { class: 'ozn-hud-panel-head' }); head.append(name, bSave);
    const list = el('ul', { class: 'ozn-hud-list' }), empty = el('p', { class: 'ozn-hud-empty' });
    const outs = el('div', { class: 'ozn-hud-outs' });
    if (o.onStudio) outs.append(act('studio', 'Open in Studio', 'Open the terrain around you as a Studio project', 'ozn-hud-go', 'Open in Studio')); if (o.onHome) outs.append(act('home', 'Home', 'Back to OZONE Landscape Home', '', 'Home'));
    if (marks) panel.append(detail, el('div', { class: 'ozn-hud-panel-title', text: 'BOOKMARKS' }), head, list, empty, outs); else panel.append(detail, outs);
    bar.append(modes, read, acts, panel); parent.append(bar);

    let last = {}, mode = '', mapOpen = false, studioOff = false, lookOn = false;
    const set = (node, key, text) => { if (last[key] !== text) { last[key] = text; node.textContent = text; } };
    function syncModes() { for (const b of modes.children) { const on = b.dataset.oznMode === 'map' ? mapOpen : b.dataset.oznMode === mode && !mapOpen; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.classList.toggle('ozn-on', on); } bar.dataset.oznNow = mode; }
    function renderMarks() {
      if (!marks) return; const key = marks.key && marks.key(), items = key ? BM.list(key) : []; list.replaceChildren();
      for (const m of items) {
        const li = el('li', {}), go = el('button', { type: 'button', class: 'ozn-hud-mark', 'data-id': m.id, title: 'Go to this view' }), b = el('b', { text: m.name }), sm = el('small', { text: (marks.describe && marks.describe(m.pose)) || poseText(m.pose) });
        go.append(b, sm); li.append(go, el('button', { type: 'button', class: 'ozn-hud-del', 'data-del': m.id, title: 'Take this bookmark away', 'aria-label': 'Take away ' + m.name }, svg(ICON.x, 13))); list.append(li);
      }
      empty.textContent = !key ? 'Bookmarks are kept for a world once it is open.' : items.length ? '' : 'No bookmarks here yet. Save a view to come back to it.'; empty.hidden = !!(key && items.length);
    }
    function openPanel(on) { panel.hidden = !on; bMarks.setAttribute('aria-expanded', String(!!on)); bMarks.classList.toggle('ozn-on', !!on); bar.classList.toggle('ozn-panel-open', !!on); if (on) { modes.classList.remove('ozn-open'); renderMarks(); } }
    const give = (e) => { if (e && e.detail > 0) { const a = doc.activeElement; if (a && a.blur && bar.contains(a) && a.tagName !== 'INPUT') a.blur(); if (o.refocus) o.refocus(); } };
    const call = (fn, ...args) => { try { return fn && fn(...args); } catch (err) { if (root.console) console.warn('[hud]', err); } };
    bar.addEventListener('click', (e) => {
      const t = e.target && e.target.closest && e.target.closest('button'); if (!t || !bar.contains(t)) return;
      if (t.dataset.oznMode) {
        const id = t.dataset.oznMode, small = bar.classList.contains('ozn-compact');
        if (small && !modes.classList.contains('ozn-open')) { modes.classList.add('ozn-open'); openPanel(false); return; } // the small bar shows the way you travel now; a tap opens the others
        modes.classList.remove('ozn-open');
        if (id === 'map') call(o.onMap); else if (id !== mode || mapOpen) call(o.onMode, id);
        give(e); return;
      }
      if (t.dataset.id) { const key = marks.key(), m = BM.find(BM.list(key), t.dataset.id); openPanel(false); if (m) call(marks.go, m.pose, m); give(e); return; }
      if (t.dataset.del) { BM.drop(marks.key(), t.dataset.del); renderMarks(); return; }
      const a = t.dataset.act;
      if (a === 'mute') { audio.mute(audio.state.on && !audio.state.muted); give(e); }
      else if (a === 'marks') { openPanel(panel.hidden); if (panel.hidden) give(e); }
      else if (a === 'save') { const key = marks.key(), pose = key && call(marks.pose); if (pose) { BM.save(key, pose, name.value); name.value = ''; renderMarks(); } }
      else if (a === 'home') { openPanel(false); call(o.onHome); }
      else if (a === 'studio') { if (studioOff) return; openPanel(false); call(o.onStudio); }
      else if (a === 'look') { call(o.onLook); give(e); }
    });
    name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); bSave.click(); } else if (e.key === 'Escape') { e.preventDefault(); openPanel(false); name.blur(); if (o.refocus) o.refocus(); } });
    name.addEventListener('keyup', (e) => e.stopPropagation());
    // The bar is not part of the view: a press on it does not start a look-drag or a brush stroke underneath.
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'dblclick', 'contextmenu']) bar.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    const away = (e) => { if (bar.contains(e.target)) return; if (!panel.hidden && !(doc.activeElement === name)) openPanel(false); modes.classList.remove('ozn-open'); };
    doc.addEventListener('pointerdown', away, true);
    const mq = root.matchMedia ? root.matchMedia('(max-width:760px),(max-height:520px)') : null, fit = () => bar.classList.toggle('ozn-compact', !!(o.compact || (mq && mq.matches)));
    if (mq) { if (mq.addEventListener) mq.addEventListener('change', fit); else if (mq.addListener) mq.addListener(fit); } fit();

    return {
      el: bar,
      /** Show a state (see view()). Cheap to call often: only what changed is written. */
      update(state) {
        const s = state || {}, v = view(s);
        if (v.mode !== mode || !!s.mapOpen !== mapOpen) { mode = v.mode; mapOpen = !!s.mapOpen; syncModes(); }
        if (walkLabel) set(walkLabel, 'walkLabel', s.mode === 'walk' && s.running ? 'Run' : LABEL.walk);
        set(hdg, 'heading', v.heading); set(pt, 'point', v.point); if (last.needle !== v.needle) { last.needle = v.needle; rose.style.transform = 'rotate(' + v.needle.toFixed(1) + 'deg)'; }
        set(F.elevation, 'elevation', v.elevation); set(F.agl, 'agl', v.agl); set(F.speed, 'speed', v.speed); set(F.coords, 'coords', v.coords); set(F.biome, 'biome', v.biome); set(F.time, 'time', v.time);
        set(D.coords, 'dcoords', v.coords); set(D.biome, 'dbiome', v.biome); set(D.time, 'dtime', v.time);
        const off = s.studio === false; if (off !== studioOff) { studioOff = off; for (const b of studioBtns) { b.disabled = off; b.title = off ? (s.studioWhy || 'This terrain cannot be opened in Studio (open water, or off the land)') : 'Open the terrain around you as a Studio project, to edit it in detail'; } }
        if (bLook && !!s.looking !== lookOn) { lookOn = !!s.looking; bLook.classList.toggle('ozn-on', lookOn); bLook.setAttribute('aria-pressed', String(lookOn)); }
      },
      /** The bookmarks again (after the world changed). */
      sync() { last = {}; if (!panel.hidden) renderMarks(); },
      close() { openPanel(false); modes.classList.remove('ozn-open'); },
      destroy() { if (speaker) root.removeEventListener('ozone-audio', syncSound); doc.removeEventListener('pointerdown', away, true); if (mq) { if (mq.removeEventListener) mq.removeEventListener('change', fit); else if (mq.removeListener) mq.removeListener(fit); } bar.remove(); },
    };
  }

  return { ORDER, LABEL, compass, fmtHeading, fmtMetres, fmtSpeed, fmtTime, fmtCoords, modeItems, view, poseText, kiosk, mount };
});
