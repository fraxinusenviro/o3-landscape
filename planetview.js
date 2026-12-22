/* OZONE — the planet, seen (planetview.js).
 *
 * planet.js makes a small planet as numbers; this draws it and lets you travel on it, and is the start screen's third
 * pane. It has its own canvas and WebGL context over the engine's (the engine's own drawing rests while it is up), so
 * nothing of the flat-square renderer had to learn about spheres.
 *
 * THE GROUND      The tiles planet.js picks for the eye are built a few a frame, nearest first, and kept; until a tile is
 *                 ready the nearest finished tile above it in the quadtree is drawn in its place. Everything is drawn
 *                 relative to the eye, so a walker on a 100 km world is as steady as one on a 2 km world.
 * THE SEA         Not a mesh: the ground below the sea is drawn flat at sea level and coloured by its depth, with the
 *                 sun's glint and the sky's reflection, so the shore is exact at any distance.
 * THE AIR         One scattering model for the sky, the limb seen from space, the haze over distant ground and the colour
 *                 of sunlight at the ground: a shell of thinning air, Rayleigh and Mie single scattering marched along
 *                 the view ray, the sun's own path through the air (or the planet) marched toward the sun. Blue days,
 *                 red sunsets, the terminator and a night side with stars all come from it.
 * TRAVEL          ORBIT hangs over a point: drag to turn the globe under you, wheel to come down or go up, right-drag to
 *                 tilt and turn. FLY is free flight with "up" always away from the planet. WALK keeps you on the ground.
 * THE PLANTS      Near the ground, trees and shrubs are grown in small tiles round the viewer from the biome there, and
 *                 dropped behind: there is no budget for the whole planet, only for what is near. Farther off the forest
 *                 is its canopy colour on the ground.
 * LANDING         Any spot can be cut out as a flat working square (planet.js patch) and opened as an ordinary project:
 *                 hydrology, biomes to repaint, earthworks and the studios, as for any generated world. What is done to
 *                 the square is not drawn back onto the globe. */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzonePlanet && document.getElementById('plPane')) (function () {
  'use strict';
  const PL = window.OzonePlanet, NAV = window.OzoneControls, MG = window.OzoneMidground, $p = (id) => document.getElementById(id), box = $p('mapPicker'), STORE = 'ozone.planetPick', PI = Math.PI;
  const ML = () => window.HRDEMMapLoader, TE = () => window.TerrainExplorer, UI = () => window.OzoneProcUI;
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, newSeed = () => 1 + Math.floor(Math.random() * 999998);
  const NIGHT = { glow: clamp(Number(lsGet('ozone.planetNightLight') ?? 0.55) || 0, 0, 1) }; // the Night light (Light and weather), 0..1
  const km = (m) => (m >= 1000 ? +(m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km' : Math.round(m) + ' m');
  const where = (lat, lon) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix3 = (a, b, s, t) => [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t];

  /* ============================================================================================ the start screen's pane */
  let pick = (() => { let o = null; try { o = JSON.parse(lsGet(STORE) || 'null'); } catch (e) { /* not there */ } // A planet chosen before erosion (1.95) takes the default; a planet saved with its squares keeps its own settings.
    return PL.normalize(o ? ('erosion' in o ? o : { ...o, erosion: PL.EROSION_DEFAULT }) : { seed: newSeed(), erosion: PL.EROSION_DEFAULT }); })(), name = '', busy = false, drawTimer = 0, turn = 20;
  const status = (m, kind) => { const e = $p('plStatus'); e.textContent = m || ''; e.dataset.kind = kind || ''; };
  function sync() {
    $p('plSeed').value = pick.seed; $p('plName').value = name; $p('plName').placeholder = PL.nameFor(pick);
    const custom = !PL.RADII.includes(pick.radius), sel = $p('plRadius'); sel.value = custom ? 'custom' : String(pick.radius); $p('plRadiusCustomRow').hidden = !custom; if (custom) $p('plRadiusCustom').value = +(pick.radius / 1000).toFixed(1);
    for (const [id, k, f] of [['plSea', 'sea', (v) => (v > 0 ? 'more sea' : v < 0 ? 'more land' : 'even')], ['plRelief', 'relief', (v) => v.toFixed(2) + '×'], ['plTemp', 'temp', (v) => (v > 0 ? 'warmer' : v < 0 ? 'colder' : 'temperate')], ['plSharp', 'sharp', (v) => v.toFixed(2) + '×'], ['plOpen', 'open', (v) => Math.round(v * 100) + '%'], ['plDens', 'dens', (v) => Math.round(v * 100) + '%'], ['plErosion', 'erosion', (v) => (v ? String(v) : 'off')]]) { const r = $p(id); r.value = pick[k]; $p(id + 'Value').textContent = f(pick[k]); if (typeof setRangeBackground === 'function') setRangeBackground(r); }
    $p('plRidge').value = String(pick.ridge); $p('plRoads').checked = !!pick.roads; $p('plCover').value = String(pick.cover);
    for (const [id, k, f] of GEO_SLIDERS) { const r = $p(id); if (!r) continue; r.value = pick[k]; $p(id + 'Value').textContent = f(pick[k]); if (typeof setRangeBackground === 'function') setRangeBackground(r); }
    for (const [id, k] of GEO_CHECKS) if ($p(id)) $p(id).checked = !!pick[k];
    if ($p('plClasses')) { const on = pick.chp > 0; $p('plClasses').checked = on; for (const k of ['che', 'chi', 'chp']) { const e = $p('pl' + k[0].toUpperCase() + k.slice(1)); e.value = on ? pick[k] : PL.CLASS_HA[k]; e.disabled = !on; } }
    if ($p('plGeoNote')) { const n = PL.GEO_KEYS.filter((k) => pick[k] !== PL.GEO_DEFAULTS[k]).length; $p('plGeoNote').textContent = n ? `${n} setting${n > 1 ? 's' : ''} changed · they stay with the planet, and with any square landed on it` : 'At the defaults: the planet is made as it always was'; }
    const R = pick.radius, eye = Math.sqrt(2 * R * 1.7 + 1.7 * 1.7);
    $p('plNote').textContent = `${km(2 * PI * R)} round · ${Math.round(4 * PI * R * R / 1e6).toLocaleString()} km² · the horizon ${Math.round(eye)} m from a walker's eye · a walk round it ${(2 * PI * R / 6 / 3600).toFixed(1)} h at a run`;
    lsSet(STORE, JSON.stringify(pick)); clearTimeout(drawTimer); drawTimer = setTimeout(draw, (PVW.layer !== 'off' || pick.erosion > 0) && PVW.key !== JSON.stringify(pick) ? 350 : 90);
  }
  /* GEOLOGY AND WATER: the planet's own settings (planet.js normalize, set here before it is made) and a preview of them on
   * the disc: the planet, the planet with its rivers, or a diagnostic layer (planetenv.js). Layers past the rock's own work
   * the rivers out first (coarse, here on the page), and with landscape evolution on, the evolution before them. The world
   * (and its water) is kept while only the view turns or the layer changes. */
  const EVX = window.OzonePlanetEnv, GEO_ROCK = new Set(['province', 'lithology', 'dip', 'fracture', 'erodibility']);
  const PVW = { layer: lsGet('ozone.planetPreview') || 'off', key: '', w: null, wet: false, facts: '' };
  if (PVW.layer !== 'off' && PVW.layer !== 'water' && !(EVX && EVX.LAYERS[PVW.layer])) PVW.layer = 'off';
  const times = (v) => v.toFixed(2) + '×';
  const GEO_SLIDERS = [['plProv', 'prov', times], ['plFold', 'fold', (v) => (v === 0 ? 'flat' : times(v))], ['plVolc', 'volc', (v) => (v === 0 ? 'none' : times(v))],
    ['plRain', 'rain', (v) => (v === 0 ? 'as the climate' : (v > 0 ? 'wetter ' : 'drier ') + Math.abs(v).toFixed(1))], ['plPerm', 'perm', times], ['plEvolve', 'evolve', (v) => (v === 0 ? 'off' : times(v))]];
  const GEO_CHECKS = [['plGeo', 'geo'], ['plRoute', 'route'], ['plIncise', 'incise'], ['plGbio', 'gbio'], ['plDendr', 'dendr']];
  /** The world for the preview, with its water and evolution where the layer asks for them (kept while pick is unchanged). */
  function previewWorld() {
    const key = JSON.stringify(pick), wet = PVW.layer !== 'off' && !GEO_ROCK.has(PVW.layer);
    if (PVW.key !== key) { PVW.key = key; PVW.wet = false; PVW.facts = ''; PVW.w = PL.make(pick); const ho = PL.hydroOptionsFor(pick); if (EVX && (Object.keys(ho).length || PVW.layer !== 'off')) EVX.attach(PVW.w, PL, ho);
      // Erosion shows on the preview whatever the layer: worn on a coarse grid (96 a face's side), as the globe wears it finer.
      if (pick.erosion > 0) { const evo = PVW.w.evolveData({ cap: 96 }); PVW.w.setEvolution(evo); PVW.ero = `erosion: valleys cut up to ${Math.round(-evo.ledger.maxCut)} m (coarsely, for the preview)`; } else PVW.ero = ''; }
    const w = PVW.w;
    if (wet && !PVW.wet) { PVW.wet = true; const ho = PL.hydroOptionsFor(pick), t0 = performance.now(), f = [];
      if (EVX && !w.env) EVX.attach(w, PL, ho);
      if (pick.erosion > 0) f.push(PVW.ero); else if (pick.evolve > 0) { const evo = w.evolveData({ cap: 48 }); w.setEvolution(evo); const L = evo.ledger; f.push(`evolution: cut up to ${Math.round(-L.maxCut)} m, filled up to ${Math.round(L.maxFill)} m`); }
      w.setWater(w.hydroData(96, { ...ho, fields: true })); const st = w.hydro.stats(); f.unshift(`${st.streams.toLocaleString()} stream pieces · ${st.lakes} lakes` + (pick.chp > 0 ? ` · ephemeral, intermittent and permanent from ${st.classHa.slice().reverse().map((v) => +v.toFixed(1)).join(', ')} ha at this coarse preview` : ''));
      PVW.facts = f.join(' · ') + ` · worked out coarsely in ${Math.round(performance.now() - t0)} ms`; }
    return w;
  }
  function draw() {
    if ($p('plPane').hidden) return; const cv = $p('plCanvas'), heavy = (PVW.layer !== 'off' && !GEO_ROCK.has(PVW.layer) && (PVW.key !== JSON.stringify(pick) || !PVW.wet)) || (pick.erosion > 0 && PVW.key !== JSON.stringify(pick));
    if (heavy && !draw.waiting) { draw.waiting = true; { const wetL = PVW.layer !== 'off' && !GEO_ROCK.has(PVW.layer), wear = pick.evolve > 0 || pick.erosion > 0; status(wetL ? (wear ? 'Wearing the land down and working out the rivers…' : 'Working out the rivers…') : 'Wearing the land down…', 'busy'); } setTimeout(() => { draw(); draw.waiting = false; }, 30); return; }
    let w; try { w = previewWorld(); } catch (e) { console.error(e); status('The preview could not be drawn: ' + (e.message || e), 'error'); return; }
    if (heavy) status('');
    const L = PVW.layer, env = EVX && L !== 'off' && L !== 'water' ? EVX.of(w, PL) : null, a = {};
    const pv = PL.preview(w, 224, 18, turn, { water: L !== 'off' && !GEO_ROCK.has(L), colour: env ? (d, e, slope) => EVX.colour(L, env.attributes(d, e, slope, 0, a)) : null }), sv = PL.survey(w, 2500);
    const small = document.createElement('canvas'); small.width = small.height = pv.px; small.getContext('2d').putImageData(new ImageData(pv.rgba, pv.px, pv.px), 0, 0);
    const g = cv.getContext('2d'); g.fillStyle = '#05080c'; g.fillRect(0, 0, cv.width, cv.height); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, cv.width, cv.height);
    $p('plFacts').textContent = `Radius ${km(pick.radius)} · ${Math.round(sv.land * 100)}% land · highest ground about ${Math.round(sv.top)} m · drag the globe to turn it` + (PVW.facts && L !== 'off' && !GEO_ROCK.has(L) ? ' · ' + PVW.facts : '');
    const lg = env ? EVX.legend(L) : null, sw = (c) => `<i style="background:rgb(${c.join(',')})"></i>`;
    if (Array.isArray(lg)) $p('plLegend').innerHTML = `<span><b>${EVX.LAYERS[L]}</b></span>` + lg.map(([n, c]) => `<span>${sw(c)}${n}</span>`).join('');
    else if (lg) $p('plLegend').innerHTML = `<span><b>${EVX.LAYERS[L]}</b></span><span>${lg.low}</span><span><i style="width:90px;background:linear-gradient(90deg,${lg.stops.map((c) => `rgb(${c.join(',')})`).join(',')})"></i></span><span>${lg.high}</span>`;
    else $p('plLegend').innerHTML = Object.entries(sv.share).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([b, v]) => `<span><i style="background:rgb(${PL.BIOMES[b].rgb.join(',')})"></i>${PL.BIOMES[b].name} ${v >= 0.01 ? Math.round(v * 100) : '<1'}%</span>`).join('') + (L === 'water' ? '<span><i style="background:rgb(70,128,172)"></i>Rivers and lakes</span>' : '');
    donut(sv); naturalSurvey(); if (MIXED) MIXED.refresh();
  }
  /* THE BIOME MIX (the Ecology tab; planet.js p.mix, mixeditor.js): the land's biomes as the climate makes them, or as set.
   * The shares as generated come from the planet without its mix (kept while nothing else changes). */
  const NAT = { key: '', share: {} };
  function naturalSurvey() { const q = { ...pick }; delete q.mix; const key = JSON.stringify(q); if (NAT.key === key) return NAT.share;
    const sv = pick.mix ? PL.survey(PL.make(q), 2500) : PL.survey(PVW.key === key ? PVW.w : PL.make(q), 2500), sh = {}; for (const [b, v] of Object.entries(sv.share)) if (!PL.MIX_FIXED.has(b) && !PL.BIOMES[b].sea) sh[b] = v; NAT.key = key; NAT.share = sh; return sh; }
  const MIX_GROUP = (id) => (PL.BIOMES[id].farm ? 'Farmland' : /desert|erg|reg|cactus|saltflat|badlands|desertscrub/.test(id) ? 'Desert' : PL.BIOMES[id].hue ? 'Strange country' : /beach|wavecut|marsh|floodplain|mangrove/.test(id) ? 'Shore and wetland' : 'Natural');
  const MIXED = window.OzoneMixEditor && $p('plMix') ? OzoneMixEditor($p('plMix'), {
    biomes: ['Natural', 'Shore and wetland', 'Desert', 'Farmland', 'Strange country'].flatMap((g) => PL.BIOME_IDS.filter((id) => !PL.MIX_FIXED.has(id) && MIX_GROUP(id) === g).map((id) => ({ id, name: PL.BIOMES[id].name, rgb: PL.BIOMES[id].rgb, group: g }))),
    natural: () => NAT.share, mix: () => pick.mix || null, apply: (m) => set({ mix: m }),
    note: 'Shares are of the land; the sea, ice on it, the rivers and lakes and what is painted stay as they are. Each biome keeps to the climate and ground that suit it, and the one the climate makes is kept wherever it can be; farmland is laid out in fields. The mix stays with the planet and with any square landed on it.' }) : null;
  /* LAND COVER (the Ecology tab): the share of the land (the sea's biomes left out) in each biome, as a ring; the eight largest named, the rest together. */
  function donut(sv) {
    const cv = $p('plDonut'), key = $p('plDonutKey'); if (!cv || !key) return;
    const all = Object.entries(sv.share).filter(([b]) => PL.BIOMES[b] && !PL.BIOMES[b].sea).sort((a, b) => b[1] - a[1]), top = all.slice(0, 8), rest = all.slice(8).reduce((s, [, v]) => s + v, 0);
    const parts = top.map(([b, v]) => [PL.BIOMES[b].name, v, `rgb(${PL.BIOMES[b].rgb.join(',')})`]); if (rest > 0.001) parts.push(['Other', rest, '#59616b']);
    const tot = parts.reduce((s, p) => s + p[1], 0) || 1, g = cv.getContext('2d'), W = cv.width, c = W / 2, R = W / 2 - 4, r = R * 0.62; let a0 = -Math.PI / 2;
    g.clearRect(0, 0, W, W);
    for (const [, v, col] of parts) { const a1 = a0 + (v / tot) * Math.PI * 2; g.beginPath(); g.arc(c, c, R, a0, a1); g.arc(c, c, r, a1, a0, true); g.closePath(); g.fillStyle = col; g.fill(); a0 = a1; }
    g.fillStyle = '#e8edf2'; g.textAlign = 'center'; g.font = `600 ${Math.round(W / 8)}px system-ui, sans-serif`; g.fillText(Math.round(sv.land * 100) + '%', c, c + W / 40);
    g.font = `${Math.round(W / 15)}px system-ui, sans-serif`; g.fillStyle = '#9aa6b2'; g.fillText('land', c, c + W / 7);
    key.innerHTML = parts.map(([n, v, col]) => `<span><i style="background:${col}"></i>${n}<b>${v / tot >= 0.01 ? Math.round(v / tot * 100) : '<1'}%</b></span>`).join('');
  }
  const set = (o) => { pick = PL.normalize({ ...pick, ...o }); status(''); sync(); };
  $p('plRadius').innerHTML = PL.RADII.map((r) => `<option value="${r}">${r / 1000} km</option>`).join('') + '<option value="custom">Custom…</option>';
  $p('plSeed').addEventListener('change', (e) => set({ seed: e.target.value }));
  $p('plDice').addEventListener('click', () => set({ seed: newSeed() }));
  $p('plRadius').addEventListener('change', (e) => set({ radius: e.target.value === 'custom' ? Number($p('plRadiusCustom').value) * 1000 : e.target.value }));
  $p('plRadiusCustom').addEventListener('change', (e) => set({ radius: Number(e.target.value) * 1000 }));
  for (const [id, k] of [['plSea', 'sea'], ['plRelief', 'relief'], ['plTemp', 'temp'], ['plSharp', 'sharp'], ['plOpen', 'open'], ['plDens', 'dens'], ['plErosion', 'erosion']]) $p(id).addEventListener('input', (e) => set({ [k]: e.target.value }));
  $p('plCover').addEventListener('change', (e) => set({ cover: e.target.value }));
  $p('plRidge').addEventListener('change', (e) => set({ ridge: e.target.value }));
  $p('plRoads').addEventListener('change', (e) => set({ roads: e.target.checked ? 1 : 0 }));
  $p('plName').addEventListener('input', (e) => { name = e.target.value; });
  if ($p('plPreview')) {
    $p('plPreview').innerHTML = '<option value="off">The planet</option><option value="water">The planet and its rivers</option>' + (EVX ? Object.keys(EVX.LAYERS).map((k) => `<option value="${k}">${EVX.LAYERS[k]}</option>`).join('') : '');
    $p('plPreview').value = PVW.layer; $p('plPreview').addEventListener('change', (e) => { PVW.layer = e.target.value; lsSet('ozone.planetPreview', PVW.layer); clearTimeout(drawTimer); drawTimer = setTimeout(draw, 30); });
    for (const [id, k] of GEO_SLIDERS) $p(id).addEventListener('input', (e) => set({ [k]: e.target.value }));
    for (const [id, k] of GEO_CHECKS) $p(id).addEventListener('change', (e) => set({ [k]: e.target.checked ? 1 : 0 }));
    if ($p('plClasses')) { $p('plClasses').addEventListener('change', (e) => set(e.target.checked ? { ...PL.CLASS_HA } : { che: 0, chi: 0, chp: 0 }));
      for (const k of ['che', 'chi', 'chp']) $p('pl' + k[0].toUpperCase() + k.slice(1)).addEventListener('change', (e) => { if (pick.chp > 0 || k !== 'chp') set({ [k]: Math.max(k === 'chp' ? 1 : 0, +e.target.value || 0) }); }); }
    $p('plGeoReset').addEventListener('click', () => set({ ...PL.GEO_DEFAULTS }));
    if (PL.GEO_KEYS.some((k) => pick[k] !== PL.GEO_DEFAULTS[k])) $p('plGeoBox').open = true;
  }
  $p('plCancel').addEventListener('click', () => { if (!busy) $p('mpCancel').click(); });
  $p('plGo').addEventListener('click', () => explore());
  { const cv = $p('plCanvas'); let down = null; cv.addEventListener('pointerdown', (e) => { down = e.clientX; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (down == null) return; turn -= (e.clientX - down) * 0.6; down = e.clientX; clearTimeout(drawTimer); drawTimer = setTimeout(draw, 30); });
    cv.addEventListener('pointerup', () => { down = null; }); cv.addEventListener('pointercancel', () => { down = null; }); }
  window.addEventListener('ozone:startsource', (e) => { if (e.detail === 'planet') { $p('plCancel').textContent = $p('mpCancel').textContent; sync(); } });
  $p('mpNew').addEventListener('click', () => { if (box.dataset.src !== 'planet' || busy) return; ML().areas.active(null); ML().areas.render(); name = ''; set({ seed: newSeed() }); status('A new planet: set its size, sea and climate, then explore it.'); });
  new MutationObserver(() => { if (!box.hidden && box.dataset.src === 'planet') { $p('plCancel').textContent = $p('mpCancel').textContent; clearTimeout(drawTimer); drawTimer = setTimeout(draw, 60); } }).observe(box, { attributes: true, attributeFilter: ['hidden'] });
  const planetName = () => name.trim() || PL.nameFor(pick);
  function explore(at) { if (busy) return; status('Opening the planet…', 'busy'); setTimeout(() => { try { open(pick, planetName(), at); status(''); box.hidden = true; } catch (e) { console.error(e); status('The planet could not be drawn: ' + (e.message || e), 'error'); } }, 30); }

  /* ====================================================================================================== the view */
  const IMP_C = 5; // the far trees' pictures: a grid of IMP_C × IMP_C kinds (forestlayer.js has at most that many archetypes drawn)
  const TILE_N = 48, VEG_R = 300, FAR_R = 1500, EYE = NAV.EYE, WATER_NEAR = 6000, FOV = 55 * PI / 180;
  let el = null, cv = null, gl = null, G = null, world = null, wname = '', active = false, raf = 0, last = 0, frame = 0;
  const cam = { pos: [0, 0, 1], h: [0, 1, 0], pitch: -PI / 2, mode: 'orbit' }, keys = new Set();
  let sunLon = 0, spin = false, marker = null, auto = null, spot = null, spotAt = 0, anim = null, tiles = new Map(), chunks = new Map(), queue = [], vqueue = [], agl = 1, ground = 0, landSize = 1000, foot = null, footKey = '', stats = {};

  const HTML = `<canvas id="planetCanvas" tabindex="0" aria-label="The planet"></canvas>
<div class="gv-top"><div class="gv-title"><b id="gvName"></b><small id="gvSub"></small></div>
<div class="gv-modes" role="radiogroup" aria-label="How you travel"><button type="button" data-gvmode="walk" title="Walk on the ground: drag to look, W A S D to move, Shift to run">WALK</button><button type="button" data-gvmode="fly" title="Fly freely: drag to look, W A S D to move, E and Q to climb and sink, Shift for speed">FLY</button><button type="button" data-gvmode="orbit" title="Hang over a point: drag to turn the globe, wheel to come down or go up, right-drag (or Shift-drag) to tilt and turn">ORBIT</button><button type="button" data-gvmode="drive" title="Drive a vehicle (4): W or ↑ for the throttle, S or ↓ to brake and reverse, A D or ← → to steer, Space for the handbrake, V for the view from the cab, R to put it back on a road. It starts on the nearest road, if the planet has roads">DRIVE</button></div>
<button type="button" class="update-button oz-update" hidden title="A newer version has been published. Click to load it (what is kept in this browser stays)"><span class="tiny-dot"></span>UPDATE AVAILABLE</button><button id="gvStart" class="quiet-button" type="button" title="Back to OZONE Landscape Home: Studio, Island, Planet">⌂ HOME</button></div>
<div id="gvRead" class="gv-read" aria-live="off"></div>
<canvas id="gvTrackCv" class="gv-track-cv" aria-hidden="true"></canvas>
<div id="gvMini" class="gv-mini" hidden><div class="gv-mini-head"><b>MAP</b><button type="button" id="gvMiniOut" title="Show more country (zoom out)">−</button><button type="button" id="gvMiniIn" title="Show less country (zoom in)">+</button><button type="button" id="gvMiniFold" title="Fold the mini map away" aria-label="Fold the mini map">▾</button></div><canvas id="gvMiniCv" aria-label="Mini map: tap to open the map with a pin there"></canvas><small id="gvMiniScale"></small></div>
<button type="button" id="gvMiniShow" class="gv-mini-show" hidden title="Show the mini map">▦ MINI MAP</button>
<div id="gvGo" class="gv-map-go gv-go" hidden><span id="gvGoPin"></span><span class="gv-map-as">Arrive <span role="radiogroup" aria-label="Arrive as"><button type="button" data-gvgo="orbit">ORBIT</button><button type="button" data-gvgo="fly">FLY</button><button type="button" data-gvgo="walk">WALK</button><button type="button" data-gvgo="drive">DRIVE</button></span></span><button id="gvGoBtn" class="primary-button" type="button">GO <span class="button-arrow">→</span></button><button id="gvGoX" class="quiet-button" type="button" aria-label="Take the pin away" title="Take the pin away (Esc)">✕</button></div>
<div class="gv-rail" role="toolbar" aria-label="Quick tools"><button type="button" id="gvMapBtn" title="The map: the whole planet flat; tap a place to travel there (M)"><i>▦</i>MAP</button><hr />
<button type="button" data-gvtool="look" title="Look and travel only: nothing is changed"><i>◉</i>LOOK</button><button type="button" data-gvtool="paint" title="Paint a biome on the land (its biome and brush are in the panel, under Work on the planet)"><i>▨</i>PAINT</button><button type="button" data-gvtool="raise" title="Raise the ground under the brush"><i>▲</i>RAISE</button><button type="button" data-gvtool="lower" title="Lower the ground under the brush"><i>▼</i>LOWER</button><button type="button" data-gvtool="level" title="Level the ground to the height where the stroke began"><i>═</i>LEVEL</button><button type="button" id="gvUndoQ" title="Take back the last stroke"><i>↶</i>UNDO</button><hr />
<button type="button" id="gvFoldQ" title="Show or hide the menu ribbon (P)"><i>☰</i>MENU</button></div>
<div id="gvMap" class="gv-map" hidden><div class="gv-map-head"><b>MAP</b><small id="gvMapRead">Tap a place, then GO · drag to move · pinch or wheel to zoom · double-tap to go at once</small><button id="gvMapFit" class="quiet-button" type="button" title="Show the whole planet">WHOLE PLANET</button><button id="gvMapHere" class="quiet-button" type="button" title="Back to where you are">WHERE I AM</button><button id="gvMapPng" class="quiet-button" type="button" title="Save the map as it is drawn (with the diagnostic layer, if one is chosen) as a PNG picture">SAVE PNG</button><button id="gvMapClose" class="quiet-button" type="button" aria-label="Close the map" title="Close the map (M or Esc)">✕</button></div>
<canvas id="gvMapCv" aria-label="Map of the planet: tap a place to travel there"></canvas>
<div id="gvMapGo" class="gv-map-go" hidden><span id="gvMapPin"></span><span class="gv-map-as">Arrive <span role="radiogroup" aria-label="Arrive as"><button type="button" data-gvgo="orbit">ORBIT</button><button type="button" data-gvgo="fly">FLY</button><button type="button" data-gvgo="walk">WALK</button><button type="button" data-gvgo="drive">DRIVE</button></span></span><button id="gvMapGoBtn" class="primary-button" type="button">GO <span class="button-arrow">→</span></button></div></div>
<div class="gv-menu" role="tablist" aria-label="Menus">
<button type="button" role="tab" data-rb="light" aria-selected="false" title="The sun, the sky and the weather, and the light at night">LIGHT &amp; WEATHER</button><button type="button" role="tab" data-rb="work" aria-selected="false" title="Paint biomes, raise and lower the ground, place turbines; undo">EDIT</button><button type="button" role="tab" data-rb="plants" aria-selected="false" title="Trees and forest, the land cover, rocks and the ground's drawing">PLANTS &amp; GROUND</button><button type="button" role="tab" data-rb="env" aria-selected="false" title="Experimental: diagnostic layers and the planet's geology and water settings">GEOLOGY</button><button type="button" role="tab" data-rb="travel" aria-selected="false" title="The figure that walks for you, the vehicle you drive, the log of where you have been and the mini map">TRAVEL &amp; TRACK</button><button type="button" role="tab" data-rb="land" aria-selected="false" class="gv-menu-land" title="Cut a flat square out of the planet and open it as a project">LAND HERE</button>
</div>
<div id="gvRibbon" class="gv-ribbon" hidden>
<section class="rb-pane gv-tools" data-rb="light" role="tabpanel" hidden>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="Where the sun stands: turn it to move the day round the planet">Sun <input id="gvSun" class="range" type="range" min="0" max="360" step="1" /></label>
<label class="gv-check" title="Let the day pass on its own: one turn in eight minutes"><input id="gvSpin" type="checkbox" /> Let the day pass</label>
</div><div class="rb-cap">Sun</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="A look from the Atmosphere studio: its hour of the day here, its cloud and haze, the colour of its sun, sky and shade, and its exposure. The weather below still adds its cloud, rain or snow">Atmosphere <select id="gvAtmos"></select></label>
<label class="gv-row" title="The weather over the whole planet: cloud, haze and fog. Clouds drift, and shade the ground and the plants under them">Weather <select id="gvWeather"></select></label>
<label class="gv-check" title="Off (as it starts): in orbit the clouds fade away as you rise above them, so the whole planet can be seen. On: the clouds stay at any height. Flying, walking and driving always have them"><input id="gvOrbitClouds" type="checkbox" /> Clouds seen from orbit</label>
</div><div class="rb-cap">Sky</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="At night: a soft, even light over the ground and the plants, as of a bright moon or the sky's own glow, so the land can be seen without the torch. None by day; 0 is the night as it is">Night light <input id="gvNight" class="range" type="range" min="0" max="1" step="0.05" /><output id="gvNightValue"></output></label>
<label class="gv-check" title="The light as the explorer draws it: kept above white and brought down by a filmic curve, with bloom round the brightest things and shade in the creases near you"><input type="checkbox" id="gvPost"> Filmic light</label>
</div><div class="rb-cap">Night and picture</div></div>
</section>
<section class="rb-pane gv-tools" data-rb="work" role="tabpanel" hidden>
<div class="rb-group"><div class="rb-items">
<div class="gv-toolbar" role="group" aria-label="Tool"><button type="button" data-gvtool="look" title="Look and travel only: nothing is changed">LOOK</button><button type="button" data-gvtool="paint" title="Paint a biome on the land: its ground, its plants and its colour from orbit">PAINT</button><button type="button" data-gvtool="raise" title="Raise the ground under the brush">RAISE</button><button type="button" data-gvtool="lower" title="Lower the ground under the brush (below the sea, the sea comes in)">LOWER</button><button type="button" data-gvtool="level" title="Level the ground to the height where the stroke began">LEVEL</button><button type="button" data-gvtool="turbine" title="Stand a wind turbine on the land where you click. It stays with the planet: it stands in every square landed over it, and one placed in a landed square stands here">TURBINE</button></div>
</div><div class="rb-cap">Tool</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" id="gvBiomeRow" hidden>Biome <select id="gvBiome"></select></label>
<label class="gv-row" id="gvBrushRow" hidden title="The brush's radius on the ground">Brush <input id="gvBrush" class="range" type="range" min="0" max="100" step="1" /><output id="gvBrushValue"></output></label>
</div><div class="rb-cap">Brush</div></div>
<div class="rb-group"><div class="rb-items">
<div class="gv-row"><button id="gvUndo" class="quiet-button" type="button" title="Take back the last stroke">UNDO</button><button id="gvClear" class="quiet-button" type="button" title="Take back everything done to this planet by hand">CLEAR ALL</button></div>
<small id="gvEdits"></small>
</div><div class="rb-cap">History</div></div>
</section>
<section class="rb-pane gv-tools" data-rb="plants" role="tabpanel" hidden>
<div class="rb-group"><div class="rb-items">
<label class="gv-check gv-master" title="All the trees and forest, on or off at once: off, not a tree anywhere (the land cover below at No trees at all); on again, the forest as it was set"><input id="gvTrees" type="checkbox" /> <b>Trees and forest</b></label>
<label class="gv-check" title="Experimental. The forest as fixed seed cells of candidate trees, the same wherever you look from, drawn by their size on the screen: model, light model, one picture, or the ground's colour. Modelled placements, not surveyed trees"><input id="gvForest" type="checkbox" /> Streamed forest <button id="gvForestDebug" class="quiet-button" type="button" title="Show the forest's cells, counts and tiers">DEBUG</button></label>
<label class="gv-check" title="Near you: the engine's own trees, shrubs and ground plants. Off: simple shapes everywhere (lighter to draw)"><input id="gvPlants" type="checkbox" /> Detailed plants near you</label>
</div><div class="rb-cap">Trees</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="How open the land is: 0 forest wherever the climate makes forest; higher, clearings widen and join and the forest keeps to stands and copses">Openness <input id="gvOpen" class="range" type="range" min="0" max="1" step="0.05" /><output id="gvOpenValue"></output></label>
<label class="gv-row" title="How thickly the trees stand within the forest that remains">Density <input id="gvDens" class="range" type="range" min="0.25" max="1.75" step="0.05" /><output id="gvDensValue"></output></label>
<label class="gv-row" title="No forest: forests become their open country, scattered trees stay. No trees: not a tree anywhere">Forest <select id="gvCover"><option value="0">As the climate makes it</option><option value="1">No forest</option><option value="2">No trees at all</option></select></label>
</div><div class="rb-cap">Land cover</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-check" title="The stones and boulders on the ground near you (within about 110 m): in fields on open ground, under cliffs, on scree, in rivers and on beaches. Off: none are drawn or stood on (lighter to draw)"><input id="gvRocks" type="checkbox" /> Rocks and boulders</label><label class="gv-check" title="The planet's geology where it shows, near you (within about 650 m): cliffs of the region's rock on steep ground, outcrops and tors on knolls — columnar basalt on volcanic ground, ledged red sandstone, jointed granite, limestone pavement, frost-shattered slate — more in bare country than under forest. Made from the planet's seed when it is formed, so the same planet has the same rock. Off: none are made or drawn"><input id="gvGeology" type="checkbox" /> Rock formations</label>
<label class="gv-row" title="Standard: filtered detail, a few materials at a time and restrained normals, for tablets. Enhanced: the photographs' repeat hidden (stochastic sampling) and a finer map for the near shadows">Ground quality <select id="gvQuality"><option value="0">Standard</option><option value="1">Enhanced</option></select></label>
</div><div class="rb-cap">Ground</div></div>
<div class="rb-group"><div class="rb-items">
<details class="gv-gdbg"><summary>Ground debug</summary>
<label class="gv-row" title="What the ground shows">View <select id="gvGView"><option value="0">The picture</option><option value="1">Colour only (unlit)</option><option value="2">Normals</option><option value="3">Material shares</option><option value="4">Tile levels</option><option value="5">Sun shadows</option></select></label>
<div class="gv-gdbg-offs" title="Leave out a part of the ground's drawing, to see what it does"><span>Leave out</span><label><input type="checkbox" data-gvoff="1" /> photographs</label><label><input type="checkbox" data-gvoff="2" /> normal detail</label><label><input type="checkbox" data-gvoff="4" /> strata and joints</label><label><input type="checkbox" data-gvoff="8" /> macro colour</label><label><input type="checkbox" data-gvoff="16" /> edge breakup</label><label><input type="checkbox" data-gvoff="32" /> intermediate colour</label><label><input type="checkbox" data-gvoff="64" /> sun shadows</label><label><input type="checkbox" data-gvoff="128" /> plants</label><label><input type="checkbox" data-gvoff="256" /> stones</label><label><input type="checkbox" data-gvoff="512" /> mid-ground cover</label><label><input type="checkbox" data-gvoff="1024" /> water reflections</label><label><input type="checkbox" data-gvoff="2048" /> gullies and far shadows</label></div>
<small>Benchmark: <button id="gvBench" class="quiet-button" type="button" title="Fly a fixed route from the forest floor to orbit and back, timing every frame (about a minute)">RUN</button> <output id="gvBenchOut"></output></small></details>
</div><div class="rb-cap">Debug</div></div>
</section>
<section class="rb-pane gv-tools" data-rb="env" role="tabpanel" hidden>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="Experimental diagnostics: the planet's ground coloured by one environmental attribute (planetenv.js). Every one is a PROXY made from the planet's own elevation, climate and drainage, not a measurement. Off: the ground as it is drawn">Diagnostic <select id="gvEnvLayer"></select></label>
<div id="gvEnvLegend" class="gv-envlegend"></div>
<details class="gv-gdbg"><summary>Point inspector</summary><output id="gvEnvInspect" class="gv-envinspect">Choose a diagnostic, or turn the structural geology on.</output></details>
</div><div class="rb-cap">Diagnostic</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-check" title="Experimental, and a setting of this planet (also on the start screen, under Geology and water). The rock formations follow a structural geology: provinces from the relief and the seed (not the biome), and each formation the bed it stands in, with its strata, dip, folds and faults. Off: as before"><input id="gvEnvStruct" type="checkbox" /> Structural geology</label>
<label class="gv-check" title="Experimental, and a setting of this planet (also on the start screen, under Geology and water). On hillslopes the drained area is split between two neighbours (D-infinity on the sphere's own cells); channels are still single threads. Works the rivers out again. Off: D8, as before"><input id="gvEnvHybrid" type="checkbox" /> Hybrid D&#8734; routing</label>
<label class="gv-check" title="Experimental, and a setting of this planet (also on the start screen, under Geology and water). The valleys are cut deeper in weak rock (shale, limestone) and less in resistant rock (quartzite, granite), by the rock's erodibility. Works the rivers out again. Off: as before"><input id="gvEnvIncise" type="checkbox" /> Geology shapes the valleys</label>
<label class="gv-check" title="Experimental, and a setting of this planet (also on the start screen, under Geology and water). Water and (where it is cold) a prescribed ice proxy wear the ground down for a few steps: stream-power incision by the rock's erodibility, hillslope creep, sediment laid in basins and till at the ice margin, with a volume ledger. A proxy placed by rules, not a simulation of real time. Off: as before"><input id="gvEnvEvolve" type="checkbox" /> Landscape evolution</label>
<label class="gv-check" title="Experimental, and a setting of this planet (also on the start screen, under Geology and water). The lava fields lie only where the geology is volcanic (and more of them there), so the ground's look follows the rock rather than the other way round. Off: as generated"><input id="gvEnvBiome" type="checkbox" /> Biomes follow the geology</label>
</div><div class="rb-cap">Geology and water (this planet's settings)</div></div>
</section>
<section class="rb-pane gv-tools" data-rb="travel" role="tabpanel" hidden>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="Walking: a figure that walks the ground in your place, seen from behind it. None: the view is from your own eyes">Figure <select id="gvFigure"></select></label>
<label class="gv-row" title="How far behind the figure the view stands: far shows it whole with the ground round it; near brings it into the foreground">Figure view <select id="gvFigView"><option value="far">Far</option><option value="near">Near</option></select></label>
</div><div class="rb-cap">Figure</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-row" title="What you drive in DRIVE mode">Vehicle <select id="gvVehicle"></select></label>
<label class="gv-row" title="Driving: from behind the vehicle, or from the driver's seat (V)">Drive view <select id="gvDriveView"><option value="chase">Behind</option><option value="cab">Cab</option></select></label>
</div><div class="rb-cap">Vehicle</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-check" title="Log where you walk, fly and drive on this planet (kept in this browser, per planet)"><input id="gvTrackOn" type="checkbox" /> Log my track</label>
<label class="gv-check" title="Draw the track on the map and the mini map"><input id="gvTrackMap" type="checkbox" /> Show on the maps</label>
<label class="gv-check" title="Draw the track over the globe as well (from high up)"><input id="gvTrackGlobe" type="checkbox" /> Show on the globe</label>
<small id="gvTrackStats" class="gv-track-stats">No track yet</small>
<span class="gv-track-legend"><i data-tk="walk"></i>Walked <i data-tk="drive"></i>Driven <i data-tk="fly"></i>Flown</span>
<span class="gv-track-btns"><button id="gvTrackSave" class="quiet-button" type="button" title="Save the track as a GeoJSON file (longitude and latitude on this planet; one line for each piece, with the way it was travelled)">SAVE GEOJSON</button><button id="gvTrackClear" class="quiet-button" type="button" title="Take away this planet's whole track">CLEAR</button></span>
</div><div class="rb-cap">Track log</div></div>
<div class="rb-group"><div class="rb-items">
<label class="gv-check" title="A small map of the country round you, in a corner of the view"><input id="gvMiniOn" type="checkbox" /> Mini map</label>
</div><div class="rb-cap">Mini map</div></div>
</section>
<section class="rb-pane gv-tools" data-rb="land" role="tabpanel" hidden>
<div class="rb-group"><div class="rb-items">
<small id="gvSpot">—</small>
<label class="gv-row" title="The side of the flat square cut from the planet and opened as a project">Side <select id="gvSize"></select></label>
<button id="gvLand" class="primary-button" type="button" title="Cut this square out of the planet, flat, and open it as a project: hydrology, biomes, earthworks and the studios">LAND HERE <span class="button-arrow">→</span></button>
<small class="gv-hint" id="gvHint"></small>
</div><div class="rb-cap">Working square</div></div>
</section>
<button id="gvRbClose" class="rb-close" type="button" title="Close the menu (Esc or P)" aria-label="Close the menu">✕</button>
</div>
<button id="gvFwd" class="gv-fwd" type="button" aria-label="Move forward">▲</button>
<div class="gv-pedals"><button id="gvLeft" type="button" aria-label="Steer left">◀</button><button id="gvRight" type="button" aria-label="Steer right">▶</button><span></span><button id="gvBrake" type="button" aria-label="Brake and reverse">▼</button><button id="gvGas" type="button" aria-label="Throttle">▲</button></div>
<div id="gvSpeed" class="gv-speed" hidden></div>
<div id="gvRoadControls" class="gv-road-controls" hidden>
  <button type="button" id="gvRoutePreview">Preview road route</button>
  <button type="button" id="gvRouteDrive" disabled>Start tour</button>
  <output id="gvRouteRead"></output>
</div>
<button id="gvKeysToggle" class="gv-keys-toggle" type="button" aria-pressed="false">Keys</button>
<div id="gvKeys" class="gv-keys" aria-label="Keyboard controls"></div>
<div id="gvFlight" class="gv-flight" role="group" aria-label="Flight controls" hidden>
  <button type="button" id="gvProfile">Travel</button><button type="button" id="gvCruise" aria-pressed="false">Cruise</button>
  <button type="button" id="gvAltMode">Hold ASL</button><label><input type="number" id="gvAlt" step="1" aria-label="Flight target altitude in metres"> m</label>
  <button type="button" id="gvHover">Hover</button><output id="gvFlightRead"></output>
</div>
<div id="gvStick" class="gv-stick" aria-label="Touch movement control"><i></i></div>
<button id="gvRise" class="gv-dive" type="button" aria-label="Swim up" title="Swim up (E or Space)">⤒</button><button id="gvDive" class="gv-dive" type="button" aria-label="Dive" title="Dive (Q or C)">⤓</button>
<pre id="gvForestDbg" class="gv-dbg" hidden></pre>
<div id="gvStatus" class="gv-status" role="status" aria-live="polite"></div>`;

  /* ------------------------------------------------------------------------------------------------------ shaders */
  // The sun's view, for its shadows: depth only. The ground (with the same geomorph as it is drawn with) and the engine's
  // plants (their leaf cards cut out by their pictures' alpha, as they are drawn).
  const SHT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPos;layout(location=8) in float aMo;uniform mat4 uVP;uniform vec3 uOff,uCam,uEye;uniform vec2 uMorph;
void main(){vec3 rel=aPos.xyz+uOff;float mo=smoothstep(uMorph.x,uMorph.y,length(rel-uEye));if(mo>0.)rel+=normalize(uCam+rel)*aMo*mo;gl_Position=uVP*vec4(rel,1.);}`;
  const SHT_FS = `#version 300 es
precision highp float;void main(){}`;
  const SHP_FS = `#version 300 es
precision highp float;in vec2 vUV;in float vPart;uniform sampler2D uAtlas;void main(){if(vPart>2.5&&vPart<3.5&&texture(uAtlas,vUV).a<.5)discard;}`;
  const ATMO = `
uniform float uR,uRa,uHr,uHm,uBm,uSunI,uMb,uMs;uniform vec3 uBr,uSunDir; // uMb: the height the haze lies on; uMs: how much of its light has been scattered many times (fog is white from every side)
vec2 rsi(vec3 ro,vec3 rd,float r){float b=dot(ro,rd),c=dot(ro,ro)-r*r,d=b*b-c;if(d<0.)return vec2(1e12,-1e12);d=sqrt(d);return vec2(-b-d,-b+d);}
// The sunlight reaching p: nothing in the planet's shadow, reddened by a long path through the air.
vec3 sunTrans(vec3 p){float mu=dot(p,uSunDir);float sh=mu<0.?smoothstep(uR*.992,uR*1.004,length(p-uSunDir*mu)):1.;if(sh<=0.)return vec3(0.);
  float dt=max(rsi(p,uSunDir,uRa).y,0.)/3.,oR=0.,oM=0.;for(int i=0;i<3;i++){float h=max(length(p+uSunDir*(float(i)+.5)*dt)-uR,0.);oR+=exp(-h/uHr)*dt;oM+=exp(-max(h-uMb,0.)/uHm)*dt;}
  return sh*exp(-(uBr*oR+uBm*1.1*(1.-.85*uMs)*oM));}
// The light the air scatters toward the eye along a ray of length tmax, and (tr) how much of what lies behind comes through.
vec3 inscatter(vec3 ro,vec3 rd,float tmax,out vec3 tr){tr=vec3(1.);vec2 t=rsi(ro,rd,uRa);float t0=max(t.x,0.),t1=min(t.y,tmax);if(t1<=t0)return vec3(0.);
  float dt=(t1-t0)/float(NS),oR=0.,oM=0.,a0=max(length(ro+rd*t0)-uR-uMb,0.);vec3 sR=vec3(0.),sM=vec3(0.);
  // The haze may lie in a layer thinner than a step: each step takes the layer's mean between its two ends, not its middle.
  for(int i=0;i<NS;i++){vec3 p=ro+rd*(t0+(float(i)+.5)*dt);float h=max(length(p)-uR,0.),dR=exp(-h/uHr)*dt,a1=max(length(ro+rd*(t0+float(i+1)*dt))-uR-uMb,0.),dM=(abs(a1-a0)<.5?exp(-a0/uHm):uHm*(exp(-a0/uHm)-exp(-a1/uHm))/(a1-a0))*dt;a0=a1;oR+=dR;oM+=dM;vec3 a=sunTrans(p)*exp(-(uBr*oR+uBm*1.1*oM));sR+=dR*a;sM+=dM*a;}
  float mu=dot(rd,uSunDir),g=.76,pR=.0596831*(1.+mu*mu),pM=mix(.1193662*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5)),.06,uMs);
  tr=exp(-(uBr*oR+uBm*1.1*oM));return uSunI*(sR*uBr*pR+sM*uBm*pM);}
vec3 tone(vec3 c){return pow(1.-exp(-c*1.15),vec3(1./2.2));}`;
  const NOISE = `
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  // Where the cloud shell is thick (0..1) at a point on it, and the shade that gives a point below it.
  const CLOUD = `
uniform vec4 uCloud; // cover (0 none), the shell's radius, how far it has drifted (radians), 1 / the size of a cloud
vec3 cloudQ(vec3 p){float c=cos(uCloud.z),s=sin(uCloud.z);return vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c)*uCloud.w;}
// The noise is bent by slower noise first (so the clouds are not one even field of like blobs), and a slower noise still
// gathers them into fields of cloud with clearer sky between.
float cloudN(vec3 q){q+=(vec3(vnoise(q*.43+2.),vnoise(q*.43+17.),vnoise(q*.43+31.))-.5)*1.1;
  return .5*vnoise(q)+.26*vnoise(q*2.17+11.)+.14*vnoise(q*4.63+5.)+.1*vnoise(q*9.7+23.)+(vnoise(q*.19+41.)-.5)*.32;}
float cloudAt(vec3 p){if(uCloud.x<=0.)return 0.;float m=.78-.5*uCloud.x;return smoothstep(m-.07,m+.07,cloudN(cloudQ(p)));}
float cloudShade(vec3 wp,vec3 sd){if(uCloud.x<=0.)return 1.;float t=(uCloud.y-length(wp))/max(dot(normalize(wp),sd),.18);return t<0.?1.:1.-.7*cloudAt(wp+sd*t);}`;
  // The air between the eye and a plant: what of its colour comes through, and the haze's own light in its place.
  const AIRP = `
uniform vec3 uAirExt,uAirCol;vec3 airMix(vec3 c,float d){vec3 T=exp(-uAirExt*d);return c*T+uAirCol*(1.-T);}`;
  // The sun's shadows near the eye (see SHADOWS): how much of the sun reaches a point (rel: from the eye; n: its normal, to
  // look a texel and a half off the surface, so a surface does not shadow itself), and whether the map covers it (0 at its
  // edges, so the shadows fade out rather than stop). Four comparisons, each filtered by the hardware: soft edges.
  const SHADOW = `
uniform highp sampler2DShadow uShT;uniform mat4 uShM;uniform vec4 uShP; // x how strong (0 off), y one texel of the map (uv), z one texel (m)
vec2 shadowAt(vec3 rel,vec3 n){if(uShP.x<=0.)return vec2(1.,0.);float gz=1.-abs(dot(n,uSunDir));vec4 q=uShM*vec4(rel+n*uShP.z*(1.5+3.5*gz*gz),1.);float e=max(abs(q.x),abs(q.y));if(e>=1.||abs(q.z)>=1.)return vec2(1.,0.);
  vec3 s=q.xyz*.5+.5;float d=uShP.y*.75,v=.25*(textureLod(uShT,vec3(s.xy+vec2(-d,-d),s.z),0.)+textureLod(uShT,vec3(s.xy+vec2(d,-d),s.z),0.)+textureLod(uShT,vec3(s.xy+vec2(-d,d),s.z),0.)+textureLod(uShT,vec3(s.xy+vec2(d,d),s.z),0.));
  float k=uShP.x*(1.-smoothstep(.8,1.,e));return vec2(mix(1.,v,k),k);}`;
  // Seen from space: the air round the planet's edge glows, blue on the day side, warm along the terminator, nothing at night.
  const HALO = `
uniform vec4 uHalo; // the glow's tint, and how strongly (0 near the ground: it fades in as the eye climbs to orbit)
vec3 halo(vec3 p,float h,float sc){float lit=dot(normalize(p),uSunDir);return uHalo.rgb*uHalo.w*exp(-max(h,0.)/sc)*mix(vec3(1.,.42,.16),vec3(.45,.68,1.),smoothstep(-.08,.45,lit))*smoothstep(-.3,.12,lit);}`;
  const SKY_VS = `#version 300 es
precision highp float;layout(location=0) in vec2 aP;out vec2 vP;void main(){vP=aP;gl_Position=vec4(aP,1.,1.);}`;
  const SKY_FS = `#version 300 es
precision highp float;
#define NS 10
${ATMO}${NOISE}${HALO}
in vec2 vP;uniform vec3 uCam,uF,uRt,uUp,uZenT,uHorT,uNebA,uNebB,uNebX;uniform vec2 uTan;out vec4 o;
const mat3 ROT=mat3(.788,-.37,.49,.56,.79,-.25,-.26,.49,.83); // each octave turned, so the noise's grid does not show
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vnoise(p);p=ROT*p*2.07+1.7;a*=.5;}return s/.97;}
// Space behind the planet: two layers of stars (bright and sparse, faint and many), each with its own colour, and a
// nebula of two colours (the planet's own, from its seed) lying along a band of the sky, with darker lanes of dust in it.
vec3 space(vec3 rd){vec3 c=vec3(0.);for(int l=0;l<2;l++){float sz=l==0?190.:520.;vec3 q=rd*sz,ci=floor(q);float s=hash(ci+float(l)*17.);vec3 d=fract(q)-.5-(vec3(hash(ci+7.1),hash(ci+3.7),hash(ci+9.3))-.5)*.6;
    float st=step(l==0?.955:.93,s)*(1.-smoothstep(0.,l==0?.07:.06,length(d)))*(l==0?.4+3.*fract(s*91.7):.25+.6*fract(s*53.3));c+=st*mix(vec3(1.,.8,.62),vec3(.72,.84,1.),fract(s*37.3));}
  float bd=dot(rd,uNebX),band=exp(-bd*bd*9.),f3=fbm(rd*6.3+2.),w=(f3-.5)*2.2,f1=fbm(rd*2.4+uNebX*4.+w),f2=fbm(rd*3.7-uNebX*9.-w); // swirled by the dust's own noise: wisps, not blobs
  vec3 neb=(uNebA*smoothstep(.56,.86,f1)+uNebB*smoothstep(.6,.9,f2)*.8)*(.06+.94*band)*smoothstep(.36,.6,f3);
  return c*(1.+band*.6)+neb*.05+vec3(.62,.66,.75)*band*smoothstep(.45,.75,f3)*.004;}
void main(){vec3 rd=normalize(uF+uRt*vP.x*uTan.x+uUp*vP.y*uTan.y);vec2 g=rsi(uCam,rd,uR);bool hit=g.x>0.&&g.y>0.;vec3 tr;vec3 c=inscatter(uCam,rd,hit?g.x:1e12,tr);
  c*=mix(uHorT,uZenT,pow(clamp(dot(rd,normalize(uCam)),0.,1.),.45)); // the atmosphere's look: its sky's colours
  if(!hit){float mu=dot(rd,uSunDir);c+=tr*uSunI*(smoothstep(.99985,.99995,mu)*40.+pow(max(mu,0.),900.)*.5);
    c+=tr*space(rd)*(1.-smoothstep(.0,.12,max(c.b,c.g)));
    float b=dot(uCam,rd);if(uHalo.w>0.&&b<0.){vec3 pc=uCam-rd*b;c+=halo(pc,length(pc)-uR,uHr*1.3);}}
  o=vec4(tone(c),1.);}`;
  const TER_VS = `#version 300 es
precision highp float;
#define NS 12
${ATMO}${window.OzoneMarine.GLSL}
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aNrm;layout(location=2) in vec4 aCol;layout(location=3) in vec4 aGa;layout(location=4) in vec4 aGb;layout(location=5) in vec4 aFl;layout(location=6) in vec4 aRk;layout(location=7) in vec4 aEnv;layout(location=8) in float aMo;layout(location=9) in float aShore;
uniform mat4 uVP;uniform vec3 uOff,uCam,uTexOff;uniform vec2 uMorph;uniform float uPass,uSink,uUnder;out vec3 vRel,vN,vIn,vTr,vSun,vTex,vLoc;out vec4 vCol,vGa,vGb,vFl,vRk,vEnv;out float vDepth,vShore,vWaterShare,vWaterKind,vIce;
void main(){vec3 rel=aPos.xyz+uOff;
  // Geomorphing: toward the far end of the distances a tile is drawn at, it eases into its parent's shape (planet.js buildTile's
  // morph), so when the parent takes its place, or it takes the parent's, the ground does not jump.
  {float mo=smoothstep(uMorph.x,uMorph.y,length(rel));if(mo>0.)rel+=normalize(uCam+rel)*aMo*mo;}vDepth=aPos.w;vShore=aShore;float vKind=floor(aNrm.w*127.+.5);vIce=0.;if(vKind>15.5){vKind-=16.;vIce=1.;}if(vKind>7.5){vKind-=8.;if(uPass>1.5)rel+=normalize(uCam+rel)*uSink;} // the skirt: hung under the ground's edge, but the water's surface keeps to its level
  // The ground pass (1) lays the ground under the water where it is seen to be: raised by the water's bending of the light
  // (straight down, it looks three quarters as deep; at a slant, shallower still), as it truly lies only from under the water.
  // The water's pass (2) and the one-pass drawing (0) keep the water's surface.
  if(uPass>.5&&uPass<1.5&&vDepth>0.){vec3 u0=normalize(uCam+rel);float ci=clamp(dot(-rel,u0)/max(length(rel),1e-3),0.,1.);rel-=u0*(uUnder>.5?vDepth:vDepth*ci/sqrt(1.7769-(1.-ci*ci)));}
  // In the water's pass a dry vertex beside the water is brought down to the water's level (it carries its height above it):
  // the water's surface is then level out to its edge, and does not climb the bank on the triangles that cross it.
  if(uPass>1.5&&vDepth<0.)rel-=normalize(uCam+rel)*min(-vDepth,40.);
  // Displace the actual sea surface, never the bed, dry banks or ice.
  if(vKind==1.&&vDepth>0.&&(uPass<.5||uPass>1.5)&&length(rel)<420.){
    vec3 up=normalize(uCam+rel);float foam;
    rel+=up*oceanWave(up*uR,up,vDepth,1.,foam).x*(1.-smoothstep(160.,420.,length(rel)));
  }
  vWaterKind=vKind;vWaterShare=step(.5,vKind);
  vRel=rel;vN=aNrm.xyz;vCol=aCol;vGa=aGa;vGb=aGb;vFl=aFl;vRk=aRk;vEnv=aEnv;vLoc=aPos.xyz;vTex=(aPos.xyz+uTexOff)/3.2;gl_Position=uVP*vec4(rel,1.);float d=length(rel);vIn=inscatter(uCam,rel/max(d,1e-4),d,vTr);vSun=sunTrans(uCam+rel);}`;
  /* The water. Three kinds: the sea, clear and blue, with long swell; a lake, darker and browner, with short wind ripples;
   * a river, the most turbid, with quick small ripples. Its colour is what the water scatters back and what comes up from
   * the bed through it (by how far the light goes in the water, down and back up), with the sky reflected on top (Fresnel)
   * and the sun's glint. The waves are sums of a few trains whose wavelengths divide the texture's 409.6 m repeat, so they
   * run on across tiles; each fades as it gets finer than a pixel. Under the water, the surface from below is the sky in a
   * window (Snell's) and the water's own colour round it. */
  const WATER = `
const float TAU=6.2831853;
vec3 waves(vec3 p,vec3 up,float kind,float t,float pix){vec3 e1=normalize(cross(up,abs(up.y)<.9?vec3(0,1,0):vec3(1,0,0))),e2=cross(up,e1),g=vec3(0.);
  float sc=kind<1.5?1.:kind<2.5?3.:5.,amp=kind<1.5?.07:kind<2.5?.05:.05,sp=kind<2.5?1.:2.2;
  vec3 K[5];K[0]=vec3(13.,-2.,7.);K[1]=vec3(-21.,9.,30.);K[2]=vec3(53.,31.,-37.);K[3]=vec3(-97.,-64.,112.);K[4]=vec3(211.,-139.,173.);
  for(int i=0;i<5;i++){vec3 k=K[i]*sc*(TAU/409.6);vec3 kt=e1*dot(k,e1)+e2*dot(k,e2);float kl=length(kt);if(kl<1e-4)continue;float w=sqrt(9.8*kl)*sp,f=clamp(1.-pix*kl*.9,0.,1.);if(f<=0.)continue;
    g+=kt/kl*amp*f*cos(dot(p,k)-w*t+float(i)*1.7)*(i==0?.45:1.);amp*=.8;}
  // and a chop that does not repeat: drifting noise at two scales, so no train reads as stripes
  float s1=3.1*sc,s2=.9*sc;vec3 q1=p*s1+vec3(t*.4,0.,t*.3),q2=p*s2-vec3(t*.15,t*.1,0.);float fa=clamp(1.-pix*s1*.6,0.,1.),fb=clamp(1.-pix*s2*.6,0.,1.);
  if(fa>0.){float a0=vnoise(q1);g+=(e1*(a0-vnoise(q1+e1*.35))+e2*(a0-vnoise(q1+e2*.35)))*.36*fa;}
  if(fb>0.){float b0=vnoise(q2);g+=(e1*(b0-vnoise(q2+e1*.35))+e2*(b0-vnoise(q2+e2*.35)))*.26*fb;}
  return normalize(up-g);}
// The light the waves gather on a shallow bed: thin bright lines, bent by slow noise so they do not repeat, in patches
// (where the waves over it happen to focus it), and gone where a pixel is wider than the lines (they would only shimmer).
float caustic(vec3 p,float t,float px){float fade=1.-smoothstep(.05,.2,px);if(fade<=0.)return 0.;vec3 q=p*1.9+(vec3(vnoise(p*.23+vec3(t*.05,0.,0.)),vnoise(p*.23+vec3(7.,-t*.04,0.)),vnoise(p*.23+vec3(0.,13.,t*.03)))-.5)*3.;
  float a=sin(q.x+t*1.1+sin(q.z*.8+t))+sin(q.z*1.13-t*.9+sin(q.y*.7-t*.6))+sin((q.x+q.y)*.71+t*.7+sin(q.x*.6+t*.8));return pow(clamp(1.-abs(a)*.42,0.,1.),5.)*fade*smoothstep(.3,.7,vnoise(p*.09+vec3(0.,t*.02,3.)));}
// (the kind is carried by the vertices: between a river's and the sea's, or a lake's, the water's colour passes from one to the other, with no line where they meet)
vec3 wExt(float kind){return kind<2.?mix(vec3(.30,.065,.04),vec3(.42,.21,.26),clamp(kind-1.,0.,1.)):mix(vec3(.42,.21,.26),vec3(.75,.55,.6),clamp(kind-2.,0.,1.));}
vec3 wScat(float kind){return kind<2.?mix(vec3(.006,.034,.07),vec3(.012,.03,.026),clamp(kind-1.,0.,1.)):mix(vec3(.012,.03,.026),vec3(.03,.036,.024),clamp(kind-2.,0.,1.));}`;
  const TER_FS = `#version 300 es
precision highp float;precision highp sampler2DArray;
uniform vec3 uSunDir,uSunT,uFogT;uniform vec3 uCam;uniform float uVegR,uDeep,uTime,uTexOn,uPass,uUnder,uPR,uTreeR;uniform vec2 uWx;uniform sampler2DArray uGT,uGN;uniform vec3 uGAvg[10],uWExt,uWCol,uGeoA,uGeoB;uniform vec4 uGM[10];
// The developer's views (see OzonePlanetView.ground): x what is shown (0 the picture, 1 colour alone, 2 normals, 3 the materials' shares,
// 4 tile levels), y what is left out (bits: 1 photographs, 2 normal detail, 4 strata and joints, 8 macro colour, 16 edge breakup,
// 32 intermediate colour, 512 the mid-ground's cover; 64, 128, 256 and 1024 are the page's: shadows, plants, stones, the water's reflections), z the quality (0 standard, 1 enhanced), w the tile's level.
uniform vec4 uDbg;
uniform sampler2D uScn;uniform highp sampler2D uScnD;uniform vec4 uScnP;uniform mat4 uVP; // the scene drawn so far (colour, depth) for the water to reflect: uScnP the lens's two depth terms, and whether it is there
uniform vec4 uRd[64];uniform int uRdN; // the tile's pieces of road: (a, width), (b, code) each; see planet.js roadQuery's inTile
in vec3 vRel,vN,vIn,vTr,vSun,vTex,vLoc;in vec4 vCol,vGa,vGb,vFl,vRk,vEnv;in float vDepth,vShore,vWaterShare,vWaterKind,vIce;out vec4 o;
${NOISE}${CLOUD}${WATER}${window.OzoneMarine.GLSL}${HALO}${SHADOW}${MG.GLSL}${MG.MIRROR}
vec3 tone(vec3 c){return pow(1.-exp(-c*1.15),vec3(1./2.2));}
bool off(int b){return (int(uDbg.y)&b)!=0;}
// FILTERING. fp: how much ground one pixel covers here (m), the larger of the screen's two directions; dpx, dpy: the
// ground's step from one pixel to the next. Set first thing in main, before any branch (derivatives taken in a branch not
// every pixel takes are undefined). A feature of wavelength lam (m) is drawn in full while it spans 6 pixels or more and
// is gone by 2 (vis); what fades goes to its mean, never to black. The scales the ground is drawn in (m):
//   micro         0.02-0.5   the photographs' grain, fine cracks, litter, small gravel (filtered by their mipmaps)
//   intermediate  2-20       slabs, beds, joints, weathering patches, soil pockets, the breakup of material edges
//   macro         30-200+    formations, the broad colour of the country, the land's form (planet.js LANDFORM)
float fp;vec3 dpx,dpy;float gW[11];float sCav=0.; // gW: the ground's shares, as last drawn; sCav: how far down in the snow's hollows
float vis(float lam){return smoothstep(2.,6.,lam/fp);}
float visW(float lam,float w){return smoothstep(2.,6.,lam/max(w,1e-4));} // the same, for a footprint measured along a pattern's own direction
// A noise of cells 1/f across, faded to its mean as its cells come under 6 pixels (and not worked out once gone).
float oct(vec3 p,float f,float pix){float k=smoothstep(2.,6.,1./(f*pix));return k<=0.?.5:mix(.5,vnoise(p*f),k);}
// smoothstep(lo, hi, n) of a raw noise n whose visibility is k, faded to what it averages to (not to its value at the
// noise's mean, which for a high threshold is nothing at all).
float fst(float lo,float hi,float n,float k){float c=.5*(lo+hi),w=.5*(hi-lo)+.33,m=smoothstep(c-w,c+w,.5);return k<=0.?m:mix(m,smoothstep(lo,hi,n),k);}
float fo(vec3 p,float f,float lo,float hi){float k=smoothstep(2.,6.,1./(f*fp));return fst(lo,hi,k>0.?vnoise(p*f):.5,k);}
// A share m (0..1) of a material drawn as patches: where the noise n (made even, 0..1) is under it. Their shapes are the
// noise's, in the world (no tile, cube face or level of detail moves them); their area is the share. As the noise fades
// (k, its visibility) the patches give way to the share itself, which is what they average to; e: the edges' softness.
// The share is stretched a little (by e) so that none of it is drawn where it is nothing, and all where it is whole.
float cov(float m,float n,float k,float e){m=clamp(m,0.,1.);if(k<=0.)return m;float u=1./(1.+exp(-(n-.5)*15.));return mix(m,smoothstep(u-e,u+e,m*(1.+2.*e)-e),k);}
// cm: the mesh's cell here (m): an octave is used only where its wavelength is within a few cells, finer than the mesh shows.
float rk(float f,float cm){return 1.-smoothstep(2.5*cm,6.*cm,1./f);}
float reliefH(vec3 p,float pix,float cm){return (oct(p+5.,.00031,pix)*170.*rk(.00031,cm)+oct(p,.0011,pix)*55.*rk(.0011,cm)+oct(p+9.,.0045,pix)*16.*rk(.0045,cm)+oct(p+3.,.017,pix)*4.*rk(.017,cm))*.6;}
// GEOLOGY: one field for the whole planet, in the world's own coordinates, so no tile, cube face or level of detail resets it.
// Strata: surfaces of equal height, dipping where a slow warp tilts them (by up to about 17 degrees), in three sizes:
// formations (~22 m: broad colour units, cooler and warmer), beds (~2.6 m, of uneven thickness, the harder ones lighter and
// standing out a little, with a parting between each) and laminae (~0.45 m, near only); each faded to its mean by the
// footprint measured across the strata themselves (their phase), so beds seen edge-on fade before beds seen face-on.
// Joints: two sets of vertical fractures, each along great circles round an axis of the planet (uGeoA, uGeoB: a pair for
// each planet), spaced so a whole number goes round; few of them open (a third, in fracture zones a few hundred metres
// across), each stopped at bed partings so they step, and of a real width (about 12 cm): far off, a joint is its share of
// darkness, not a line a pixel wide. Blocks: the pieces between partings and joints, each a little lighter or darker.
// Weathering: zones some 40 m across, and in them streaks of stain running down the face. Ledges: where the rock faces up,
// soil and green in places (returned in ledge, for groundMat). The normal is tilted gently (ledges, joints): it must not
// draw ledges the ground does not have, whose outlines and shadows are missing.
float n1(float x,float s){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(hash(vec3(i,s,3.1)),hash(vec3(i+1.,s,3.1)),f);}
// The value of a bed (0..1, mean .5) at phase x (in beds), its edges softened over ew beds either side.
float bedv(float x,float ew,float s){float i=floor(x),f=fract(x),a=hash(vec3(i,s,7.)),b=hash(vec3(i-1.,s,7.)),c=hash(vec3(i+1.,s,7.));ew=min(ew,.5);
  return mix(mix(b,a,smoothstep(-ew,ew,f)),c,smoothstep(1.-ew,1.+ew,f));}
// A line of width a (m) at distance d (m), seen through a footprint w (m): its darkness kept when it is narrower than a pixel.
float lineF(float d,float a,float w){float s=max(a,w);return a/s*(1.-smoothstep(.5*s-.5*w,.5*s+.5*w+1e-4,d));}
// One set of joints round the axis A, S m apart (on the planet's radius): their darkness here; jt gathers the direction
// across them, weighted by which side of the nearest one this is (for the normal), and ji is that joint's number.
float joints(vec3 wp,vec3 A,float S,float s,float bi,float kb,inout vec3 jt,out float ji){ji=0.;
  vec3 B=normalize(cross(A,abs(A.y)<.9?vec3(0,1,0):vec3(1,0,0))),C=cross(A,B);float rho=length(wp);vec3 u=wp/rho;float ca=dot(u,B),sa=dot(u,C),r=length(vec2(ca,sa));
  float kr=smoothstep(.2,.45,r);if(kr<=0.)return 0.;
  float N=floor(6.2831853*uPR/S+.5),Sl=6.2831853*rho*r/N,th=atan(sa,ca)/6.2831853*N+(vnoise(wp*.045+s)-.5)*.35; // in joints round the axis; Sl the spacing here (m)
  vec3 jd=(ca*C-sa*B)/r;float wj=max(abs(dot(jd,dpx)),abs(dot(jd,dpy)))+1e-4,k=visW(Sl,wj)*kr,a=.12+.3*step(.85,hash(vec3(floor(th+.5),s,4.))),mean=.165/Sl*.38*.3*kr;if(k<=0.)return mean;
  float i=floor(th+.5),d=abs(th-i)*Sl;ji=i;float zone=smoothstep(.42,.6,vnoise(wp*(1./230.)+s*3.)),open=step(.62,hash(vec3(i,s,1.)))*zone*mix(.7,step(.3,hash(vec3(i,bi,s))),kb);
  float L=lineF(d,a,wj)*open;jt+=jd*sign(th-i)*L*k;return mix(mean,L,k);}
vec3 rockFace(vec3 wp,vec3 up,vec3 ng,inout vec3 n,float k,out float rough,out float ledge){
  float ht=length(wp),ph=ht+190.*(vnoise(wp*(1./1700.))-.5)+45.*(vnoise(wp*(1./430.)+7.)-.5);
  float wph=max(abs(dot(up,dpx)),abs(dot(up,dpy)))+.3*fp; // the footprint across the strata (their phase rises about a metre a metre up)
  float k0=visW(22.,wph),x0=ph/22.,f0=k0>0.?mix(.5,bedv(x0+.6*n1(x0*.29,1.),wph/22.*.5,1.),k0*mix(1.,.35,smoothstep(.6,5.,fp))):.5; // far off the formations' bands are faint: a mountainside is not striped level
  float x1=ph/2.6;x1+=.55*n1(x1*.33,2.);float k1=visW(2.6,wph),i1=floor(x1),fr1=fract(x1),b1=k1>0.?mix(.5,bedv(x1,wph/2.6*.5,2.),k1):.5;
  float k2=visW(.45,wph),b2=k2>0.?mix(.5,bedv(ph/.45,wph/.45*.5,3.),k2):.5;
  float part=k1>0.?mix(.05/2.6,lineF(min(fr1,1.-fr1)*2.6,.05,wph),k1):.05/2.6,hard=k1>0.?mix(.4,step(.6,hash(vec3(i1,2.,9.))),k1):.4;
  float k3=visW(7.,wph),b3=k3>0.?mix(.5,bedv(ph/7.+.4*n1(ph/7.*.37,4.),wph/7.*.5,4.),k3):.5;
  vec3 c=mix(vec3(.84,.87,.92),vec3(1.14,1.06,.95),f0)*(.88+.24*b3)*(.93+.14*b1)*(.97+.06*b2)*(1.+.08*(hard-.4))*(1.-.35*part);
  vec3 jt=vec3(0.);float ja,jb,j=joints(wp,uGeoA,9.,1.,i1,k1,jt,ja)+joints(wp,uGeoB,13.,2.,i1,k1,jt,jb);if(!off(4))c*=1.-.55*min(j,1.);
  // blocks: between the partings and the joints, each its own shade (only while both are seen)
  float kb=k1*vis(9.);if(kb>0.)c*=1.+.1*(hash(vec3(i1,ja,jb+5.))-.5)*kb;
  // weathering zones, and stain streaking down the face in them: a noise 6 m across the ground and 30 m up it (across, the
  // point's direction from the centre moves; up, only its height)
  float kz=vis(40.),z=kz>0.?vnoise(wp*(1./40.)+11.):.5,ks=vis(6.),sk=ks>0.?vnoise(up*(uPR/6.+(ht-uPR)/30.)+5.):.5,stain=fst(.45,.75,z,kz)*fst(.42,.72,sk,ks);
  c*=mix(vec3(1.),vec3(.6,.57,.55),stain*.55);
  float km=vis(1.4),sl=km>0.?mix(.5,vnoise(wp*.7+2.),km):.5;c*=.95+.1*sl;
  c*=mix(1.,.68,smoothstep(.0,.6,.5-vEnv.x)); // gullies and hollows in the rock darker: the sky they do not see
  ledge=smoothstep(.74,.9,dot(ng,up))*fo(wp+23.,.2,.48,.66);
  rough=.62+.12*(b1-.5)-.08*stain;
  if(!off(2)){float lt=(smoothstep(.7,1.,fr1)-(1.-smoothstep(0.,.3,fr1)))*.3*hard*k1*visW(.9,wph);n=normalize(n+(up*lt-jt*.35)*k);} // the ledge's edges are under a metre: tilted only while they span 6 pixels
  return c;}
// The nearest piece of road (across the ground, not up), and where along it: x the distance across, y the distance along
// it (for its markings), z its half-width, w its kind (0 paved, 1 gravel). x is huge if there is none.
vec4 road(vec3 lp,vec3 up){vec4 r=vec4(1e9,0.,0.,0.);for(int i=0;i<32;i++){if(i>=uRdN)break;vec4 A=uRd[2*i],B=uRd[2*i+1];if(B.w>=2000.)continue;
    vec3 ab=B.xyz-A.xyz,ap=lp-A.xyz;ab-=up*dot(ab,up);ap-=up*dot(ap,up);float l2=max(dot(ab,ab),1e-6),t=clamp(dot(ap,ab)/l2,0.,1.),d=length(ap-ab*t);
    if(d<r.x)r=vec4(d,mod(B.w,1000.)+t*sqrt(l2),A.w*.5,floor(B.w/1000.));}
  return r;}
// THE GROUND'S MATERIALS. Ten photographed materials (uGT: colour, decoded from sRGB by the hardware, and a height in the
// fourth channel; uGN: the normal (xy), roughness and an occlusion, all linear), each at its own size in metres (uGM.x is
// one over it; every size divides the 409.6 m the tiles' offsets repeat at, so nothing seams). The seven of the biomes
// (grass, heath, litter, needles, rock, sand, lichen; snow is drawn plainly), in the shares the biome and its land cover
// give each vertex, and three the lie of the land places: soil in wet hollows, on banks and in pockets of open ground;
// gravel where rock has fallen below a cliff, on scree and on river bars; bedrock on cliffs and on convex shoulders.
// Every share is a share of the ground (planet.js gives the cliff share allowing for the steep ground finer than its mesh,
// so far tiles are as rocky as near ones); near, each is drawn as patches of its own (cov) whose area is that share, and
// as the patches get too small to see, as the share itself: the same mean at every distance, so going away simplifies the
// ground and does not change it. Where two meet, near, each one's height decides (soil lies between stones, not through
// them); that grain fades with the photographs' and the shares become plain shares again, so the photographs' colour
// gives way to their means without a step. The biome's colour tints the plants' materials (most of the way: a biome keeps
// its colour, and strange country its strange one), the mineral ones (rock, sand) less, and soil, gravel and bedrock
// hardly. Far off, where no trees are drawn, a forest's ground takes its canopy's colour (the vertex's), in the share the
// canopy covers. Projection: along the axis the ground faces most, where one does (one lookup), else from all three
// (triplanar), by the ground's own normal, not the planet's up; the normals are turned into the world's frame first.
vec4 matA(vec3 W,vec3 gx,vec3 gy,vec3 bw,int ax,int i){float s=uGM[i].x,l=float(i);
  if(ax==0)return textureGrad(uGT,vec3(W.yz*s,l),gx.yz*s,gy.yz*s);if(ax==1)return textureGrad(uGT,vec3(W.xz*s,l),gx.xz*s,gy.xz*s);if(ax==2)return textureGrad(uGT,vec3(W.xy*s,l),gx.xy*s,gy.xy*s);
  vec4 r=vec4(0.);if(bw.x>.02)r+=textureGrad(uGT,vec3(W.yz*s,l),gx.yz*s,gy.yz*s)*bw.x;if(bw.y>.02)r+=textureGrad(uGT,vec3(W.xz*s,l),gx.xz*s,gy.xz*s)*bw.y;if(bw.z>.02)r+=textureGrad(uGT,vec3(W.xy*s,l),gx.xy*s,gy.xy*s)*bw.z;return r;}
// Enhanced quality only: the photograph along one axis, cut into cells a repeat across, each turned and shifted at random,
// blended over their edges (three lookups for one), so the repeat no longer shows. The gradients are turned with the
// cells' coordinates, before the cut, so the mipmaps are chosen as for the plain lookup.
vec4 stoch(vec2 uv,vec2 gx,vec2 gy,float l){vec2 c=floor(uv),f=fract(uv);vec4 r=vec4(0.);float ws=0.;
  for(int q=0;q<3;q++){vec2 o=q==0?vec2(0.):q==1?vec2(1.,0.):vec2(0.,1.);if(q==1&&f.x<.5)o.x=-1.;if(q==2&&f.y<.5)o.y=-1.;vec2 cc=c+o;
    float h=hash(vec3(cc,l)),an=h*6.2831853,cs=cos(an),sn=sin(an);mat2 M=mat2(cs,sn,-sn,cs);
    float w=q==0?1.:1.-smoothstep(.05,.5,q==1?min(f.x,1.-f.x):min(f.y,1.-f.y));w=w*w;vec4 t=textureGrad(uGT,vec3(M*uv+vec2(h*7.3,h*3.1),l),M*gx,M*gy);r+=t*w;ws+=w;}
  return r/ws;}
vec4 matN(vec3 W,vec3 gx,vec3 gy,vec3 bw,int ax,int i){float s=uGM[i].x,l=float(i),k=uGM[i].y;vec4 r=vec4(0.);vec4 t;
  if(ax==0||(ax==3&&bw.x>.02)){t=textureGrad(uGN,vec3(W.yz*s,l),gx.yz*s,gy.yz*s);vec2 q=(t.xy*2.-1.)*k;r+=vec4(0.,q.x,q.y,t.z)*(ax==3?bw.x:1.);}
  if(ax==1||(ax==3&&bw.y>.02)){t=textureGrad(uGN,vec3(W.xz*s,l),gx.xz*s,gy.xz*s);vec2 q=(t.xy*2.-1.)*k;r+=vec4(q.x,0.,q.y,t.z)*(ax==3?bw.y:1.);}
  if(ax==2||(ax==3&&bw.z>.02)){t=textureGrad(uGN,vec3(W.xy*s,l),gx.xy*s,gy.xy*s);vec2 q=(t.xy*2.-1.)*k;r+=vec4(q.x,q.y,0.,t.z)*(ax==3?bw.z:1.);}
  return r;}
vec4 groundMat(vec3 wp,vec3 up,vec3 ng,float dist,float texK,vec3 alb0,inout vec3 n){sCav=0.;
  float w[10];w[0]=vGa.x;w[1]=vGa.y;w[2]=vGa.z;w[3]=vGa.w;w[4]=vGb.x;w[5]=vGb.y;w[6]=vGb.z;
  float cover=vCol.a,conv=vEnv.x*2.-1.,wetm=vEnv.y,talus=vEnv.z,sed=vEnv.w,cl=vRk.x,sr=vRk.y,slp=1.-dot(ng,up),snow=vGb.w;
  // The patches' shapes: for each of the three, a noise some 24 m across with ones of 6 m and about a metre in it.
  float kI=off(16)?0.:vis(24.),kF=vis(1.3),e=.07+.12*(1.-kF)+.16*(1.-texK); // beyond the photographs the patches' edges are soft: seen from there, one cover thins into the next
  float nb=kI>0.?.45*vnoise(wp*.042)+.35*oct(wp+7.,.167,fp)+.2*oct(wp+3.,.77,fp):.5,nv=kI>0.?.45*vnoise(wp*.038+11.)+.35*oct(wp+17.,.143,fp)+.2*oct(wp+9.,.83,fp):.5,ns=kI>0.?.45*vnoise(wp*.035+23.)+.35*oct(wp+31.,.12,fp)+.2*oct(wp+5.,.7,fp):.5;
  // GULLIES AND RIBS: steep ground is cut down its fall line. midground.js's mgGully, the same in the studio: a noise that changes across the ground and not with height
  // (so on a slope it runs straight down it), some 38 m and 13 m across: gl is how far into a gully (0 a rib, 1 its bed).
  // Snow lies in the gullies below the snow line and is blown off the ribs above it; rock is darker in them (drawn below).
  float steep=mgSteep(slp),gl=.5;if(steep>0.&&!off(2048)){gl=.5+mgGully(up*uPR,fp);
    snow=clamp(snow+(gl-.5)*2.4*steep*snow*(1.-snow)*4.,0.,1.);}
  float bedM=clamp(cl+smoothstep(.15,.6,conv)*smoothstep(.12,.32,slp)*.4+w[4]*.3,0.,1.),bed=cov(bedM,nb,kI,e);
  float grvM=clamp(max(sr*.85,talus*.9)*smoothstep(.02,.09,slp)+sed*.3+w[4]*.12,0.,1.)*(1.-bedM),grv=cov(grvM,nv,kI,e)*(1.-bed);
  float soilM=clamp(wetm*smoothstep(0.,.5,-conv)*.6+sed*.3+(.06+.08*fo(wp+41.,.012,.62,.82))*(1.-cover),0.,1.)*(1.-bedM)*(1.-snow),soil=cov(soilM,ns,kI,e)*(1.-bed)*(1.-grv);
  w[4]*=.35;float D=min(1.,bed+grv+soil),sb=0.;for(int i=0;i<7;i++){w[i]*=1.-D;sb+=w[i];}w[7]=soil;w[8]=grv;w[9]=bed;
  // Snow does not lie on steep rock: faces past about 35 degrees, and the wind-scoured crests of ridges, show their rock (in patches at the edge).
  {float ex=snow*clamp(smoothstep(.15,.32,slp+.1*(nb-.5))+cl*.7+smoothstep(.45,.8,conv)*smoothstep(.06,.18,slp)*.5,0.,1.);snow-=ex;bed+=ex;w[9]=bed;}
  float tot=sb+soil+grv+bed+snow;if(tot<1e-3)return vec4(alb0,.85);for(int i=0;i<10;i++){w[i]/=tot;gW[i]=w[i];}snow/=tot;gW[10]=snow;
  // The tints: how far the biome's colour is from its materials' mean, applied in part.
  vec3 avB=vec3(0.),avL=vec3(0.);for(int i=0;i<7;i++)avB+=w[i]*uGAvg[i];for(int i=7;i<10;i++)avL+=w[i]*uGAvg[i];float bs=max(sb/tot,1e-3);
  vec3 ratio=clamp(alb0/max(avB/bs,vec3(.004)),vec3(.15),vec3(6.));float st=smoothstep(1.5,2.3,max(ratio.r,max(ratio.g,ratio.b))/max(min(ratio.r,min(ratio.g,ratio.b)),.05));
  float tk=mix(.58,1.,st)*(1.-cover*.3),tm=mix(.3,1.,st);vec3 tint=pow(ratio,vec3(tk)),tintM=pow(ratio,vec3(tm)),tintL=pow(ratio,vec3(.12));
  vec3 avO=w[0]*uGAvg[0]+w[1]*uGAvg[1]+w[2]*uGAvg[2]+w[3]*uGAvg[3]+w[6]*uGAvg[6],avM=avB-avO;vec3 col=avO*tint+avM*tintM+avL*tintL;float rough=.85;
  if(texK>.01){vec3 W=vTex*3.2,gx=dpx,gy=dpy,bw=pow(abs(ng),vec3(6.));bw/=bw.x+bw.y+bw.z;int ax=bw.x>.92?0:bw.y>.92?1:bw.z>.92?2:3;bool sto=uDbg.z>.5&&ax<3;
    vec4 a[10];float hmax=-1.;for(int i=0;i<10;i++){a[i]=vec4(.5);if(w[i]<.03)continue;
      if(sto){float s=uGM[i].x;vec2 uv=ax==0?W.yz:ax==1?W.xz:W.xy,g1=ax==0?gx.yz:ax==1?gx.xz:gx.xy,g2=ax==0?gy.yz:ax==1?gy.xz:gy.xy;a[i]=stoch(uv*s,g1*s,g2*s,float(i));}else a[i]=matA(W,gx,gy,bw,ax,i);hmax=max(hmax,w[i]+a[i].a*.5);}
    // the height blend's patches are the photographs' own grain: once it is too fine to see, each material in its share
    float kH=vis(.6);vec3 pc=vec3(0.),pert=vec3(0.);float ws=0.,hs=0.,rw=0.;rough=0.;
    for(int i=0;i<10;i++){if(w[i]<.03)continue;float hb=max(w[i]+a[i].a*.5-hmax+.28,0.)*w[i];hs+=hb;ws+=w[i];}
    if(ws>1e-4){for(int i=0;i<10;i++){if(w[i]<.03)continue;float hw=mix(w[i]/ws,max(w[i]+a[i].a*.5-hmax+.28,0.)*w[i]/max(hs,1e-5),kH);if(hw<=0.)continue;pc+=hw*a[i].rgb*(i>6?tintL:i==4||i==5?tintM:tint);
        if(hw>.02){vec4 nr=matN(W,gx,gy,bw,ax,i);pert+=nr.xyz*hw;rough+=nr.w*hw;rw+=hw;}}
      float ks=(1.-snow)*min(ws*8.,1.);col=mix(col,pc,texK*ks);if(rw>0.){rough/=rw;pert/=rw;}else rough=.85;if(!off(2))n=normalize(n+pert*texK*ks);}else rough=.85;}
  // THE MID-GROUND (midground.js, shared with the studio): beyond the blades and the photographs, what grows is a mosaic of
  // drifts, shrub clumps, heath and lichen over tussocks, in the shares of the plants' materials here; and the patches of
  // bare soil and gravel are not bare from there: thin growth over soil, and plants between the stones.
  if(!off(512)){float bare=(1.-texK)*(1.-snow);col=mix(col,alb0*vec3(.72,.6,.5),w[7]*.5*bare);
    if(w[8]>.03&&bare>0.)col=mix(col,alb0*.8,w[8]*.4*bare*mix(.4,smoothstep(.42,.62,mgN(wp/2.6+41.)),mgVis(2.6,fp)));
    // and the grain of real growth: the grass photograph laid on 8 times its size, and the heath one 20 times (tufts and
    // stems seen as tussocks and clumps), each fading into its mean with its own mipmaps.
    float det=1.;if(uTexOn>.5&&w[0]+w[1]+w[2]+w[3]+w[6]>.05){vec3 W=vTex*3.2,bw=pow(abs(ng),vec3(6.));bw/=bw.x+bw.y+bw.z;const vec3 LU=vec3(.3,.59,.11);
      det=mix(1.,dot(matA(W/8.,dpx/8.,dpy/8.,bw,3,0).rgb,LU)/max(dot(uGAvg[0],LU),1e-3),.85*(1.-.5*texK))*mix(1.,dot(matA(W/20.,dpx/20.,dpy/20.,bw,3,1).rgb,LU)/max(dot(uGAvg[1],LU),1e-3),.7);det=clamp(det,.35,2.);}
    col=mgCover(col,wp,fp,vec4(w[0],w[1],w[6],(w[2]+w[3])*.6)*(1.-snow),2.2,texK,det);}
  // Sand: wind ripples (a gentle windward slope, a steep lee, crests lighter) in irregular patches a few metres across, with
  // smoother sand between them; two sets, from two winds, each in its own patches; their crests wander, fork and die out
  // (the phase is bent by noise at three scales, from the width of a ripple to several metres), so no line runs on across
  // a beach. Warm mottling over a few metres; and small dark pebbles; each faded as it gets too fine to see.
  float sd=w[5]*(1.-snow);if(sd>.04&&!off(2)){vec3 Wr=vTex*3.2;float kr=vis(1.),km=vis(6.),kp=vis(.15);
    col=mix(col,col*vec3(1.08,.97,.84),smoothstep(.35,.75,vnoise(Wr*.07+5.))*.45*sd*km);col*=mix(1.,.9+.2*vnoise(Wr*.6+2.),sd*kr*.5);
    if(kr>0.){float n1=vnoise(Wr*.9),n2=vnoise(Wr*.23),n3=vnoise(Wr*2.6+7.),pt=smoothstep(.36,.6,vnoise(Wr*.13+3.)*.62+vnoise(Wr*.37+11.)*.38),wh=smoothstep(.38,.62,vnoise(Wr*.085+19.));
      float base=.15*kr*sd*(.5+.5*vnoise(Wr*.33))*mix(.1,1.,pt),crest=0.;vec3 dn=vec3(0.);
      for(int i=0;i<2;i++){float a=i==0?1.-wh:wh;if(a<.02)continue;vec3 w3=i==0?normalize(vec3(.8,.15,.6)):normalize(vec3(-.3,.55,.78)),wd=normalize(w3-up*dot(w3,up)); // a wind: a fixed direction in the world, laid on the ground
        float ph=dot(Wr,w3)*(i==0?17.:13.)+(i==0?n1*7.+n2*15.+n3*2.6:n1*-8.+n2*13.-n3*2.2),f=fract(ph/6.2832),sl=f<.65?1./.65:-1./.35;
        dn+=wd*sl*a;crest+=smoothstep(.4,.65,f)*(1.-smoothstep(.65,.75,f))*a;}
      n=normalize(n-dn*base);col*=mix(1.,.96+.07*crest,sd*kr*mix(.25,1.,pt));}
    if(kp>0.){vec3 c=floor(Wr*9.);float hp=hash(c);if(hp>.982)col=mix(col,col*vec3(.5,.45,.4)*(.7+.6*hash(c+3.)),sd*kp*smoothstep(.35,.2,length(fract(Wr*9.)-.5)));}}
  // Tundra and heath (the heath and lichen grounds): near the eye, a mosaic of what grows a hand high, in patches a metre or
  // two across: russet dwarf shrubs, dark green crowberry, golden sedge, pale grey lichen; the ground in low hummocks; and
  // frost boils, round patches of bare gravel a metre or so across, a few in every hundred square metres. Faded with distance.
  float tu=(w[1]+w[6])*(1.-snow);if(tu>.05&&!off(2)){vec3 Wt=vTex*3.2;float km=vis(.7),kh=vis(.5);
    if(km>0.){float m1=vnoise(Wt*.5+3.)+.25*vnoise(Wt*2.1),m2=vnoise(Wt*.8+11.)+.2*vnoise(Wt*2.7+4.),m3=vnoise(Wt*.37+17.)+.3*vnoise(Wt*1.9+8.),m4=vnoise(Wt*.21+29.);
      float kf=vis(.08),sp1=mix(.7,smoothstep(.35,.6,vnoise(Wt*5.3+1.)),kf),sp2=mix(.7,smoothstep(.4,.62,vnoise(Wt*6.7+6.)),kf),sp3=mix(.75,smoothstep(.3,.55,vnoise(Wt*8.9+2.)),kf); // each patch broken into clumps a hand or two across
      float pr=smoothstep(.55,.8,m1)*sp1,pd=smoothstep(.6,.82,m2)*(1.-pr)*sp2,pl=smoothstep(.7-.25*w[6]/max(tu,.05),.9,m3)*(1.-pr*.6)*sp3,pg=smoothstep(.55,.75,m4)*(1.-pr)*(1.-pl);
      vec3 t=mix(col,vec3(.21,.12,.05),pg*.55);t=mix(t,vec3(.12,.045,.03)*(.7+.6*vnoise(Wt*4.3)),pr*.8);t=mix(t,vec3(.035,.05,.02)*(.8+.4*vnoise(Wt*5.)),pd*.8);t=mix(t,vec3(.42,.43,.37)*(.75+.4*vnoise(Wt*11.)),pl*.75);
      col=mix(col,t,tu*km);rough=mix(rough,.95,pl*tu*km);}
    {vec3 tm=col*.5+vec3(.12,.045,.03)*.15+vec3(.035,.05,.02)*.12+vec3(.42,.43,.37)*.08+vec3(.21,.12,.05)*.15;col=mix(col,tm,tu*(1.-km)*.85);} // beyond it, the mosaic's mean: the same country near and far
    if(kh>0.){float h0=vnoise(Wt*.75+5.),hx=vnoise((Wt+vec3(.2,0.,0.))*.75+5.)-h0,hy=vnoise((Wt+vec3(0.,.2,0.))*.75+5.)-h0,hz=vnoise((Wt+vec3(0.,0.,.2))*.75+5.)-h0;vec3 gh=vec3(hx,hy,hz)/.2*.35;gh-=up*dot(gh,up);n=normalize(n-gh*tu*kh);col*=mix(1.,.88+.24*h0,tu*kh*.6);}
    float kb=vis(1.2);if(kb>0.){vec3 Wb=Wt/5.5,cb=floor(Wb),fb=fract(Wb)-.5;float hb=hash(cb+.5),rb=.18+.12*hash(cb+7.3);vec3 ob=vec3(hash(cb+1.1),hash(cb+2.2),hash(cb+3.3))-.5;float db=length((fb-ob*.4)-up*dot(fb-ob*.4,up))+.06*(vnoise(Wt*1.7)-.5);
      if(hb>.62){float bm=(1.-smoothstep(rb-.04,rb+.03,db))*tu*kb;col=mix(col,uGAvg[8]*tintL*(.75+.5*vnoise(Wt*7.))*(.85+.3*hash(floor(Wt*12.))),bm);n=normalize(mix(n,up,bm*.6));rough=mix(rough,.9,bm);}}}
  // Snow: wind-cut, as on an ice cap. Low drifts some metres long, lying along the wind, and sastrugi in them (sharp ridges
  // a few decimetres across, scoured along the wind); the hollows between a little bluer. Each faded as it gets too fine to see.
  if(snow>.04&&!off(2)){vec3 Ws=vTex*3.2,w3=normalize(vec3(.3,.2,.93)),w4=normalize(cross(w3,vec3(.6,.7,-.2)));float a=dot(Ws,w3),b=dot(Ws,w4),kd=vis(2.5),ks=vis(.35),hg=0.;vec2 g=vec2(0.);
    if(kd>0.){float d0=vnoise(vec3(a*.07,b*.3,1.)),da=vnoise(vec3((a+.5)*.07,b*.3,1.))-d0,db=vnoise(vec3(a*.07,(b+.5)*.3,1.))-d0;g+=vec2(da,db)*2.*1.4*kd;hg+=(d0-.5)*kd;}
    if(ks>0.){float s0=vnoise(vec3(a*.45,b*2.6,7.)),sa=vnoise(vec3((a+.08)*.45,b*2.6,7.))-s0,sb2=vnoise(vec3(a*.45,(b+.08)*2.6,7.))-s0;float r=smoothstep(.45,.75,s0);g+=vec2(sa,sb2)*12.5*.12*ks*(.4+.6*r)*(.5+.5*vnoise(Ws*.05+4.));hg+=(r-.5)*.5*ks;}
    vec3 gw=w3*g.x+w4*g.y;gw-=up*dot(gw,up);n=normalize(n-gw*snow);sCav=clamp(.5-hg,0.,1.)*snow;}
  // Bedrock: its strata, joints and weathering (rockFace), from near and far; its ledges soiled and green in places.
  if(bed>.002&&!off(4)){vec3 nn=n;float rr,ledge;vec3 rc=rockFace(wp,up,ng,nn,bed,rr,ledge);col=mix(col,col*rc,bed);n=normalize(mix(n,nn,bed));rough=mix(rough,rr,bed*(1.-texK*.6));
    float lg=ledge*bed*(1.-snow)*clamp(1.-w[5]*3.,0.,1.);col=mix(col,mix(uGAvg[7]*tintL*1.6,avO/max(sb/tot,.05)*tint*.8+uGAvg[7]*.3,.55),lg*.7);}
  col*=1.-(gl-.5)*1.1*steep*clamp(w[4]+w[8]+w[9]+.3,0.,1.); // the gullies' beds darker (damp, in shade), the ribs between them lighter
  col=mix(col,vec3(.84,.87,.91)*mix(vec3(1.),vec3(.9,.95,1.04),sCav),snow);rough=mix(rough,.4,snow);
  return vec4(col,clamp(rough,.15,1.));}
void main(){dpx=dFdx(vRel);dpy=dFdy(vRel);fp=max(max(length(dpx),length(dpy)),1e-3);float edgeWidth=max(fwidth(vShore),.001);
  bool wet=vShore>0.;if(uPass>1.5&&!wet)discard;
  float vKind=floor(vWaterKind/max(.001,vWaterShare)+.5);
  float vDep=max(0.,vDepth);
  float shoreCover=smoothstep(0.,edgeWidth,vShore);
  vec3 wp=uCam+vRel,up=normalize(wp),n=normalize(vN);float dist=length(vRel);vec3 v=-vRel/max(dist,1e-4);
  float day=clamp(dot(vSun,vec3(.3,.5,.2))*1.4,0.,1.),cs=cloudShade(wp,uSunDir);vec2 shd=off(64)?vec2(1.,0.):shadowAt(vRel,n);vec3 sun=vSun*cs*uSunT*shd.x;
  vec3 alb=pow(vCol.rgb,vec3(2.2)),alb0=alb;float fine=exp(-dist/900.);float kind=wet?max(vKind,1.):0.;vec3 ng=n;
  // The photographs (micro): drawn while a pixel covers under about 25 cm of ground, giving way to their means by 42 cm
  // (which is what their mipmaps have come to by then); a footprint, not a distance, so a larger screen keeps them further.
  float pix=fp,texK=uTexOn*(1.-smoothstep(.25,.42,fp))*(wet?0.:1.)*(off(1)?0.:1.);
  // INTERMEDIATE colour (2-20 m), the same near and far, only filtered: patches some 16 m and 3 m across (the finer one
  // mostly left to the photographs where they are drawn).
  vec3 inter=off(32)?vec3(1.):vec3((.88+.24*oct(wp,.06,pix))*mix(1.,.9+.2*oct(wp+7.,.3,pix),1.-texK*.7));
  // MACRO colour (30 m and up), the same at every distance: brighter and darker, drier and greener country, at 90 m,
  // 220 m, 900 m and 3.2 km.
  float far=1.-fine,m1=oct(wp,.0011,pix),m2=oct(wp+5.,.00031,pix),m4=oct(wp+13.,.011,pix),slp=1.-dot(n,up);vec3 macro=vec3(1.);
  if(!off(8)){macro=vec3((.84+.32*m1)*(.9+.2*m2)*(.93+.14*m4));macro=mix(macro,macro*vec3(1.1,1.,.82),fo(wp+9.,.0045,.55,.8)*.45);macro=mix(macro,macro*vec3(.86,1.06,.9),(1.-fo(wp+5.,.00031,.15,.4))*.35);}
  // From high up, relief finer than the mesh: a height made of the same noise as the mottling (so ridges and their colour
  // agree), lit per pixel by its slope. Only its octaves finer than the mesh here are used (a cell is about a hundredth of
  // the distance), and gently: it must not draw ledges the ground does not have, whose outlines and shadows are missing.
  if(!wet&&far>.05&&!off(2)){vec3 e1=normalize(cross(up,abs(up.y)<.9?vec3(0,1,0):vec3(1,0,0))),e2=cross(up,e1);float dl=max(pix*1.5,12.),cm=dist*.01,h0=reliefH(wp,pix,cm);
    vec2 g=vec2(reliefH(wp+e1*dl,pix,cm)-h0,reliefH(wp+e2*dl,pix,cm)-h0)/dl*(.6+2.8*smoothstep(.04,.35,slp))*far;n=normalize(n-(e1*g.x+e2*g.y));}
  if(wet)alb*=inter*macro;
  float rough=.85,cover=vCol.a,nearT=1.-smoothstep(.72*uVegR,.98*uVegR,dist),snow=0.,wetm=0.;
  for(int i=0;i<11;i++)gW[i]=0.;
  if(!wet){vec4 gm=groundMat(wp,up,ng,dist,texK,alb,n);alb=gm.rgb*inter*macro;rough=gm.a;snow=vGb.w;wetm=vEnv.y;
    // Far off, where no trees are drawn, a forest is its canopy: the vertex's colour, in the share the canopy covers.
    alb=mix(alb,alb0*macro,cover*smoothstep(.6*uTreeR,uTreeR,dist));
    // From orbit only (a pixel over 8 m), the colours a little stronger, as the air would otherwise wash them out.
    {float lu=dot(alb,vec3(.3,.59,.11));alb=max(mix(vec3(lu),alb,1.+.3*smoothstep(8.,40.,fp)),0.);}
    // Boulders: stones lying on scree and in bare country, lit by their own rounded tops. Shader only, with no outline of
    // their own, so they are kept small (under a metre); the larger stones of a field are left to the materials' gravel.
    float bo=vRk.z;if(bo>.04&&dist<300.){float bs=1.1,b0=oct(wp,bs,pix),k=smoothstep(.62-.12*bo,.74-.12*bo,b0)*clamp(bo*1.6,0.,1.);
      if(k>.01){float dl=.2,bx=oct(wp+vec3(dl,0,0),bs,pix)-b0,by=oct(wp+vec3(0,dl,0),bs,pix)-b0,bz=oct(wp+vec3(0,0,dl),bs,pix)-b0;vec3 gb=vec3(bx,by,bz)/dl;gb-=up*dot(gb,up);
        n=normalize(mix(n,normalize(up-gb*1.6),k*fine));alb=mix(alb,uGAvg[9]*1.1*(.75+.5*oct(wp,3.,pix))*mix(vec3(1.),vec3(.86,.96,.7),smoothstep(.62,.8,oct(wp+2.,1.2,pix))*.6),k);rough=mix(rough,.6,k);}}}
  // The roads: paved ones dark, with a dashed line down the middle and a solid one at each edge; gravel ones pale, with
  // two ruts worn into them; both with a verge of bare ground. Far off, a road keeps at least a pixel's width, fainter.
  float onRoad=0.;
  if(!wet&&uRdN>0){vec4 rd=road(vLoc,up);float hw=rd.z,wv=max(hw,pix*.7),m=1.-smoothstep(wv-pix*.5,wv+pix*.5,rd.x),vg=1.-smoothstep(hw+.6,hw+2.2+pix,rd.x),fade=min(1.,hw/wv);
    if(vg>0.){alb=mix(alb,alb*vec3(.8,.74,.62)+vec3(.04,.035,.025),vg*.6*fine);n=normalize(mix(n,up,vg*.5));}
    if(m>0.){vec3 rc;float lw=smoothstep(.02,.15,pix);
      if(rd.w<.5){rc=vec3(.075,.075,.08)*(.8+.4*oct(wp,1.7,pix))*(.9+.2*oct(wp,9.,pix));float cm=(1.-smoothstep(.07,.07+pix,rd.x))*step(fract(rd.y/9.),.45),em=1.-smoothstep(.07,.07+pix,abs(rd.x-(hw-.3)));rc=mix(rc,vec3(.62,.58,.42),cm*(1.-lw));rc=mix(rc,vec3(.62),em*(1.-lw));}
      else{rc=vec3(.4,.36,.3)*(.75+.5*oct(wp,6.,pix))*(.9+.2*oct(wp,.9,pix));float rt=1.-smoothstep(.25,.45+pix,abs(rd.x-hw*.42));rc*=mix(1.,.72,rt*(1.-lw));}
      alb=mix(alb,rc,m*fade);n=normalize(mix(n,up,m*.85));onRoad=m*fade;rough=mix(rough,rd.w<.5?.55:.8,m*fade);}}
  vec3 amb=vec3(.16,.22,.32)*day*mix(1.12,1.,cs)*(.55+.45*dot(n,up))+vec3(.004,.006,.012);
  vec3 c=vec3(0.);float alpha=1.;
  if(uPass<1.5){ // the ground (and in one pass, the water over it)
    float nf=exp(-dist/70.)*(1.-texK),d1=oct(wp,2.7,pix),d2=oct(wp,11.,pix); // without the materials: grain, and patches a few metres across
    if(uTexOn<=0.)alb*=mix(1.,.74+.52*(.55*d1+.45*d2),nf);
    if(!off(2))n=normalize(n+(vec3(d1,d2,oct(wp,5.3,pix))-.5)*.4*nf*(1.-onRoad*.8));
    if(wet){ // the bed: wet, and the light on it rippled by the waves over it, wavering as the surface over it moves (refraction); in a river the ripples run downstream
      vec3 fl=vFl.xyz*vFl.w*4.54*(vKind>2.5?1.:0.),tq=vTex*3.2-fl*uTime*.6;vec2 wv=vec2(vnoise(tq*.9+vec3(uTime*.35,0.,0.)),vnoise(tq*.9+vec3(0.,uTime*.3,5.)))-.5;
      vec3 e1=normalize(cross(up,abs(up.y)<.9?vec3(0,1,0):vec3(1,0,0))),e2=cross(up,e1);tq+=(e1*wv.x+e2*wv.y)*min(vDep,4.)*.35*(uPass>.5?1.:0.);
      alb*=.78*(.92+.16*vnoise(tq*2.));float ndl=max(dot(n,uSunDir),0.),cau=uPass>.5?caustic(tq,uTime,fp)*exp(-vDep*.12)*smoothstep(.02,.25,vDep)*(1.-smoothstep(300.,900.,dist)):0.; // fading in over the first hand of depth: at the very edge the water is too thin to gather any
      c=alb*(sun*ndl*2.6*(.86+.75*cau)+amb);
    }else{
      if(uTexOn<=0.)alb=mix(alb,alb*vec3(.75,.62,.42)+vec3(.012,.01,.006),nearT*cover*.75); // under the trees: litter, not canopy
      // Wet ground: the shore's edge, rain, and the wet hollows and banks the land's form gives: darker, and glossier.
      float wt=max(max((1.-smoothstep(0.,.5,-vDep))*fine,uWx.x),wetm*.45);alb*=mix(1.,.7,wt);rough=mix(rough,max(.18,rough*.45),wt);
      alb=mix(alb,vec3(.8,.84,.9),uWx.y*smoothstep(.55,.9,dot(n,up))*(1.-.5*cover*(1.-exp(-dist/240.)))*(.8+.2*vnoise(wp*.3))); // snow lies on what is not steep, and on the crowns of a far forest less than on open ground
      // Under the trees: the canopy takes most of the sun (in flecks where it is thinner) and some of the sky, as much as it is closed.
      // (Where the sun's shadows are drawn, the trees' own shadows fall there instead, and only the sky is taken.)
      float sh=cover*nearT,sunV=1.-sh*.72*mix(.55,1.,smoothstep(.35,.7,oct(wp,.15,pix)))*(1.-shd.y),ambV=1.-sh*.32;
      vec3 hv=normalize(uSunDir+v);float ndl=max(dot(n,uSunDir),0.),nh=max(dot(n,hv),0.),a2=pow(max(rough,.05),4.),dd=nh*nh*(a2-1.)+1.,D=a2/(3.14159*dd*dd),F=.04+.96*pow(1.-max(dot(hv,v),0.),5.);
      c=alb*(sun*ndl*2.6*sunV+amb*ambV)+sun*(ndl*2.6*sunV*D*F*.25*3.14159*(1.-uWx.y*.5));
      if(gW[10]>.2){float kg=vis(.1);if(kg>0.){float h=hash(floor(vTex*3.2*10.)+floor(dot(v,vec3(9.,13.,7.))*5.));c+=sun*ndl*sunV*step(.995,h)*5.*gW[10]*kg;}} // snow's sparkle: a grain here and there catches the sun, changing as the eye moves
    }
  }
  if(wet&&(uPass<.5||uPass>1.5)){ // the water's surface: over the bed drawn in this pass (0), or over the one drawn before it (2)
    float pix=fp*1.4;vec3 p3=vTex*3.2,nw;float spd=vFl.w*4.54,wh=vRk.w;vec3 fd=vFl.xyz-up*dot(vFl.xyz,up);
    if(kind>2.5&&spd>.05){ // a river: its ripples carried downstream at the water's speed (two phases, each faded in and out, so none stretches for long); a fast river rougher, a slow one glassy
      float T=3.,ph=fract(uTime/T),ph2=fract(ph+.5),wa=1.-abs(2.*ph-1.);vec3 n1=waves(p3-fd*spd*ph*T,up,kind,uTime,pix),n2=waves(p3-fd*spd*ph2*T+7.3,up,kind,uTime,pix);
      nw=normalize(mix(n2,n1,wa));nw=normalize(mix(up,nw,clamp(.7+spd*.25+wh,.7,2.2)));
    }else nw=waves(p3,up,kind,uTime,pix);
    if(kind>1.5&&kind<2.5){float cp=vis(40.);if(cp>0.)nw=normalize(mix(up,nw,mix(1.,.35+1.1*smoothstep(.3,.7,vnoise(p3*.021+vec3(uTime*.012,0.,uTime*.008))),cp)));} // a lake: the wind touches it in patches (cat's paws), ruffled here and glassy there
    float surf=0.;
    if(kind<1.5&&pix<12.){
      vec4 wave=oceanWave(up*uPR,up,vDep,1.,surf);
      float resolved=1.-smoothstep(2.,12.,pix);
      // Turn the steep face shoreward using the bed gradient. The
      // elevation phase stays fixed in world metres across tile seams.
      vec3 slope=wave.yzw;
      if(length(fd)>.2)slope-=normalize(fd)*.22*surf;
      nw=normalize(nw-slope*resolved);
      surf*=resolved*(.62+.38*vnoise(wp*.64+vec3(0.,uSea.w*.32,0.)));
    }
    if(uWx.x>0.)nw=normalize(nw+(vec3(vnoise(wp*3.+uTime*7.),vnoise(wp*3.1-uTime*6.),0.)-.5)*.12*uWx.x); // rain on it
    vec3 L=sun*max(dot(up,uSunDir),0.)*2.6+amb,ext=wExt(kind)*(19./max(uDeep,6.))*mix(1.,1.6,uWx.x),sc=wScat(kind);
    if(uUnder>.5&&dot(v,up)<0.){ // seen from under the water: the sky through a window over the eye, the water's light round it
      float ci=dot(v,-nw),sn=sqrt(max(1.-ci*ci,0.))*1.333;vec3 sky=vec3(.45,.6,.8)*day*mix(1.,.6,uCloud.x)*2.;
      c=sn<1.?mix(sky,uWCol,pow(sn,6.)):uWCol*1.1;alpha=1.;
    }else{
      float mu=max(dot(v,up),.02),path=vDep*(1.+1./mu),fr=.02+.98*pow(1.-max(dot(nw,v),0.),5.);vec3 T=exp(-ext*path),body=sc*L*.5*(1.-T);
      vec3 rd=reflect(-v,nw);vec3 sky=mix(vec3(.5,.6,.72),vec3(.16,.3,.6),clamp(dot(rd,up),0.,1.))*day*mix(1.,.7,uCloud.x)+vec3(.002,.003,.006);
      // WHAT STANDS OVER THE WATER, REFLECTED: the reflected ray is followed across the picture drawn so far (the ground, the
      // trees, the far slopes; uScn, uScnD), in steps that lengthen, until it passes behind something: that is what the water
      // shows there, in place of the sky. The ray is bent less than the wave facets are (a reflection stretches down the
      // waves, it does not scatter), and what leaves the picture fades to the sky.
      if(uScnP.z>.5&&uPass>1.5){vec3 rr=reflect(-v,normalize(mix(up,nw,.3)));rr=normalize(rr+up*max(0.,.03-dot(rr,up)));vec2 huv;
        float k=mgMirror(uScnD,uVP,uScnP.xy,vRel,rr,dist,gl_FragCoord.xy,huv);
        if(k>0.){vec3 sc2=clamp(texture(uScn,huv).rgb,0.,.995);sky=mix(sky,-log(1.-pow(sc2,vec3(2.2)))/1.15,k);}}
      // Waves too small to see still roughen the water: as they fade, the sun's glint spreads into a broad bright patch
      // (seen from orbit), keeping about the light it had.
      // (The waves' own facets are smoothed into the broad lobe as it widens: both at once would count them twice.)
      float rough=smoothstep(.5,15.,pix)*(kind<1.5?1.:.6),ex=mix(kind<1.5?900.:1600.,kind<1.5?55.:220.,rough);vec3 ng=normalize(mix(nw,up,rough));
      vec3 glint=sun*pow(max(dot(ng,normalize(uSunDir+v)),0.),ex)*(kind<1.5?2.2:1.6)*(ex+8.)/(kind<1.5?908.:1608.)*(1.+rough)*(1.-uCloud.x*.6);
      float foam=kind<1.5?(1.-smoothstep(0.,.35,vDep))*fine*(.55+.45*vnoise(vTex*3.2*.6+vec3(uTime*.3,0.,0.))):(1.-smoothstep(0.,.1,vDep))*exp(-dist/120.)*.3;
      foam=max(foam,surf);if(wh>.02){float fq=vnoise((p3-fd*spd*uTime)*.7)*.6+vnoise((p3-fd*spd*uTime*1.3)*2.3)*.4;foam=max(foam,wh*smoothstep(.45-.3*wh,.75-.2*wh,fq)*(.5+.5*fine));} // white water: rapids and falls, streaks of foam carried down
      vec3 under=(1.-fr)*body+fr*sky+glint+foam*.6*(sun*.8+amb);
      if(uPass<.5)c=c*T*(1.-fr)+under;else{alpha=clamp(1.-(1.-fr)*dot(T,vec3(.2,.5,.3))*(1.-foam*.6),0.,1.);c=under/max(alpha,.05);}
    }
  }
  // Frozen water (lakes and rivers where it is cold enough for the ice biome): ice at the water's level, in place of its surface.
  // Clear blue where it is bare, cracked in long lines, crossed by drifts of snow (more on a lake than on a river, whose ice is
  // rougher, pressed into ridges across its flow); lit as ground, with a glossy sheen where bare.
  if(wet&&vIce>.5&&uUnder<.5&&(uPass<.5||uPass>1.5)){vec3 p3=vTex*3.2,e1=normalize(cross(up,abs(up.y)<.9?vec3(0,1,0):vec3(1,0,0))),e2=cross(up,e1),ni=up;float riv=kind>2.5?1.:0.;
    float kc=vis(.15),kb=vis(2.),c1=abs(vnoise(p3*.06+3.)-.5),c2=abs(vnoise(p3*.23+9.)-.5),cw=.006+fp*.05,crk=max(1.-smoothstep(cw,cw*2.5,c1),(1.-smoothstep(cw,cw*2.5,c2))*.6)*kc;
    float sn=smoothstep(.62,.7,vnoise(p3*.045+1.)*.7+vnoise(p3*.21+5.)*.3-riv*.15),sh=vnoise(p3*.6)*kb;
    if(riv>.5){vec3 fd=vFl.xyz-up*dot(vFl.xyz,up);if(length(fd)>.1){fd=normalize(fd);float pr=dot(p3,fd)*.5+vnoise(p3*.15)*4.;ni=normalize(ni-fd*cos(pr)*.12*kb*(1.-sn));}} // a river's ice: pressure ridges across the flow
    ni=normalize(ni+(e1*(vnoise(p3*.5+2.)-.5)+e2*(vnoise(p3*.5+7.)-.5))*.15*kb);
    float fr2=smoothstep(.3,.7,vnoise(p3*.09+13.));vec3 ice=mix(vec3(.025,.05,.075),vec3(.09,.16,.22),fr2*.7+.3*sh+.25*riv)*(.8+.4*vnoise(p3*.03)); // clear ice dark (deep water under it); where frosted or a river's, paler
    ice=mix(ice,vec3(.55,.62,.68),crk*.75);ice=mix(ice,vec3(.86,.9,.94)*(.95+.1*sh),sn); // the cracks white (air frozen in them); drifts of snow
    float ndl=max(dot(ni,uSunDir),0.),rg=mix(.12,.42,sn);vec3 hv=normalize(uSunDir+v);float nh=max(dot(ni,hv),0.),a2=pow(rg,4.),dd=nh*nh*(a2-1.)+1.,Dg=a2/(3.14159*dd*dd),Fr=.02+.98*pow(1.-max(dot(ni,v),0.),5.);
    vec3 sky=mix(vec3(.5,.6,.72),vec3(.16,.3,.6),clamp(dot(reflect(-v,ni),up),0.,1.))*day;
    c=ice*(sun*ndl*2.6+amb*1.15)+sun*ndl*2.6*Dg*Fr*.25*3.14159+sky*Fr*(1.-sn)*.3;alpha=1.;}
  if(uPass>1.5)alpha*=shoreCover;
  if(uUnder>.5){vec3 T=exp(-uWExt*dist);o=vec4(tone(c*T+uWCol*(1.-T)),alpha);}
  else{vec3 rim=uHalo.w>0.?halo(wp,0.,1.)*pow(1.-max(dot(v,up),0.),5.)*.5:vec3(0.);o=vec4(tone(c*vTr+vIn*uFogT+rim),alpha);}
  // The developer's views: colour alone (unlit, with no air), the normal, the materials' shares, the tile's level.
  if(uDbg.x>.5&&uPass<1.5){vec3 d;if(uDbg.x<1.5)d=pow(alb*1.5,vec3(1./2.2));else if(uDbg.x<2.5)d=n*.5+.5;
    else if(uDbg.x<3.5){vec3 P[11];P[0]=vec3(.2,.75,.2);P[1]=vec3(.6,.3,.65);P[2]=vec3(.9,.5,.1);P[3]=vec3(.55,.35,.15);P[4]=vec3(.5);P[5]=vec3(.95,.85,.3);P[6]=vec3(.3,.9,.9);P[7]=vec3(.3,.15,.05);P[8]=vec3(.8,.8,.75);P[9]=vec3(.85,.1,.1);P[10]=vec3(1.);
      d=vec3(0.);for(int i=0;i<11;i++)d+=P[i]*gW[i];if(wet)d=vec3(0.,.2,.6);}
    else if(uDbg.x>4.5){vec2 q=shadowAt(vRel,n);d=vec3(q.x*.85+.15*(1.-q.y),q.x,q.x*.85+.15*q.y);} // the sun's shadows: white lit, black shadowed; the map's reach tinted blue, beyond it red
    else{float L=uDbg.w;d=(.5+.5*cos(6.2831853*(L*.13+vec3(0.,.33,.67))))*(.75+.25*n.y*0.+.25*dot(n,uSunDir));}
    o=vec4(d,1.);}}`;
  // Plants far off: three simple shapes, coloured as the species they stand for. Within uNear the engine's own plants take over.
  const TREE_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aK;
layout(location=3) in vec3 iPos;layout(location=4) in vec3 iSc;layout(location=5) in vec3 iCol;
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uCam,uSunDir;uniform float uVegR,uNear;uniform vec3 uShd;out vec3 vN,vC,vRl,vW;out float vK,vSh,vD,vHu; // uShd: x 1 for the trees' shadows laid on the ground, y and z the distances they come in over
void main(){float c=cos(iSc.z),s=sin(iSc.z);vec3 p=vec3((aP.x*c-aP.z*s)*iSc.x,aP.y*iSc.y,(aP.x*s+aP.z*c)*iSc.x),n=vec3(aN.x*c-aN.z*s,aN.y,aN.x*s+aN.z*c);
  vec3 base=iPos+uOff;float dl=length(base),k=(1.-smoothstep(.8*uVegR,uVegR,dl))*(uNear>0.?smoothstep(.86*uNear,uNear,dl):1.);vec3 rel=base+uB*p*k;vN=uB*n;vK=aK;vC=iCol;vHu=hash(iPos*.37);
  // The tree's shadow, beyond the reach of the sun's shadow map: the tree itself laid flat on the ground at its foot, along the sun.
  if(uShd.x>.5){vec3 U=normalize(uCam+base),o=uB*p*k*smoothstep(uShd.y,uShd.z,dl);float h=dot(o,U);rel=base+o-uSunDir*(h/max(dot(uSunDir,U),.3))+U*(.35+dl*.002);}
  vD=length(rel);vRl=rel;vW=uCam+rel;vSh=cloudShade(uCam+base,uSunDir);gl_Position=uVP*vec4(rel,1.);}`;
  const TREE_FS = `#version 300 es
precision highp float;
${AIRP}${NOISE}
uniform vec3 uSunDir,uSunCol,uUpDir;uniform vec2 uWx;in vec3 vN,vC,vRl,vW;in float vK,vSh,vD,vHu;out vec4 o;
${SHADOW}
void main(){vec3 n=normalize(vN);float shT=shadowAt(vRl,n).x;float day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.);vec3 alb=pow(mix(vec3(.3,.23,.17),vC,vK),vec3(2.2));// A crown far off is not one colour: clumps of leaves lighter and darker (a noise a metre or so across, and a finer one
  // while it can be seen), each tree its own shade and hue, and its underside in its own shade.
  {float fpx=vD*.0012,m=mix(.5,vnoise(vW*.9),smoothstep(1.5,5.,1.1/fpx))*.6+mix(.5,vnoise(vW*2.7+5.),smoothstep(1.5,5.,.37/fpx))*.4;
    alb*=mix(1.,(.5+1.*m)*(.8+.4*vHu)*mix(.6,1.,smoothstep(-.7,.4,dot(n,uUpDir))),vK);alb=mix(alb,alb*mix(vec3(1.25,1.1,.6),vec3(.75,.95,1.05),fract(vHu*7.3)),vK*.5);}
  alb=mix(alb,vec3(.8,.84,.9),uWx.y*vK*smoothstep(.1,.7,dot(n,uUpDir))*.7);
  vec3 c=alb*(uSunCol*vSh*shT*(max(dot(n,uSunDir),0.)*.75+.25*max(dot(uUpDir,uSunDir),0.))*2.6+vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012)+uSunCol*vSh*max(dot(uUpDir,uSunDir),0.)*(.5-.5*dot(n,uUpDir))*vec3(.22,.24,.16)+uSunCol*vSh*vK*vec3(.85,1.,.42)*max(-dot(n,uSunDir),0.)*.35); // with the light from the ground, and through the leaves
  o=vec4(pow(1.-exp(-airMix(c,vD)*1.15),vec3(1./2.2)),1.);}`;
  // The far trees' shadows (TREE_VS with uShd on: each tree laid flat at its foot, along the sun). The flat tree is at the
  // height of its foot and the ground is not, so it is a shadow only where the picture's depth says something lies just
  // under it (within a few metres: the ground, shallow water); elsewhere nothing is drawn. Each pixel is darkened once
  // however many flat trees cross it: the first writes a depth a hair nearer than the scene's, which stops the rest.
  const TREESH_FS = `#version 300 es
precision highp float;
uniform highp sampler2D uScnD;uniform vec4 uScnP;uniform vec3 uUpDir;uniform float uShK;in vec3 vRl;in float vD;out vec4 o;
void main(){float zs=texture(uScnD,gl_FragCoord.xy/vec2(textureSize(uScnD,0))).r;if(zs>=1.||gl_FragCoord.z>zs)discard;
  float ds=uScnP.y/(zs*2.-1.+uScnP.x),dm=uScnP.y/(gl_FragCoord.z*2.-1.+uScnP.x),gap=(ds-dm)*abs(dot(normalize(vRl),uUpDir)),k=1.-smoothstep(1.6,3.2,gap);if(k<=0.)discard;
  gl_FragDepth=zs-3e-7;o=vec4(vec3(1.-.4*uShK*k*(1.-smoothstep(900.,1400.,vD))),1.);}`;
  // Plants near: the engine's own (veg/trees.js, trees.js), drawn as veg/preview.js draws them, under this planet's sun.
  const PLANT_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNorm;layout(location=2) in vec2 aUV;layout(location=3) in float aPart;layout(location=4) in float aAO;
layout(location=5) in vec4 iPos;layout(location=6) in vec3 iRot;layout(location=7) in float iId;
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uWind,uCam,uSunDir;uniform vec2 uFade;uniform float uTime,uDry;
out vec3 vP,vLN,vN,vRel;out vec2 vUV,vTint;out float vPart,vAO,vId,vSh,vSc,vHue;
void main(){float c=cos(iRot.x),s=sin(iRot.x);vec3 lp=vec3(aPos.x*c-aPos.z*s,aPos.y,aPos.x*s+aPos.z*c)*iPos.w,ln=vec3(aNorm.x*c-aNorm.z*s,aNorm.y,aNorm.x*s+aNorm.z*c);
  float ph=uTime*uWind.z*.35+iRot.x*3.+dot(iPos.xyz,vec3(.07));vec3 sp=lp;sp.xz+=vec2(sin(ph),cos(ph*.83))*uWind.x*lp.y*aPos.y*4.;if(aPart>1.5)sp+=ln*sin(uTime*uWind.z+dot(lp,vec3(2.3)))*uWind.y*.12;
  vec3 base=iPos.xyz+uOff;float k=1.-smoothstep(uFade.x,uFade.y,length(base));
  vP=lp;vLN=ln;vN=uB*ln;vRel=base+uB*sp*k;vUV=aUV;vPart=aPart;vAO=aAO;float hq=floor(iRot.y*.5);vHue=hq;vTint=vec2(iRot.y-2.*hq,fract(iRot.z)*uDry*(iRot.z>=1.?-1.:1.));vId=iId;vSc=iPos.w;vSh=cloudShade(uCam+base,uSunDir);gl_Position=uVP*vec4(vRel,1.);}`;
  const PLANT_FS = `#version 300 es
precision highp float;precision highp sampler2DArray;
${AIRP}
in vec3 vP,vLN,vN,vRel;in vec2 vUV,vTint;in float vPart,vAO,vId,vSh,vSc,vHue;uniform sampler2DArray uBarkTex;uniform vec4 uBarkT; // the bark's tint, and its layer among the photographs (under 0: none)
uniform vec3 uLeafA,uLeafB,uBark,uDead,uAvg,uSunDir,uSunCol,uUpDir;uniform sampler2D uAtlas;uniform vec4 uProj,uRecolor,uDbg;uniform vec2 uWx;uniform float uProjScale,uBake;out vec4 o;
${SHADOW}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h(i.xy+i.z*7.1),b=h(i.xy+vec2(1,0)+i.z*7.1),c=h(i.xy+vec2(0,1)+i.z*7.1),d=h(i.xy+vec2(1,1)+i.z*7.1);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
vec3 alien(vec3 b,float h){if(h<.5)return b;vec3 c=h<1.5?vec3(.62,.11,.13):h<2.5?vec3(.47,.24,.66):h<3.5?vec3(.1,.44,.52):vec3(.8,.58,.14);return mix(b,c*(dot(b,vec3(.3,.59,.11))/dot(c,vec3(.3,.59,.11))),.86);} // the colours of strange country (the hue of planet.js)
vec3 recolor(vec3 b){if(uRecolor.a<=0.)return b;float s=uRecolor.a,tn=1.;if(s>1.5){tn=floor(s)*.01;s=fract(s);}float lt=dot(uRecolor.rgb,vec3(.3,.59,.11))+1e-3;return mix(b,uRecolor.rgb*(dot(b,vec3(.3,.59,.11))/lt),s)*tn;}
void main(){vec3 n=normalize(vN),ln=normalize(vLN),V=normalize(-vRel);bool leaf=vPart>1.5;vec3 base;
  if(vPart<.5){if(uBarkT.a>=0.){ // the bark photographed (textures/bark_*.jpg), with its plates and furrows catching the light close to
      vec2 uv=vec2(vUV.x*2.,vUV.y/30.*vSc*.7);vec4 t=texture(uBarkTex,vec3(uv,uBarkT.a));float dd=length(vRel);
      if(dd<40.){float e=.006,hu=texture(uBarkTex,vec3(uv+vec2(e,0.),uBarkT.a)).a,hv=texture(uBarkTex,vec3(uv+vec2(0.,e),uBarkT.a)).a;vec3 T=normalize(cross(n,cross(uUpDir,n)+vec3(1e-4,0.,0.))),Bq=cross(n,T);n=normalize(n-(Bq*(hu-t.a)+T*(hv-t.a))*5.*(1.-smoothstep(20.,40.,dd)));}
      base=t.rgb*uBarkT.rgb*(.78+.3*t.a);}
    else{float s=n3(vec3(vUV.x*14.,vUV.y*.35,0.)),f=h(floor(vec2(vUV.x*28.,vUV.y*1.4)));base=uBark*(.62+.38*s+.18*f);}}
  else if(vPart<1.5)base=uDead*(.8+.3*n3(vP*18.));
  else if(vPart<2.5){vec3 wp=vP*uProjScale,an=abs(ln);vec2 pc=an.y>max(an.x,an.z)?wp.xz:(an.x>an.z?wp.zy:wp.xy);vec4 t=textureLod(uAtlas,uProj.xy+fract(pc)*(uProj.zw-uProj.xy),1.5);base=recolor(mix(uAvg*.7,t.rgb,t.a*.85)*mix(.78,1.12,n3(vP*1.6)));}
  else if(vPart<3.5){vec4 t=texture(uAtlas,vUV);vec2 sz=vUV*vec2(textureSize(uAtlas,0));float lod=max(0.,.5*log2(max(dot(dFdx(sz),dFdx(sz)),dot(dFdy(sz),dFdy(sz)))));
    vec3 fn=normalize(cross(dFdx(vRel),dFdy(vRel)));if(t.a*(1.+lod*.28)*smoothstep(.06,.32,abs(dot(fn,V)))<.5)discard;
    base=t.rgb*mix(.8,1.15,n3(vP*1.7));base=mix(base,base*vec3(1.12,1.04,.74),smoothstep(.55,.9,n3(vP*.38+7.3))*.45);base=mix(base*vec3(.74,.84,.88),base,smoothstep(.15,.7,vAO));
    float age=clamp(fract(vPart)/.45,0.,1.);base=recolor(mix(base,base*vec3(1.02,.9,.52),age*.55)*(1.-.18*age));}
  else if(vPart<4.5)base=uAvg*mix(.75,1.15,n3(vP*9.))*(.55+.6*clamp(vAO,0.,1.));
  else base=mix(uLeafA,uLeafB,clamp(vUV.x,0.,1.))*clamp(vUV.y,.5,1.3);
  if(vPart>1.5){float r=fract(sin(vId*91.7+3.1)*43758.5);base*=mix(.86,1.14,r);base=mix(base,base*vec3(1.08,1.05,.78),step(.68,fract(r*7.3))*.5);base=alien(base,vHue);} // no two crowns quite the same green
  base=(vTint.y<0.?mix(base,base*vec3(1.75,.6,.38)+vec3(.02,0.,0.),-vTint.y):mix(base,base*vec3(1.4,1.12,.55),vTint.y))*vTint.x; // dry: straw; under 0 (cold country's dwarf shrubs): russet
  bool back=leaf&&dot(n,V)<0.&&vPart>2.5;if(back)n=-n; // a card seen from behind faces the eye with its other side
  if(uBake>.5){o=uBake<1.5?vec4(base,1.):vec4(n*.5+.5,clamp(vAO,0.,1.));return;} // for a far tree's pictures: its colour before any light, then which way each part of it faces and how shut in it is
  base=mix(base,vec3(.9,.92,.95),uWx.y*smoothstep(.15,.7,dot(n,uUpDir))*(leaf?.7:.45));
  float ndl=dot(n,uSunDir),diff=leaf?clamp((ndl+.45)/1.45,0.,1.):max(ndl,0.),day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.);if(back)diff=max(diff,.78*clamp((.45-ndl)/1.45,0.,1.)); /* lit through from its other face, as veg/preview.js */vec3 sun=uSunCol*vSh*shadowAt(vRel,n).x;
  vec3 lin=pow(base,vec3(2.2)),amb=(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012))*(.42+.58*vAO);
  amb+=uSunCol*vSh*max(dot(uUpDir,uSunDir),0.)*(.5-.5*dot(n,uUpDir))*vec3(.22,.24,.16)*(.42+.58*vAO); // light thrown up from the sunlit ground
  vec3 c=lin*(amb+sun*diff*2.6*(leaf?mix(.5,1.,smoothstep(.2,.85,vAO)):mix(.55,1.,vAO)));
  if(leaf){c+=lin*sun*vec3(.85,1.,.42)*(max(-ndl,0.)*.45*(.4+.6*vAO)+pow(max(dot(-V,uSunDir),0.),4.)*.9); // the sun through the leaves
    c+=sun*max(ndl,0.)*pow(max(dot(reflect(-V,n),uSunDir),0.),20.)*.1*vec3(.9,1.,.8);} // and its glint off them
  o=vec4(pow(1.-exp(-airMix(c,length(vRel))*1.15),vec3(1./2.2)),1.);
  if(uDbg.a>0.)o.rgb=mix(o.rgb,uDbg.rgb,uDbg.a);else if(uDbg.a<0.)o.rgb=mix(o.rgb,fract(vId*vec3(13.,57.,131.)),.75);}`;
  // A tree far off: pictures of its kind on one quad, standing on the tree's own foot. Three views of each kind are kept:
  // from the side (turned to the eye), from 45° up, and from overhead (laid over the crown, for looking down from the air
  // or from orbit). Which one a tree shows changes at a slightly different angle for each tree, so a forest does not flip
  // at once. Each view is two pictures: the tree's colour before any light, and which way each part of it faces (with how
  // shut in it is) — so a far tree is lit by this planet's sun, at this hour, under this weather, as a near one is.
  // A tree under uPx.y pixels tall on the screen is not drawn at all: the ground's colour stands for it.
  const IMP_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec2 aQ;layout(location=5) in vec4 iPos;layout(location=6) in vec3 iRot;layout(location=7) in float iId;
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uCam,uSunDir;uniform vec4 uTiles[${IMP_C * IMP_C}];uniform float uSpans[${IMP_C * IMP_C}];uniform vec2 uPx;out vec2 vUV;out float vBright,vId,vSh,vD,vHue;out vec3 vX,vY,vZ;
void main(){vec3 base=iPos.xyz+uOff,up=uB[1];float dist=length(base),h=iPos.w;if(h*uPx.x/max(dist,.01)<uPx.y){gl_Position=vec4(2.,2.,2.,1.);return;}
  int a=int(iRot.z);vec4 T=uTiles[a];float span=uSpans[a];vec3 toEye=-base/dist,rel;float over=dot(up,toEye);vY=up;
  if(over>mix(.8,.92,fract(iId*7.31))){float c=cos(iRot.x),s=sin(iRot.x);vec3 ax=uB[0]*c+uB[2]*s,ay=uB[2]*c-uB[0]*s;rel=base+up*h*.62+(ax*aQ.x+ay*(aQ.y*2.-1.))*span*h;vUV=T.xy+vec2(0.,${2 * IMP_C}.*T.w)+vec2(.5+.5*aQ.x,aQ.y)*T.zw;vX=ax;vZ=-ay;}
  else{vec3 right=normalize(cross(up,toEye)),fw=cross(right,up);float flip=fract(iRot.x*.5)>.5?-1.:1.;vX=right*flip;vZ=fw;
    if(over>mix(.3,.46,iId)){rel=base+up*h*.5+right*aQ.x*span*h+(up-fw)*.7071*(aQ.y*2.-1.)*(.37+.7071*span)*h;vUV=T.xy+vec2(0.,${IMP_C}.*T.w)+vec2(.5+.5*aQ.x*flip,aQ.y)*T.zw;}
    else{rel=base+right*aQ.x*span*h+up*aQ.y*1.04*h;vUV=T.xy+vec2(.5+.5*aQ.x*flip,aQ.y)*T.zw;}}
  float hq=floor(iRot.y*.5);vHue=hq;vBright=iRot.y-2.*hq;vId=iId;vD=dist;vSh=cloudShade(uCam+base,uSunDir);gl_Position=uVP*vec4(rel,1.);}`;
  const IMP_FS = `#version 300 es
precision highp float;
uniform sampler2D uImp,uImpN;uniform vec3 uSunDir,uSunCol,uUpDir,uAirExt,uAirCol;uniform vec2 uWx;uniform vec4 uDbg;in vec2 vUV;in float vBright,vId,vSh,vD,vHue;in vec3 vX,vY,vZ;out vec4 o;
vec3 alien(vec3 b,float h){if(h<.5)return b;vec3 c=h<1.5?vec3(.62,.11,.13):h<2.5?vec3(.47,.24,.66):h<3.5?vec3(.1,.44,.52):vec3(.8,.58,.14);return mix(b,c*(dot(b,vec3(.3,.59,.11))/dot(c,vec3(.3,.59,.11))),.86);} // the colours of strange country (the hue of planet.js)
void main(){vec4 t=texture(uImp,vUV);if(t.a<.42)discard;vec4 m=texture(uImpN,vUV)/max(t.a,.5);vec3 nm=m.rgb*2.-1.,n=normalize(vX*nm.x+vY*nm.y+vZ*nm.z+vY*1e-3);float ao=clamp(m.a,0.,1.);
  vec3 base=alien(t.rgb/max(t.a,.5),vHue)*vBright;base=mix(base,vec3(.9,.92,.95),uWx.y*smoothstep(.15,.7,dot(n,uUpDir))*.7);
  float day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.),diff=clamp((dot(n,uSunDir)+.45)/1.45,0.,1.);vec3 sun=uSunCol*vSh,lin=pow(base,vec3(2.2));
  vec3 amb=(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012))*(.42+.58*ao);
  amb+=sun*max(dot(uUpDir,uSunDir),0.)*(.5-.5*dot(n,uUpDir))*vec3(.22,.24,.16)*(.42+.58*ao);
  vec3 c=lin*(amb+sun*diff*2.6*mix(.5,1.,smoothstep(.2,.85,ao))+sun*vec3(.85,1.,.42)*max(-dot(n,uSunDir),0.)*.45*(.4+.6*ao)),T=exp(-uAirExt*vD);o=vec4(pow(1.-exp(-(c*T+uAirCol*(1.-T))*1.15),vec3(1./2.2)),1.);
  if(uDbg.a>0.)o.rgb=mix(o.rgb,uDbg.rgb,uDbg.a);else if(uDbg.a<0.)o.rgb=mix(o.rgb,fract(vId*vec3(13.,57.,131.)),.75);}`;
  // The clouds: a few shells round the planet, one over the other, seen from under them and from over them, drifting.
  // Each shell up has less cloud in it than the one below (flat bases, heaped tops), so they have depth and move against
  // each other as the eye moves; where the lowest is thick is the same sum of noise the ground and the plants ask for
  // their shade.
  const CLD_VS = `#version 300 es
precision highp float;${NOISE}${CLOUD}layout(location=0) in vec3 aD;uniform mat4 uVP;uniform vec3 uCam;uniform float uShell,uLay,uCldD;out vec3 vW;
// The shells over the lowest rise and fall a little with a slow noise of their own (more the higher they are, and never
// so much that one crosses the next): the cloud's base is flat, its tops are not all at one height.
void main(){vW=aD*(uShell+uCldD*.5*min(uLay,1.)*(vnoise(cloudQ(aD*uCloud.y)*.8+19.)-.5));gl_Position=uVP*vec4(vW-uCam,1.);}`;
  const CLD_FS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}${AIRP}
uniform vec3 uCam,uSunDir,uCldT,uCldShade;uniform vec2 uProfile;uniform float uInside,uLay;in vec3 vW;out vec4 o;
void main(){vec3 up=normalize(vW),q=cloudQ(up*uCloud.y)+vec3(.05,.02,-.04)*uLay;float bl=abs(vnoise(q*7.3+9.)*2.-1.); // billows: heaped edges, not smooth ones
  // Stretch the high layer along latitude. Rotate faster than the cloud base.
  if(uLay>1.01){
    float a=uCloud.z*.7;vec3 cir=vec3(q.x*cos(a)-q.z*sin(a),q.y*5.,q.z*cos(a)+q.x*sin(a));
    cir.y+=1.4*vnoise(q*1.7);
    float veil=smoothstep(.38,.76,.62*vnoise(cir)+.25*vnoise(2.23*cir)+.13*vnoise(5.2*cir));
    float mu=dot(up,uSunDir);
    vec3 c=uCldT*mix(vec3(1.,.45,.27),vec3(1.),smoothstep(.0,.35,mu))*smoothstep(-.24,.12,mu)+vec3(.006,.009,.016);
    o=vec4(pow(1.-exp(-airMix(c,length(vW-uCam))*1.15),vec3(1./2.2)),veil*uProfile.y*.64);return;}
  float n=cloudN(q)+(vnoise(q*11.+3.)-.5)*.09+(bl-.5)*.07+(vnoise(q*29.+5.)-.5)*.05+(abs(vnoise(q*61.+8.)*2.-1.)-.5)*.03,m=.78-.5*uCloud.x+(.26-.12*uProfile.x+.12*vnoise(q*1.7+7.))*uLay*uLay,a=smoothstep(m-.03,m+.05,n);if(a<.01)discard; // finer billows, a varied height to each heap's top, and an edge a little soft inward: heaps, not smears
  float mu=dot(up,uSunDir),day=smoothstep(-.1,.15,mu),dist=length(vW-uCam);vec3 tint=mix(vec3(1.,.5,.28),vec3(1.),smoothstep(0.,.35,mu));
  float body=mix(1.,mix(1.,.42,uInside),a*a)*mix(.45,1.,uLay)*(.8+.4*vnoise(q*23.+1.)); // from under, a thick cloud is grey; its top is the brightest of it
  // Seen from over them, the clouds have form: where a cloud thickens toward the sun, this side of it is in its own shade
  // (the lee of each heap darker, more so with the sun low); where it thins toward the sun, its thin edge is lit through.
  vec3 sT=uSunDir-up*mu;float sl=length(sT);
  if(uInside<.5&&sl>.02){float n2=cloudN(cloudQ(up*uCloud.y+sT/sl*(.3/uCloud.w))),lee=clamp((n2-n)*5.,-1.,1.),low=1.-smoothstep(.15,.7,mu);
    body*=1.-max(lee,0.)*(.3+.35*low)*a;body+=max(-lee,0.)*(1.-a)*.6*day;}
  float rim=pow(max(0.,dot(normalize(vW-uCam),uSunDir)),14.)*(1.-smoothstep(.0,.16,n-m));
  float density=smoothstep(.0,.24,n-m)*(1.-uLay*.78);
  vec3 shade=mix(uCldT,uCldShade,density);
  vec3 c=.93*shade*(tint*day*(1.6*body+.92*rim)+vec3(.16,.22,.32)*1.3*day)
        +vec3(.004,.006,.012)*(.32+.38*body);
  o=vec4(pow(1.-exp(-airMix(c,dist)*1.15),vec3(1./2.2)),a*.8*smoothstep(8.,60.,dist));}`;
  // Rain and snow: drawn over the picture, falling toward the ground wherever that is on the screen.
  const FALL_FS = `#version 300 es
precision highp float;in vec2 vP;uniform vec4 uFall;uniform vec3 uKind;out vec4 o; // uFall: down on the screen (x, y), how much of the fall is across the view, the time. uKind: 1 rain / 2 snow, how hard, the picture's width / height
float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec2 p=vec2(vP.x*uKind.z,vP.y),dn=uFall.xy,q=vec2(dot(p,vec2(-dn.y,dn.x)),-dot(p,dn));float a=0.;
  if(uKind.x<1.5){for(int i=0;i<3;i++){float fi=float(i),s=14.+9.*fi;vec2 g=vec2(q.x*s,q.y*s*.11+uFall.w*(2.6+fi*.7)+fi*7.3),c=floor(g),f=fract(g);
      a+=step(.45,h1(c+fi*17.))*(1.-smoothstep(0.,.045,abs(f.x-.2-.6*h1(c.yx+3.))))*smoothstep(0.,.25,f.y)*(1.-smoothstep(.55,1.,f.y))*(.5-.12*fi);}
    o=vec4(.78,.82,.88,a*uKind.y*uFall.z);}
  else{for(int i=0;i<4;i++){float fi=float(i),s=7.+6.*fi;vec2 g=vec2(q.x*s+sin(q.y*3.+uFall.w*.7+fi)*.35,q.y*s+uFall.w*(.35+.12*fi)*s*.35+fi*5.1),c=floor(g),f=fract(g)-.5,off=vec2(h1(c+fi*13.),h1(c.yx+fi*29.))-.5;
      a+=step(.35,h1(c+9.1))*(1.-smoothstep(.02,.1-.012*fi,length(f-off*.6)))*(.75-.1*fi);}
    o=vec4(.95,.95,.95,a*uKind.y);}}`;
  // Grass: blades made in the vertex shader, a clump of them for each instance, as the explorer's painted grass is
  // (grass.js, whose kinds of grass these are). An instance is a clump's foot on the ground, its kind, how thick the grass
  // is there, the ground's slope and how dry it is; everything else — each blade's root, height, lean, curl, colour, seed
  // heads, the wind — comes from a hash of the instance's number.
  const GRASS_VS = `#version 300 es
precision highp float;precision highp int;
${NOISE}${CLOUD}
layout(location=0) in vec3 aBlade;layout(location=1) in vec4 iPos;layout(location=2) in vec3 iSl; // aBlade: which blade of the clump, how far up it 0..1, which side
uniform mat4 uVP;uniform mat3 uB;uniform vec3 uOff,uCam,uSunDir;uniform float uTime,uSeed;uniform vec2 uWx;
uniform vec4 uRing; // fade in from x to y, fade out from z to w (m); y <= 0: no fade in
uniform vec4 uLod;  // blades in the clump, widening, which ring, metres to a pixel at 1 m
uniform vec4 uTP[49];
out vec3 vRel,vNorm,vCol;out float vAO,vSh;
vec3 alien(vec3 b,float h){if(h<.5)return b;vec3 c=h<1.5?vec3(.62,.11,.13):h<2.5?vec3(.47,.24,.66):h<3.5?vec3(.1,.44,.52):vec3(.8,.58,.14);return mix(b,c*(dot(b,vec3(.3,.59,.11))/dot(c,vec3(.3,.59,.11))),.86);} // the colours of strange country (the hue of planet.js)
uint hsh(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float h1(uint s){return float(hsh(s)&0xffffffu)/16777215.;}
void main(){vRel=vec3(0.);vNorm=vec3(0.,1.,0.);vCol=vec3(0.);vAO=1.;vSh=1.;
  vec3 base=iPos.xyz+uOff,wp=uCam+base;float d=length(base),dens=fract(iPos.w)/.99;int ty=clamp(int(iPos.w),0,6);float hq=floor(iSl.z*.5),dryv=iSl.z-2.*hq;
  uint cs=hsh(uint(gl_InstanceID)*2654435761u^uint(uSeed)*40503u^(uint(uLod.z)+1u)*83492791u);
  float keep=(uRing.y>0.?smoothstep(uRing.x,uRing.y,d):1.)*(1.-smoothstep(uRing.z,uRing.w,d));
  vec4 P0=uTP[ty*7],P1=uTP[ty*7+1],P2=uTP[ty*7+2];float nact=max(1.,floor(uLod.x*P0.w+.5)),hfade=1.-smoothstep(P2.w*.7,P2.w,d);
  if(h1(cs+2u)>=keep||aBlade.x>=nact||hfade<=.01){gl_Position=vec4(2.,2.,2.,1.);return;}
  uint bs=hsh(cs^(uint(aBlade.x)+7u)*2654435761u);
  float b0=h1(bs),b1=h1(bs+1u),b2=h1(bs+2u),b3=h1(bs+3u),b4=h1(bs+4u),b5=h1(bs+5u),b6=h1(bs+6u),b7=h1(bs+7u);
  float ra=b0*6.2832,rr=sqrt(b1)*uLod.y*.17;vec2 root=vec2(cos(ra),sin(ra))*rr;vec3 rw=wp+uB[0]*root.x+uB[2]*root.y;
  float patchN=vnoise(rw*.09),fine=vnoise(rw*.7),t=aBlade.y,snow=ty>4?0.:uWx.y;bool sub=ty>4;
  bool head=b3>1.-P2.z&&uLod.z<1.5,flw=!sub&&!head&&uLod.z<1.5&&h1(bs+9u)<.01,dry=b4>1.-min(.95,P2.y*(1.+2.5*dryv));
  float H=mix(P0.x,P0.y,b2*.65+.35*patchN)*mix(.8,1.1,fine)*(.6+.4*min(1.,dens))*hfade*(head?1.12:1.)*(1.-.3*snow);if(ty==6)H=max(P0.x,P0.y*dryv)*mix(.6,1.,b2)*hfade;if(flw)H*=.5; // a flower: a short stem in the grass, its head smallif(sub)dryv=0.;
  float lean=mix(P1.x,P1.y,b5)+.5*snow,curl=mix(P1.z,P1.w,b6);if(head||flw){lean*=.35;curl*=.25;}
  float az=b7*6.2832;vec2 dir=vec2(cos(az),sin(az)),side=vec2(-dir.y,dir.x);
  vec2 hv=vec2(0.);float th=lean;for(int s=0;s<6;s++){float m=(float(s)+.5)/6.*t;th=lean+curl*m*m;hv+=vec2(sin(th),cos(th))*t/6.;}hv*=H;
  // wind: gusts, waves running across the field, each blade's own flutter; stiffer kinds move less
  vec2 wd=vec2(.8,.6);float ph=dot(rw,vec3(.31,.17,.23)),gust=.62+.38*sin(uTime*.31+ph*.06),wave=.5+.5*sin(ph*1.2-uTime*1.7+fine*1.3),fl=sin(uTime*3.1+b0*40.)*.25;
  vec2 wv=wd*(gust*(.35+.65*wave)+fl)*t*t*H*.3/P2.x;
  float w0=P0.z,w=head?(t<.74?w0*.35:t<.99?w0*1.9:0.):flw?(t<.74?w0*.4:t<.99?w0*3.2:0.):(t<.99?w0*(1.-.8*pow(t,1.5)):0.);w=w>0.?max(w*uLod.y,d*uLod.w*.6*(1.-.6*t)):0.;
  vec3 tang=normalize(vec3(dir.x*sin(th),cos(th),dir.y*sin(th)));
  vec3 sideV=vec3(side.x,0.,side.y);
  float roll=(b3-.5)*1.64*t;
  sideV=cos(roll)*sideV+sin(roll)*cross(tang,sideV);vec2 ho=dir*hv.x+wv,fo=root+ho;
  vec3 p=vec3(fo.x,dot(iSl.xy,root)-.02+hv.y-.5*dot(wv,wv)/max(hv.y,.02),fo.y)+sideV*w*aBlade.z;
  vNorm=uB*normalize(cross(sideV,tang)+.28*sideV*aBlade.z);
  vec3 cb=uTP[ty*7+3].rgb,ct=uTP[ty*7+4].rgb,cd=uTP[ty*7+5].rgb,chd=uTP[ty*7+6].rgb;
  vec3 col=mix(cb,ct,pow(t,.8))*(.76+.48*b6)*mix(.88,1.12,patchN)*mix(1.,1.18,smoothstep(.6,1.,t));col=mix(col,col*vec3(1.25,1.1,.62),smoothstep(.45,.85,vnoise(rw*.021+7.7))*.55); // lighter tips; patches gone goldencol=mix(col,col*vec3(1.12,1.04,.78),smoothstep(.55,.95,vnoise(rw*.05+3.1))*.5);
  if(dry)col=mix(col,cd*(.85+.3*b5),.35+.6*t);if(dryv>0.&&ty!=0)col=mix(col,cd*(.8+.3*b5),min(1.,dryv)*(.3+.6*t));col=alien(col,hq);
  if(head&&t>.7)col=chd*(.8+.4*b5);if(flw&&t>.85)col=b5<.4?vec3(.95,.92,.82):b5<.7?vec3(.95,.78,.22):b5<.88?vec3(.62,.46,.85):vec3(.9,.36,.3); // a few flowerscol=mix(col,vec3(.9,.92,.95),snow*smoothstep(.25,.9,t)*.75);
  vCol=col;vAO=uLod.z>.5?mix(.55,.95,smoothstep(0.,.9,t)):mix(mix(.42,.55,1.-min(1.,dens)),1.,smoothstep(0.,.9,t));
  vRel=base+uB*p;vSh=cloudShade(wp,uSunDir);gl_Position=uVP*vec4(vRel,1.);}`;
  const GRASS_FS = `#version 300 es
precision highp float;
${AIRP}
in vec3 vRel,vNorm,vCol;in float vAO,vSh;uniform vec3 uSunDir,uSunCol,uUpDir;out vec4 o;
${SHADOW}
void main(){vec3 V=normalize(-vRel),n=normalize(vNorm);if(dot(n,V)<0.)n=-n;n=normalize(n+uUpDir*.8);
  float diff=clamp((dot(n,uSunDir)+.45)/1.45,0.,1.),day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.);vec3 sun=uSunCol*vSh*shadowAt(vRel,uUpDir).x,lin=pow(vCol,vec3(2.2))*vAO;
  vec3 c=lin*(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012)+sun*diff*2.6+uSunCol*vSh*max(dot(uUpDir,uSunDir),0.)*vec3(.11,.12,.08)); // and the light off the sunlit grass round about
  c+=lin*sun*vec3(1.05,1.,.5)*(pow(max(dot(-V,uSunDir),0.),3.)*1.2+(dot(vNorm,V)*dot(vNorm,uSunDir)<0.?abs(dot(normalize(vNorm),uSunDir)):0.)*.3); // light through the blades (the sun on the far side of the blade)
  c+=sun*pow(max(dot(reflect(-V,n),uSunDir),0.),16.)*.06*vAO; // and its sheen off them
  o=vec4(pow(1.-exp(-airMix(c,length(vRel))*1.15),vec3(1./2.2)),1.);}`;
  /* The stones (STONES, below): rockgen.js's meshes, each copy placed by its own three axes (turned, tilted to the
   * ground, sized); surfaced with the ground's own photographs of rock (the broken ones with the cliffs' rock face, the
   * worn ones with the stony ground's), mossed on top, wet and green with algae below the water beside them. */
  const ROCK_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aAO;
layout(location=3) in vec4 iPos;layout(location=4) in vec3 iX;layout(location=5) in vec3 iY;layout(location=6) in vec3 iZ;layout(location=7) in vec4 iM; // iPos: where (from the tile's middle), and the photograph (its whole part) and the stone's shade (its fraction); iM: wet, algae, moss, the water's level (m above the stone's foot; under -50: none)
uniform mat4 uVP;uniform vec3 uOff,uCam,uSunDir;uniform vec2 uFade;
out vec3 vRel,vN,vW,vUp;out vec4 vM;out float vAO,vH,vSh,vTint;flat out float vLay;
void main(){vec3 base=iPos.xyz+uOff;float k=1.-smoothstep(uFade.x,uFade.y,length(base));vec3 p=aP;p.y-=(1.-k)*(iPos.w>=8.&&iPos.w<9.?.065:1.7); // toward the edge of their ring they sink away
  vec3 off=iX*p.x+iY*p.y+iZ*p.z;vRel=base+off;vN=normalize(normalize(iX)*aN.x+normalize(iY)*aN.y+normalize(iZ)*aN.z);vW=off+fract(iPos.xyz/97.)*97.;vUp=normalize(uCam+base);
  vM=iM;vAO=aAO;vH=p.y*length(iY);vLay=floor(iPos.w);vTint=.82+.36*fract(iPos.w);vSh=cloudShade(uCam+base,uSunDir);gl_Position=uVP*vec4(vRel,1.);}`;
  const ROCK_FS = `#version 300 es
precision highp float;
${AIRP}${NOISE}
in vec3 vRel,vN,vW,vUp;in vec4 vM;in float vAO,vH,vSh,vTint;flat in float vLay;uniform highp sampler2DArray uGT;uniform vec3 uGAvg[10];uniform vec4 uGM[10];uniform float uTexOn;uniform vec3 uSunDir,uSunCol;uniform vec2 uWx;out vec4 o;
${SHADOW}
${OzoneRockGen.finishGLSL('vnoise')}
void main(){vec3 n=normalize(vN),up=vUp,V=normalize(-vRel);int L=int(vLay+.5);float fl=float(L),s=uGM[L].x;vec3 bw=pow(abs(n),vec3(4.));bw/=bw.x+bw.y+bw.z;
  vec3 alb=uTexOn>.5?texture(uGT,vec3(vW.yz*s,fl)).rgb*bw.x+texture(uGT,vec3(vW.xz*s,fl)).rgb*bw.y+texture(uGT,vec3(vW.xy*s,fl)).rgb*bw.z:uGAvg[L];alb*=vTint;
  float top=smoothstep(.5,.85,dot(n,up)),wl=vM.w,wetK=vM.x*(wl>-50.?1.-smoothstep(wl-.02,wl+.76,vH+.18*(vnoise(vW*3.)-.5)):1.-smoothstep(0.,.45,vH)),alg=wl>-50.?vM.y*(1.-smoothstep(wl-.25,wl+.03,vH)):0.;
  alb=stoneFinish(alb,vW,wl>-50.&&vM.y>.5?vH-wl:100.,wetK);
  if(vM.z<0.){float wm=-vM.z;alb=mix(alb,alb*vec3(1.28,1.,.68)+vec3(.05,.03,0.),wm*.75); // dry country's rock: weathered warm
    alb=mix(alb,alb*vec3(.5,.36,.28),wm*smoothstep(.35,.9,dot(n,up))*smoothstep(.4,.7,vnoise(vW*1.3)+.3*vnoise(vW*5.))*.7);} // and the dark varnish on its tops, in patches
  float mz=vM.z>1.5?0.:max(vM.z,0.),sw=vM.z>1.5?vM.z-2.:0.;
  alb=mix(alb,vec3(.07,.1,.04),mz*top*(1.-wetK)*smoothstep(.35,.65,vnoise(vW*1.7)+.25*vnoise(vW*7.)-.1)*.85); // moss in patches on its top
  alb=mix(alb,vec3(.05,.065,.03),alg*.75);alb*=mix(1.,.5,wetK); // algae under the water; wet stone darker
  alb=mix(alb,vec3(.8,.82,.86),uWx.y*top*.85); // snow
  if(sw>0.){float cap=smoothstep(.15,.55,dot(n,up)+.3*(vnoise(vW*2.3)-.5)),col=smoothstep(.35,.05,vH+.15*(vnoise(vW*3.1+4.)-.5)); // snow country: a cap of snow on its top, and the snow drifted up round its foot
    alb=mix(alb,vec3(.84,.87,.91)*(.94+.1*vnoise(vW*6.)),sw*max(cap*.95,col));}
  float day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.),diff=max(dot(n,uSunDir),0.);vec3 sun=uSunCol*vSh*shadowAt(vRel,n).x;
  vec3 c=alb*vAO*(vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.6+.4*dot(n,up))+vec3(.004,.006,.012)+sun*diff*2.6+uSunCol*vSh*max(dot(up,uSunDir),0.)*(.5-.5*dot(n,up))*vec3(.27,.26,.2));
  c+=sun*diff*pow(max(dot(reflect(-V,n),uSunDir),0.),40.)*(.03+.5*wetK); // the sun's glint, mostly off wet stone
  o=vec4(pow(1.-exp(-airMix(c,length(vRel))*1.15),vec3(1./2.2)),1.);}`;
  // The walking figure (figure.js reads and poses it; its vertices arrive here already moved by its joints).
  const FIG_VS = `#version 300 es
precision highp float;
${NOISE}${CLOUD}
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNorm;uniform mat4 uVP;uniform mat3 uM;uniform vec3 uOff,uCam,uSunDir;out vec3 vN,vRel;out float vSh;
void main(){vRel=uOff+uM*aPos;vN=uM*aNorm;vSh=cloudShade(uCam+uOff,uSunDir);gl_Position=uVP*vec4(vRel,1.);}`;
  const FIG_FS = `#version 300 es
precision highp float;
uniform vec4 uColor,uMat;uniform vec3 uSunDir,uSunCol,uUpDir,uAirExt,uAirCol;uniform vec2 uWx;in vec3 vN,vRel;in float vSh;out vec4 o;
${SHADOW}
void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 V=normalize(-vRel);float day=clamp(dot(uSunCol,vec3(.3,.5,.2))*1.4,0.,1.),diff=max(dot(n,uSunDir),0.);vec3 sun=uSunCol*vSh*shadowAt(vRel,n).x,lin=pow(uColor.rgb,vec3(2.2))*mix(1.,.6,uWx.x);
  vec3 amb=vec3(.16,.22,.32)*day*mix(1.12,1.,vSh)*(.55+.45*dot(n,uUpDir))+vec3(.004,.006,.012);
  amb+=uSunCol*vSh*max(dot(uUpDir,uSunDir),0.)*(.5-.5*dot(n,uUpDir))*vec3(.27,.26,.2);
  vec3 c=lin*(amb+sun*diff*2.6),T=exp(-uAirExt*length(vRel));
  vec3 R=reflect(-V,n);
  float spec=clamp(dot(R,uSunDir),0.,1.),gloss=smoothstep(8.,125.,uMat.y);
  if(uMat.z>0.){
    // Local up follows the globe. Blend the horizon over a wider angle on rough surfaces.
    float y=dot(R,uUpDir),blur=mix(.32,.035,gloss);
    vec3 sky=mix(uAirCol,vec3(.12,.29,.58)*day,sqrt(clamp(y,0.,1.)));
    vec3 ground=vec3(.09,.082,.067)*day*(1.-.65*abs(y));
    float edge=pow(1.-clamp(dot(n,V),0.,1.),5.);
    c=mix(c,mix(ground,sky,smoothstep(-blur,blur,y)),mix(.24*uMat.z,min(.94,uMat.z+.38*gloss),edge));
  }
  c+=sun*uMat.x*(.82*pow(spec,max(uMat.y*2.,1.))+.1*pow(spec,max(uMat.y*.25,1.)))*smoothstep(0.,.14,diff);
  c+=lin*uMat.w*2.;
  o=vec4(pow(1.-exp(-(c*T+uAirCol*(1.-T))*1.15),vec3(1./2.2)),1.);}`;
  // The rock formations' shader: the figure's, with each vertex's own colour (lithos.js bakes the rock's colours, linear).
  const GEO_VS = FIG_VS.replace('layout(location=1) in vec3 aNorm;', 'layout(location=1) in vec3 aNorm;layout(location=2) in vec4 aCol;out vec3 vCol;').replace('void main(){', 'void main(){vCol=aCol.rgb;');
  // Toned to the globe's ground: LITHOS's palette is a studio's (bright, saturated); the weathered bedrock the planet's own
  // ground shows is darker and greyer, so a formation is drawn a little desaturated and at about the ground's albedo.
  const GEO_FS = FIG_FS.replace('in vec3 vN,vRel;', 'in vec3 vN,vRel;in vec3 vCol;').replace('lin=pow(uColor.rgb,vec3(2.2))', 'lin=mix(vec3(dot(vCol,vec3(.3,.59,.11))),vCol,.75)*.65');
  const LINE_VS = `#version 300 es
precision highp float;layout(location=0) in vec3 aP;uniform mat4 uVP;uniform vec3 uOff;void main(){gl_Position=uVP*vec4(aP+uOff,1.);gl_Position.z-=4e-4*gl_Position.w;}`;
  const LINE_FS = `#version 300 es
precision highp float;uniform vec4 uCol;out vec4 o;void main(){o=uCol;}`;

  function program(vs, fs) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    if (fs.indexOf('vec3(.004,.006,.012)') >= 0) fs = fs.replace(/vec3\(\.004,\.006,\.012\)/g, 'uNightA').replace('precision highp float;', 'precision highp float;uniform vec3 uNightA;'); // the light that is left at night, with the Night light added (set each frame)
    if (fs.indexOf('vec3(.16,.22,.32)') >= 0) fs = fs.replace(/vec3\(\.16,\.22,\.32\)/g, 'uAmbC').replace('precision highp float;', 'precision highp float;uniform vec3 uAmbC;'); // the sky's light, coloured by the atmosphere (set each frame)
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }

  /* ------------------------------------------------------------------------------------------------- the picture
   * As in the explorer (post.js): the scene is drawn into an off-screen half-float target (multisampled), and a few
   * full-screen passes make the picture from it. The shaders still end in their own soft tone curve; the composite undoes
   * it exactly (each colour back to the light that made it), so nothing is lost, then: ambient occlusion from the depth
   * near the eye (creases, the foot of a stem, the ground under a crown), bloom from what is brighter than white (the sun,
   * its glint on water), the atmosphere's exposure, the filmic curve (eased toward the old one in the shade, so shadow is
   * not crushed), a vignette and a dither. Where the browser cannot draw to such a target, the scene goes straight to the
   * canvas as before. The panel's "Filmic light" turns it off. */
  const PO = { on: lsGet('ozone.planetPost') !== '0', ok: null, w: 0, h: 0, ms: null, res: null, mips: [], ao: null, prog: null, exposure: 1 };
  function postInit() {
    if (PO.ok !== null) return PO.ok; PO.ok = false; if (!gl.getExtension('EXT_color_buffer_float')) return false; gl.getExtension('EXT_color_buffer_half_float');
    const V = `#version 300 es
out vec2 vUV;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}`, H = `#version 300 es
precision highp float;in vec2 vUV;out vec4 frag;
vec3 dec(vec3 x){x=clamp(x,0.,.9993);return -log(1.-pow(x,vec3(2.2)))/1.15;}
`, D = `uniform highp sampler2D uDepth;uniform vec4 uProj;float viewZ(float d){return uProj.w/(d*2.-1.+uProj.z);}
vec3 viewPos(vec2 uv){float z=viewZ(texture(uDepth,uv).r);return vec3((uv*2.-1.)/uProj.xy*z,-z);}
`;
    const AO = H + D + `uniform vec2 uPx;uniform float uRadius,uFar;float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){float d=texture(uDepth,vUV).r;if(d>=.999999){frag=vec4(1.);return;}vec3 p=viewPos(vUV);float z=-p.z;if(z>uFar){frag=vec4(1.,1.,0.,1.);return;}
 vec3 l=viewPos(vUV-vec2(uPx.x,0.)),r=viewPos(vUV+vec2(uPx.x,0.)),b=viewPos(vUV-vec2(0.,uPx.y)),t=viewPos(vUV+vec2(0.,uPx.y));
 vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l,dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b;vec3 n=normalize(cross(dx,dy));
 float rad=clamp(uRadius*uProj.y*.5/z,2.*uPx.y,.12),a0=ign(gl_FragCoord.xy)*6.2831853,sum=0.;
 for(int i=0;i<10;i++){float k=(float(i)+.5)/10.,a=a0+k*16.336;vec2 o=vec2(cos(a),sin(a))*rad*sqrt(k);o.x*=uProj.x/uProj.y;vec3 v=viewPos(vUV+o)-p;float vv=dot(v,v),len=sqrt(vv)+1e-4;
  sum+=max(dot(v,n)/len-.22,0.)*max(1.-vv/(uRadius*uRadius*1.6),0.);}
 frag=vec4(mix(clamp(1.-sum*.24,0.,1.),1.,smoothstep(uFar*.55,uFar,z)),z/uFar,0.,1.);}`;
    const AOB = H + `uniform sampler2D uTex;uniform vec2 uPx;void main(){vec2 c=texture(uTex,vUV).rg;float s=0.,w=0.;
 for(int j=-2;j<2;j++)for(int i=-2;i<2;i++){vec2 q=texture(uTex,vUV+(vec2(float(i),float(j))+.5)*uPx).rg;float k=1./(1.+abs(q.g-c.g)*900.);s+=q.r*k;w+=k;}frag=vec4(s/w,c.g,0.,1.);}`;
    const PRE = H + `uniform sampler2D uTex;uniform vec2 uPx;vec3 bright(vec2 uv){vec3 c=min(dec(texture(uTex,uv).rgb),vec3(6.));float m=max(c.r,max(c.g,c.b)),k=clamp((m-1.4)/1.2,0.,1.);return c*k*k*max(m-1.4,0.)/max(m,1e-4);}
void main(){vec2 o=uPx*.5;vec3 s=vec3(0.);float w=0.;for(int i=0;i<4;i++){vec3 c=bright(vUV+vec2(i==0||i==2?-o.x:o.x,i<2?-o.y:o.y));float k=1./(1.+max(c.r,max(c.g,c.b)));s+=c*k;w+=k;}frag=vec4(s/w,1.);}`;
    const DOWN = H + `uniform sampler2D uTex;uniform vec2 uPx;vec3 T(vec2 o){return texture(uTex,vUV+uPx*o).rgb;}
void main(){frag=vec4(T(vec2(0))*.125+(T(vec2(-2,-2))+T(vec2(2,-2))+T(vec2(-2,2))+T(vec2(2,2)))*.03125+(T(vec2(0,-2))+T(vec2(-2,0))+T(vec2(2,0))+T(vec2(0,2)))*.0625+(T(vec2(-1,-1))+T(vec2(1,-1))+T(vec2(-1,1))+T(vec2(1,1)))*.125,1.);}`;
    const UP = H + `uniform sampler2D uTex;uniform vec2 uPx;vec3 T(vec2 o){return texture(uTex,vUV+uPx*o).rgb;}
void main(){frag=vec4((T(vec2(0))*4.+(T(vec2(1,0))+T(vec2(-1,0))+T(vec2(0,1))+T(vec2(0,-1)))*2.+T(vec2(1,1))+T(vec2(-1,-1))+T(vec2(1,-1))+T(vec2(-1,1)))/16.,1.);}`;
    const OUT = H + `uniform sampler2D uTex,uBloom,uAO;uniform float uExposure,uBloomK,uAOK,uVignette;uniform vec3 uGrade;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){vec3 c=dec(texture(uTex,vUV).rgb);if(uAOK>0.)c*=mix(1.,texture(uAO,vUV).r,uAOK);c+=texture(uBloom,vUV).rgb*uBloomK;c*=uExposure*uGrade;
 vec3 old=1.-exp(-c*1.15),fil=aces(c*.75);float l=dot(old,vec3(.2126,.7152,.0722));c=mix(old,fil,.4+.6*smoothstep(0.,.3,l));c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.12),0.);
 vec2 q=vUV-.5;c*=1.-uVignette*smoothstep(.25,.95,dot(q,q)*2.);c=pow(clamp(c,0.,1.),vec3(1./2.2))+(ign(gl_FragCoord.xy)-.5)/255.;frag=vec4(c,1.);}`;
    try { PO.prog = { ao: program(V, AO), aob: program(V, AOB), pre: program(V, PRE), down: program(V, DOWN), up: program(V, UP), out: program(V, OUT) }; } catch (e) { console.warn('[planet] the picture passes did not compile: ' + e.message); return false; }
    PO.samples = Math.min(matchMedia('(pointer:coarse)').matches ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES) || 0); if (PO.samples < 2) return false; PO.ok = true; return true;
  }
  function postBuild(w, h) {
    const kill = (t) => { if (!t) return; if (t.fbo) gl.deleteFramebuffer(t.fbo); if (t.tex) gl.deleteTexture(t.tex); if (t.depth) gl.deleteTexture(t.depth); if (t.rbc) gl.deleteRenderbuffer(t.rbc); if (t.rbd) gl.deleteRenderbuffer(t.rbd); };
    kill(PO.ms); kill(PO.res); PO.mips.forEach(kill); if (PO.ao) { kill(PO.ao.a); kill(PO.ao.b); } PO.ms = PO.res = PO.ao = null; PO.mips = []; PO.w = w; PO.h = h; let good = true;
    const done = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE, tex = (tw, th, internal, filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, internal, tw, th);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    const target = (tw, th, internal) => { const t = tex(tw, th, internal, gl.LINEAR), fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); good = good && done(); return { tex: t, fbo, w: tw, h: th }; };
    const ms = { fbo: gl.createFramebuffer(), rbc: gl.createRenderbuffer(), rbd: gl.createRenderbuffer() };
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.rbc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, PO.samples, gl.RGBA16F, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, ms.rbd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, PO.samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.rbc); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.rbd); good = good && done(); PO.ms = ms;
    const res = target(w, h, gl.RGBA16F); res.depth = tex(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, res.depth, 0); good = good && done(); PO.res = res;
    let bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1); for (let i = 0; i < 6 && (i < 2 || Math.min(bw, bh) >= 24); i++) { PO.mips.push(target(bw, bh, gl.RGBA16F)); bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); }
    PO.ao = { a: target(Math.max(1, w >> 1), Math.max(1, h >> 1), gl.RG8), b: target(Math.max(1, w >> 1), Math.max(1, h >> 1), gl.RG8) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
    if (!good) { console.warn('[planet] the picture\'s targets could not be made; drawing straight to the canvas'); PO.ok = false; } return good;
  }
  /** Before the scene: draw it into the off-screen target. False: to the canvas, as before. */
  function postBegin() { PO.active = false; if (!PO.on || !postInit()) return false; const w = cv.width, h = cv.height; if ((w !== PO.w || h !== PO.h || !PO.ms) && !postBuild(w, h)) return false; gl.bindFramebuffer(gl.FRAMEBUFFER, PO.ms.fbo); PO.active = true; return true; }
  /** After it: the picture, on the canvas. Pm: the frame's projection; aoOn: near the ground (occlusion is for what is near). */
  function postEnd(Pm, aoOn, grade, exposure) {
    if (!PO.active) return; PO.active = false; const w = PO.w, h = PO.h, P = PO.prog, M = PO.mips, U = (p, n) => p.u[n];
    const pass = (p, t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : w, t ? t.h : h); gl.useProgram(p.p); }, bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }, tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(G.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, PO.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, PO.res.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    if (aoOn) { pass(P.ao, PO.ao.a); bind(0, PO.res.depth); gl.uniform1i(U(P.ao, 'uDepth'), 0); gl.uniform4f(U(P.ao, 'uProj'), Pm[0], Pm[5], Pm[10], Pm[14]); gl.uniform2f(U(P.ao, 'uPx'), 1 / w, 1 / h); gl.uniform1f(U(P.ao, 'uRadius'), 0.9); gl.uniform1f(U(P.ao, 'uFar'), 160); tri();
      pass(P.aob, PO.ao.b); bind(0, PO.ao.a.tex); gl.uniform1i(U(P.aob, 'uTex'), 0); gl.uniform2f(U(P.aob, 'uPx'), 1 / PO.ao.a.w, 1 / PO.ao.a.h); tri(); }
    pass(P.pre, M[0]); bind(0, PO.res.tex); gl.uniform1i(U(P.pre, 'uTex'), 0); gl.uniform2f(U(P.pre, 'uPx'), 1 / w, 1 / h); tri();
    for (let i = 1; i < M.length; i++) { pass(P.down, M[i]); bind(0, M[i - 1].tex); gl.uniform1i(U(P.down, 'uTex'), 0); gl.uniform2f(U(P.down, 'uPx'), 1 / M[i - 1].w, 1 / M[i - 1].h); tri(); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = M.length - 2; i >= 0; i--) { pass(P.up, M[i]); bind(0, M[i + 1].tex); gl.uniform1i(U(P.up, 'uTex'), 0); gl.uniform2f(U(P.up, 'uPx'), 1 / M[i + 1].w, 1 / M[i + 1].h); tri(); } gl.disable(gl.BLEND);
    pass(P.out, null); bind(0, PO.res.tex); bind(1, M[0].tex); bind(2, aoOn ? PO.ao.b.tex : PO.res.tex); gl.uniform1i(U(P.out, 'uTex'), 0); gl.uniform1i(U(P.out, 'uBloom'), 1); gl.uniform1i(U(P.out, 'uAO'), 2);
    gl.uniform1f(U(P.out, 'uExposure'), exposure); gl.uniform1f(U(P.out, 'uBloomK'), 0.35 / Math.max(1, M.length - 1) * 2.2); gl.uniform1f(U(P.out, 'uAOK'), aoOn ? 0.7 : 0); gl.uniform1f(U(P.out, 'uVignette'), 0.2); gl.uniform3fv(U(P.out, 'uGrade'), grade); tri();
    bind(2, null); bind(1, null); bind(0, null); gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST);
  }
  /* The four plant shapes, a metre tall: [x, y, z, nx, ny, nz, leaf]: a conifer, a broadleaf, a shrub and a column (a
   * saguaro, its stem and two arms). */
  function plantMeshes() {
    const ring = (out, y0, r0, y1, r1, n, leaf) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI, sl = (r0 - r1) / Math.max(1e-3, y1 - y0);
      const P = (ang, y, r) => [Math.cos(ang) * r, y, Math.sin(ang) * r], Nn = (ang) => { const l = Math.hypot(1, sl); return [Math.cos(ang) / l, sl / l, Math.sin(ang) / l]; };
      const q = [[a, y0, r0], [b, y0, r0], [b, y1, r1], [a, y0, r0], [b, y1, r1], [a, y1, r1]]; for (const [ang, y, r] of q) out.push(...P(ang, y, r), ...Nn(ang), leaf); } };
    const blob = (out, cy, rx, ry, seg, rows, y0) => { const r = (s) => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };
      const pt = (i, j) => { const th = (j / rows) * PI * (y0 ? 0.5 : 1), ph = (i % seg) / seg * 2 * PI, w = 0.84 + 0.32 * r((i % seg) * 7 + j * 13 + seg), n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; return [n[0] * rx * w, cy + n[1] * ry * w, n[2] * rx * w, ...n, 1]; };
      for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) out.push(...pt(i, j), ...pt(i + 1, j + 1), ...pt(i + 1, j), ...pt(i, j), ...pt(i, j + 1), ...pt(i + 1, j + 1)); };
    const con = []; ring(con, 0, 0.035, 0.3, 0.03, 5, 0); ring(con, 0.16, 0.27, 0.56, 0.04, 9, 1); ring(con, 0.4, 0.21, 0.8, 0.03, 9, 1); ring(con, 0.64, 0.14, 1, 0, 9, 1);
    const bro = []; ring(bro, 0, 0.032, 0.5, 0.022, 5, 0); blob(bro, 0.68, 0.34, 0.33, 10, 6, 0);
    const shr = []; blob(shr, 0.05, 0.62, 0.95, 6, 3, 1);
    // A straight piece between two points (a and b), radius r, n sides, open ends: a column's stem and arms.
    const seg = (out, a, b, r, n) => { const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], tl = Math.hypot(...t), T = t.map((v) => v / tl), e = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s1 = unit(cross(T, e)), s2 = cross(T, s1);
      const P = (c, ang) => { const d = [0, 1, 2].map((q) => s1[q] * Math.cos(ang) + s2[q] * Math.sin(ang)); return [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r, ...d, 1]; };
      for (let i = 0; i < n; i++) { const a0 = i / n * 2 * PI, a1 = (i + 1) / n * 2 * PI; out.push(...P(a, a0), ...P(b, a1), ...P(b, a0), ...P(a, a0), ...P(a, a1), ...P(b, a1)); } };
    const col = []; seg(col, [0, 0, 0], [0, 1, 0], 0.045, 7); for (const s of [1, -1]) { seg(col, [0, 0.42 + 0.06 * s, 0], [0.13 * s, 0.44 + 0.06 * s, 0.02 * s], 0.032, 5); seg(col, [0.13 * s, 0.42 + 0.06 * s, 0.02 * s], [0.13 * s, 0.72 + 0.08 * s, 0.02 * s], 0.032, 5); }
    return [con, bro, shr, col].map((a) => new Float32Array(a));
  }
  function initGL() {
    cv = $p('planetCanvas'); gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('this browser has no WebGL 2');
    G = { sky: program(SKY_VS, SKY_FS), ter: program(TER_VS, TER_FS), tree: program(TREE_VS, TREE_FS), treeSh: program(TREE_VS, TREESH_FS), plant: program(PLANT_VS, PLANT_FS), imp: program(IMP_VS, IMP_FS), cld: program(CLD_VS, CLD_FS), fall: program(SKY_VS, FALL_FS), grass: program(GRASS_VS, GRASS_FS), fig: program(FIG_VS, FIG_FS), line: program(LINE_VS, LINE_FS), shT: program(SHT_VS, SHT_FS), shP: program(PLANT_VS, SHP_FS), rock: program(ROCK_VS, ROCK_FS), rockD: program(ROCK_VS, SHT_FS), figD: program(FIG_VS, SHT_FS), geo: program(GEO_VS, GEO_FS) };
    for (const k in G) { const q = G[k]; if (q && q.u && q.u.uShT) { gl.useProgram(q.p); gl.uniform1i(q.u.uShT, 5); } } gl.useProgram(null); // the sun's shadows: always on unit 5, where nothing else is bound
    // A blank texture for the water's reflection lookups while there is no picture to reflect (units 6 and 7 are theirs).
    G.blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, G.blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.useProgram(G.ter.p); gl.uniform1i(G.ter.u.uScn, 6); gl.uniform1i(G.ter.u.uScnD, 7); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, G.blank); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, G.blank); gl.activeTexture(gl.TEXTURE0);
    G.empty = gl.createVertexArray(); G.quad = gl.createVertexArray(); gl.bindVertexArray(G.quad); const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null); G.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idx); const ix = PL.tileIndices(TILE_N); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); G.nIdx = ix.length;
    G.mesh = plantMeshes().map((m) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m, gl.STATIC_DRAW); return { b, n: m.length / 7 }; });
    const lines = () => { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return [vao, buf]; };
    [G.lineVao, G.lineBuf] = lines(); [G.ringVao, G.ringBuf] = lines();
    { const N = 40, v = new Float32Array(6 * (N + 1) * (N + 1) * 3), ix = new Uint16Array(6 * N * N * 6), d = [0, 0, 0]; let o = 0, k = 0; // the cloud shell: the six faces as directions
      for (let f = 0; f < 6; f++) { const b = f * (N + 1) * (N + 1); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { PL.faceDir(f, -1 + 2 * i / N, -1 + 2 * j / N, d); v[o++] = d[0]; v[o++] = d[1]; v[o++] = d[2]; }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = b + j * (N + 1) + i; ix[k++] = a; ix[k++] = a + 1; ix[k++] = a + N + 1; ix[k++] = a + 1; ix[k++] = a + N + 2; ix[k++] = a + N + 1; } }
      G.cldVao = gl.createVertexArray(); gl.bindVertexArray(G.cldVao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null); G.cldN = ix.length; }
    // The barks' photographs, as the explorer has them: colour, and height in the fourth channel. The two birches are painted (app.js).
    // After those seven, the baked tiles (VegAtlas.BARK_TILES, textures/bark/): a tile that cannot be read is a copy of its stand-in layer.
    { const TS = 512, L = ['bark_spruce', 'bark_maple', 'bark_dead', 0, 'bark_smooth', 'ground_rock', 1], VAB = typeof VegAtlas !== 'undefined' && VegAtlas.BARK_TILES ? VegAtlas : null, LN = L.length + (VAB ? VAB.BARK_TILES.length : 0), px = new Uint8Array(TS * TS * 4 * LN), cvs = document.createElement('canvas'); cvs.width = cvs.height = TS; const cx = cvs.getContext('2d', { willReadFrequently: true });
      const img = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }), pix = (im) => { cx.drawImage(im, 0, 0, TS, TS); return cx.getImageData(0, 0, TS, TS).data; };
      G.bark = gl.createTexture(); G.barkOn = false; gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.bark); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, TS, TS, LN);
      Promise.all(L.map((nm, l) => { const o = l * TS * TS * 4; if (typeof nm === 'number') { try { const f = nm ? paintYBirch : paintBirch; f(px.subarray(o, o + TS * TS * 4), TS); return true; } catch (e) { return false; } }
        return Promise.all([img('textures/' + nm + '.jpg'), img('textures/' + nm + '_h.jpg')]).then(([a, hh]) => { if (!a) return false; px.set(pix(a), o); if (hh) { const q = pix(hh); for (let k = 0; k < TS * TS; k++) px[o + k * 4 + 3] = q[k * 4]; } else for (let k = 0; k < TS * TS; k++) px[o + k * 4 + 3] = (px[o + k * 4] + px[o + k * 4 + 1] + px[o + k * 4 + 2]) / 3; return true; }); }))
        .then((ok) => (VAB ? VAB.loadBarkTiles((src) => img(src).then((im) => im || Promise.reject(new Error(src)))).catch(() => null) : Promise.resolve(null)).then((tiles) => {
          // a tile stands on its own picture, or on its stand-in layer's when that one was read
          if (VAB) { const own = VAB.fillBarkTiles(px, TS, cx, tiles); VAB.BARK_TILES.forEach((t, i) => { ok[t.layer] = own[i] || !!ok[t.fallback]; }); } return ok; }))
        .then((ok) => { G.barkHas = ok; gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.bark); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, TS, TS, LN, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT); sharp(gl.TEXTURE_2D_ARRAY); G.barkOn = ok.some(Boolean); if (FL.imp) { gl.deleteTexture(FL.imp.tex); gl.deleteTexture(FL.imp.texN); FL.imp = null; } })
        .catch((e) => console.warn('[planet] bark is drawn without its photographs: ' + (e.message || e))); }
    // The ground's materials (see the shader's THE GROUND'S MATERIALS): the seven of planet.js GROUNDS (less snow) and soil,
    // gravel and bedrock; one layer each of two texture arrays, drawn once all have come. Each photograph is made ready here:
    // its broad shading taken out (light baked in from one side would light every slope alike), its height taken from its
    // brightness, and from that its normals; roughness from the material and its height (hollows rougher).
    const TS = 512, names = [...PL.GROUNDS.slice(0, 7), 'mud', 'gravel', 'rockface'];
    G.gt = gl.createTexture(); G.gn = gl.createTexture(); G.gavg = new Float32Array(30).fill(0.2); G.texOn = 0; G.gm = new Float32Array(MATS.map((m) => m.slice(0, 4)).flat());
    for (const [t, fmt] of [[G.gt, gl.SRGB8_ALPHA8], [G.gn, gl.RGBA8]]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, fmt, TS, TS, names.length); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT); sharp(gl.TEXTURE_2D_ARRAY); }
    Promise.all(names.map((nm, i) => new Promise((res, rej) => { const im = new Image(); im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = TS; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, TS, TS); const px = g.getImageData(0, 0, TS, TS).data;
      const M = prepMaterial(px, TS, MATS[i]); for (let q = 0; q < 3; q++) G.gavg[i * 3 + q] = M.avg[q];
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.gt); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, M.albedo);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.gn); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, M.normal); res(); } catch (e) { rej(e); } }; im.onerror = () => rej(new Error('no picture of ' + nm)); im.src = 'textures/ground_' + nm + '.jpg'; })))
      .then(() => { for (const t of [G.gt, G.gn]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); sharp(gl.TEXTURE_2D_ARRAY); } G.texOn = 1; }).catch((e) => console.warn('[planet] the ground is drawn without its photographs: ' + (e.message || e)));
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); say('The graphics context was lost. Close the planet and open it again.', 'error'); });
  }
  /* The materials, in the order of the texture arrays: [1 / size of one repeat (m), normal strength, roughness, how bright
   * against its photograph, how much of its colour is kept]. Every size divides 409.6 m (see upload). Grass and gravel
   * small-grained, bedrock broad. The brightness brings each photograph to a plausible albedo (linear: grass about 0.18,
   * soil 0.06, weathered bedrock 0.13, gravel 0.13, sand 0.28, lichen 0.18: the gravel was shot pale, the lichen is reindeer
   * moss, white in the sun, and a whole hillside of either read as snow); the saturation keeps soil and lichen from going
   * orange or mint once brightened. */
  const MATS = [[1 / 1.6, 1.0, 0.85, 0.8, 0.9], [1 / 2.56, 1.2, 0.9, 0.62, 0.85], [1 / 2.048, 1.5, 0.8, 0.95, 0.85], [1 / 2.048, 1.2, 0.85, 0.85, 0.85], [1 / 3.2, 2.2, 0.7, 1.0, 0.8], [1 / 3.2, 0.8, 0.9, 0.95, 0.85], [1 / 2.56, 1.0, 0.9, 0.45, 0.6],
    [1 / 2.56, 1.4, 0.75, 2.2, 0.55], [1 / 1.6, 2.6, 0.65, 0.42, 0.8], [1 / 5.12, 2.8, 0.6, 0.85, 0.85]];
  /** One material's photograph made ready: { albedo (sRGB bytes, height in alpha), normal (normal xy, roughness, occlusion;
   *  linear bytes), avg (its mean colour, linear) }. All filters wrap round, as the texture does. */
  function prepMaterial(px, TS, mat) {
    const N = TS * TS, lum = new Float32Array(N), lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, enc = (v) => { v = Math.max(0, Math.min(1, v)); return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255); };
    const LUT = new Float32Array(256); for (let k = 0; k < 256; k++) LUT[k] = lin(k); for (let k = 0; k < N; k++) lum[k] = LUT[px[k * 4]] * 0.2126 + LUT[px[k * 4 + 1]] * 0.7152 + LUT[px[k * 4 + 2]] * 0.0722;
    // A box blur of radius r over a wrapped image (rows, then columns), by running sums.
    const blur = (src, r) => { const t = new Float32Array(N), o = new Float32Array(N), w = 2 * r + 1;
      for (let y = 0; y < TS; y++) { let a = 0; for (let x = -r; x <= r; x++) a += src[y * TS + ((x + TS) % TS)]; for (let x = 0; x < TS; x++) { t[y * TS + x] = a / w; a += src[y * TS + (x + r + 1) % TS] - src[y * TS + (x - r + TS) % TS]; } }
      for (let x = 0; x < TS; x++) { let a = 0; for (let y = -r; y <= r; y++) a += t[((y + TS) % TS) * TS + x]; for (let y = 0; y < TS; y++) { o[y * TS + x] = a / w; a += t[((y + r + 1) % TS) * TS + x] - t[((y - r + TS) % TS) * TS + x]; } }
      return o; };
    let mean = 0; for (let k = 0; k < N; k++) mean += lum[k]; mean /= N;
    const broad = blur(blur(lum, 24), 24), fine = blur(lum, 1), hp = new Float32Array(N); let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < N; k++) { const h = Math.log((fine[k] + 0.01) / (broad[k] + 0.01)); hp[k] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
    const albedo = new Uint8Array(N * 4), normal = new Uint8Array(N * 4), avg = [0, 0, 0], st = mat[1] * 6, hollow = blur(hp, 4);
    for (let k = 0; k < N; k++) { const f = Math.pow((mean + 0.01) / (broad[k] + 0.01), 0.6) * mat[3], h = (hp[k] - lo) / (hi - lo || 1);
      const sat = mat[4] == null ? 1 : mat[4], Y = (LUT[px[k * 4]] * 0.2126 + LUT[px[k * 4 + 1]] * 0.7152 + LUT[px[k * 4 + 2]] * 0.0722);
      for (let q = 0; q < 3; q++) { const v = (Y + (LUT[px[k * 4 + q]] - Y) * sat) * f; avg[q] += v; albedo[k * 4 + q] = enc(v); } albedo[k * 4 + 3] = Math.round(h * 255);
      const x = k % TS, y = (k / TS) | 0, H = (dx, dy) => hp[((y + dy + TS) % TS) * TS + (x + dx + TS) % TS];
      const gx = (H(1, -1) + 2 * H(1, 0) + H(1, 1) - H(-1, -1) - 2 * H(-1, 0) - H(-1, 1)) / 8, gy = (H(-1, 1) + 2 * H(0, 1) + H(1, 1) - H(-1, -1) - 2 * H(0, -1) - H(1, -1)) / 8;
      let nx = -gx * st, ny = -gy * st; const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l; const cav = Math.max(0, hollow[k] - hp[k]);
      normal[k * 4] = Math.round((nx * 0.5 + 0.5) * 255); normal[k * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255); normal[k * 4 + 2] = Math.round(Math.min(1, mat[2] + cav * 0.3 - (h - 0.5) * 0.08) * 255); normal[k * 4 + 3] = Math.round(Math.max(0, 1 - cav * 1.5) * 255); }
    return { albedo, normal, avg: avg.map((v) => Math.max(0.004, v / N)) };
  }
  /** A texture seen at a slant keeps its detail (where the machine can). */
  function sharp(target) { const an = gl.getExtension('EXT_texture_filter_anisotropic'); gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (an) gl.texParameterf(target, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
  /** The foliage atlas (veg/atlas.js, painted by the engine as it starts, repainted when its leaf scans arrive) in this context. */
  function syncAtlas() {
    let A = null; try { A = treeAtlas; } catch (e) { /* the engine is not up */ } if (!A || !A.pixels) return false; if (G.atlasPx === A.pixels) return true;
    if (!G.atlas) G.atlas = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, G.atlas); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, A.width, A.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, A.pixels); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    sharp(gl.TEXTURE_2D); G.atlasPx = A.pixels; G.atlasAvg = A.avg || {}; return true;
  }
  // A message: an error stays until the next one; anything else fades after a few seconds, so it never sits over the
  // panels (it covered the vehicle chooser on a planet without roads). A tap on it dismisses it either way.
  let sayTimer = 0;
  const say = (m, kind) => { const e = $p('gvStatus'); if (!e) return; clearTimeout(sayTimer); e.textContent = m || ''; e.dataset.kind = kind || ''; e.hidden = !m;
    if (!e.dataset.tap) { e.dataset.tap = '1'; e.addEventListener('click', () => { clearTimeout(sayTimer); e.hidden = true; }); }
    if (m && kind !== 'error') sayTimer = setTimeout(() => { e.hidden = true; }, 6000); };

  /* ------------------------------------------------------------------------------------------------------- tiles */
  function upload(t) {
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), S = PL.VERT_BYTES; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, t.data, gl.STATIC_DRAW); STRM.tileBytes = t.data.byteLength; /* for the benchmark's estimate of what is held (bench.js) */
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, S, 16); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, S, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, S, 24); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, S, 28); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.BYTE, true, S, 32); gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, S, 36); gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, true, S, 40); gl.enableVertexAttribArray(8); gl.vertexAttribPointer(8, 1, gl.FLOAT, false, S, 44); gl.enableVertexAttribArray(9); gl.vertexAttribPointer(9, 1, gl.FLOAT, false, S, 48);
    // The ground's pictures repeat every 3.2 m: each tile says where in that repeat its own middle falls, so the numbers stay small.
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idx); gl.bindVertexArray(null); return { vao, vbo, center: t.center, radius: t.radius, L: t.L, used: frame, stale: false, tex: t.center.map((v) => ((v % 409.6) + 409.6) % 409.6), water: t.water || 0, skirt: t.skirt || 0 };
  }
  function makeTile(f, L, ix, iy) {
    const key = f + '/' + L + '/' + ix + '/' + iy; let t = tiles.get(key); if (t && !t.stale) return t;
    if (t) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.vbo); } const b = PL.buildTile(world, f, L, ix, iy, TILE_N); if (FL.on) standTint(b, L); const ask = ENV.layer !== 'off' && world.env ? envTintPlan(b, L, key) : null; t = upload(b); if (ask) envTintAsk(t, b, ask); t.road = world.roads ? world.roads.inTile(f, L, ix, iy, b.center, 32) : null; tiles.set(key, t); return t;
  }
  /** With the streamed forest on, the ground's canopy colour follows the forest's own stands (forestlayer.js): where the
   *  trees are too far to draw, the ground shows the same dark conifer stands and light hardwood stands they would. Not
   *  for tiles whose vertices are further apart than a stand is wide. */
  function standTint(b, L) {
    const res = PL.tileEdge(world.R, L) / TILE_N, kf = clamp(1.6 - res / 200, 0, 1); if (kf <= 0) return; if (!FL.src || FL.srcWorld !== world) { FL.src = FO.planetSource(PL, world); FL.srcWorld = world; }
    const F = new Float32Array(b.data), U8 = new Uint8Array(b.data), S = PL.VERT_BYTES, n = b.data.byteLength / S, u = [0, 0, 0], m = [0, 0, 0];
    for (let o = 0; o < n; o++) { const q = o * S; if (!U8[q + 23]) continue; const id = PL.BIOME_IDS[b.bio[o]]; if (!FO.BIOME_MIX[id]) continue;
      u[0] = F[o * S / 4] + b.center[0]; u[1] = F[o * S / 4 + 1] + b.center[1]; u[2] = F[o * S / 4 + 2] + b.center[2]; const l = Math.hypot(u[0], u[1], u[2]); u[0] /= l; u[1] /= l; u[2] /= l; FL.src.canopy(u, id, m);
      for (let c = 0; c < 3; c++) U8[q + 20 + c] = clamp(Math.round(U8[q + 20 + c] * (1 + (m[c] - 1) * kf)), 0, 255); }
  }
  function dropAll() { for (const t of tiles.values()) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.vbo); } tiles.clear(); for (const c of chunks.values()) dropChunk(c); chunks.clear(); queue = []; vqueue = []; grassDrop(); stoneDrop(); geoDrop(); }
  function dropChunk(c) { for (const m of c.m) if (m) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.buf); } for (const s of c.sub) { for (const g of s.g) gl.deleteBuffer(g.buf); if (s.cover) for (const g of s.cover) gl.deleteBuffer(g.buf); } }

  /* ------------------------------------------------------------------------------------------------- the plants
   * Near the eye the plants are the engine's own: trees and shrubs grown by veg/trees.js (three levels of detail each,
   * leaves from the foliage atlas), grass, sedge, forbs, heath and stones from trees.js. Each biome has its list; one
   * model of each kind is grown the first time a planet is opened (a second or two in all, a little each frame) and
   * every plant of that kind is a copy of it, turned, sized and tinted. Until they are grown, and beyond DETAIL metres,
   * the same plants stand as simple shapes. The species are those the engine knows — northern ones, which stand in
   * for the tropics' as well. [weight, species, stage, form, size ×] */
  const DETAIL = 130, COVER_R = 42;
  const FLORA = {
    taiga: [[3, 'rspruce'], [2, 'bspruce'], [2, 'bfir'], [1.3, 'bfir', 'juvenile'], [0.8, 'tamarack'], [1, 'wbirch'], [0.5, 'witherod']],
    temperate: [[3, 'smaple'], [2, 'rmaple'], [2, 'ybirch'], [1.1, 'hemlock'], [0.9, 'wpine'], [1.3, 'smaple', 'juvenile'], [0.5, 'bfir', 'juvenile'], [0.8, 'hobblebush']],
    jungle: [[3, 'smaple', 'mature', '', 1.5], [2, 'rmaple', 'mature', '', 1.35], [2, 'ybirch', 'mature', '', 1.4], [1.6, 'smaple', 'juvenile'], [1.6, 'hobblebush', 'mature', '', 1.6]],
    savanna: [[2, 'rmaple', 'mature', 'open', 0.7], [1, 'huckleberry'], [0.6, 'alder']],
    grassland: [[1, 'rmaple', 'mature', 'open'], [1, 'wbirch'], [1.2, 'alder']],
    tundra: [[1, 'bspruce', 'juvenile', 'stunted'], [2, 'laurel'], [2, 'rhodora'], [3, 'blueberry']],
    heath: [[1, 'bspruce', 'juvenile', 'stunted'], [0.6, 'tamarack', 'juvenile'], [0.5, 'wbirch', 'juvenile'], [3, 'blueberry'], [2, 'rhodora'], [2, 'laurel']], // a boreal forest's ground, the forest off
    steppe: [[1, 'jpine', 'mature', 'stunted'], [2, 'huckleberry'], [2, 'blueberry']],
    desert: [[2, 'huckleberry'], [1, 'laurel']],
    // The cactus desert: saguaros, young and old, standing apart; barrel cacti and creosote bushes between them.
    cactus: [[3, 'saguaro'], [1.2, 'saguaro', 'juvenile'], [0.6, 'saguaro', 'senescent'], [2.5, 'barrel'], [3, 'creosote']],
    alpine: [[1, 'bspruce', 'juvenile', 'stunted'], [1, 'bfir', 'juvenile'], [3, 'blueberry'], [2, 'laurel'], [2, 'rhodora']],
    chaparral: [[1.2, 'jpine', 'mature', 'open'], [3, 'huckleberry'], [2, 'laurel'], [1, 'witherod']],
    cloudforest: [[3, 'smaple', 'mature', '', 1.5], [2, 'ybirch', 'mature', '', 1.4], [1.2, 'hemlock', 'mature', '', 1.3], [1.6, 'smaple', 'juvenile'], [2, 'hobblebush', 'mature', '', 1.6]],
    badlands: [[2, 'huckleberry'], [1, 'jpine', 'mature', 'stunted']], volcanic: [[1, 'blueberry'], [1, 'bspruce', 'juvenile', 'stunted']],
    // Strange country: the same plants, in its colours (planet.js's `hue`).
    crimson: [[3, 'rmaple'], [2, 'smaple'], [2, 'ybirch', 'mature', '', 1.2], [1.3, 'smaple', 'juvenile'], [0.8, 'hobblebush']],
    violet: [[1, 'rmaple', 'mature', 'open'], [1.5, 'witherod'], [1, 'rhodora']],
    azure: [[3, 'rspruce'], [2, 'bfir'], [1, 'tamarack'], [1, 'hemlock'], [1.2, 'bfir', 'juvenile'], [0.6, 'witherod']],
    gold: [[1, 'jpine', 'mature', 'stunted'], [2, 'huckleberry'], [2, 'blueberry']],
    // Mangroves stand in the tide: on the mud of warm coasts, out into water a metre or so deep.
    mangrove: [[3, 'mangrove'], [1.2, 'mangrove', 'juvenile']],
    // The ground the water made: a riverside wood of alder, red maple and birch over meadow; a marsh's few alders and tamaracks.
    floodplain: [[2, 'rmaple'], [2, 'alder'], [1, 'wbirch'], [0.8, 'ybirch'], [0.8, 'witherod']], marsh: [[2, 'alder', 'juvenile'], [1, 'tamarack', 'juvenile', 'stunted'], [1, 'witherod']],
    // 1.88: an orchard's small open-grown trees (birch for apple, as the Studio draws it), the odd hedge tree of the farmland, desert scrub.
    orchard: [[3, 'ybirch', 'juvenile', 'open', 0.55], [1, 'rmaple', 'juvenile', 'open', 0.5]], fallow: [[1, 'alder', 'juvenile'], [1, 'witherod']], desertscrub: [[3, 'creosote'], [1.5, 'huckleberry'], [0.5, 'barrel']], reg: [[1, 'creosote']],
  };
  // What grows on the ground between them, plants a square metre: [model, density, height (m), height's spread].
  const COVER = {
    grassland: [['grass', 0.7, 0.55, 0.5], ['forb', 0.1, 0.4, 0.4], ['sedge', 0.08, 0.5, 0.4]], savanna: [['grass', 0.42, 0.75, 0.6]],
    steppe: [['grass', 0.28, 0.4, 0.5], ['heath', 0.015, 0.35, 0.4]], tundra: [['heath', 0.16, 0.2, 0.5], ['sedge', 0.12, 0.3, 0.4]], heath: [['heath', 0.18, 0.24, 0.5], ['sedge', 0.1, 0.3, 0.4], ['grass', 0.1, 0.35, 0.5]],
    taiga: [['forb', 0.07, 0.35, 0.4], ['heath', 0.035, 0.4, 0.4], ['sedge', 0.03, 0.35, 0.4], ['fern', 0.022, 0.48, 0.45]], temperate: [['forb', 0.16, 0.45, 0.4], ['grass', 0.05, 0.4, 0.4], ['fern', 0.022, 0.48, 0.45]],
    jungle: [['forb', 0.3, 0.7, 0.5]], desert: [['grass', 0.015, 0.35, 0.5], ['sedge', 0.012, 0.45, 0.4], ['heath', 0.008, 0.35, 0.4], ['shrub', 0.005, 0.65, 0.5]], cactus: [['grass', 0.03, 0.3, 0.5], ['heath', 0.012, 0.3, 0.4], ['shrub', 0.01, 0.6, 0.5]], rock: [],
    alpine: [['grass', 0.4, 0.3, 0.5], ['forb', 0.12, 0.3, 0.4], ['heath', 0.1, 0.2, 0.5]], chaparral: [['heath', 0.05, 0.5, 0.4], ['grass', 0.12, 0.4, 0.5]],
    cloudforest: [['forb', 0.34, 0.7, 0.5], ['sedge', 0.05, 0.5, 0.4]], badlands: [['sedge', 0.006, 0.4, 0.4], ['heath', 0.004, 0.3, 0.4]], volcanic: [['heath', 0.01, 0.25, 0.4]], glass: [],
    hayfield: [['grass', 0.9, 0.6, 0.4], ['forb', 0.12, 0.45, 0.4]], fallow: [['grass', 0.4, 0.5, 0.5], ['forb', 0.3, 0.5, 0.5]], orchard: [['grass', 0.6, 0.3, 0.4]], vineyard: [['grass', 0.3, 0.3, 0.4]], corn: [], rowcrop: [], /* their vines and crops stand in rows (ROWS) */ grain: [['grass', 0.9, 0.85, 0.2]], plowed: [], erg: [], reg: [['heath', 0.003, 0.3, 0.4]], desertscrub: [['shrub', 0.06, 0.9, 0.4], ['heath', 0.03, 0.4, 0.4], ['grass', 0.04, 0.35, 0.5]],
    mangrove: [['sedge', 0.04, 0.4, 0.4]], floodplain: [['grass', 0.5, 0.6, 0.5], ['forb', 0.14, 0.5, 0.4], ['sedge', 0.06, 0.6, 0.4], ['fern', 0.022, 0.48, 0.45]], marsh: [['sedge', 0.6, 0.9, 0.5], ['grass', 0.25, 0.8, 0.5]], crimson: [['forb', 0.2, 0.5, 0.4]], violet: [['forb', 0.14, 0.5, 0.4], ['sedge', 0.08, 0.5, 0.4]], azure: [['forb', 0.08, 0.4, 0.4], ['heath', 0.04, 0.4, 0.4]], gold: [['heath', 0.02, 0.35, 0.4]],
  };
  /* 1.88.1: the crops that are sown in rows stand in them: [model, row spacing (m), between plants in a row (m), height (m),
   * height's spread]. A field's rows keep one way across it and turn at its edge: the way is drawn for each 190 m cube of
   * space, planet.js's farm fields (make's mixScores, FIELD = R / 190), so where the biome mix lays fields out the rows turn
   * with them. Vines 2.6 m apart with grass in the alleys; corn and other row crops 0.76 m apart over bare soil. */
  const ROWS = { vineyard: [['shrub', 2.6, 1.15, 1.45, 0.15]], corn: [['sedge', 0.76, 0.8, 2.1, 0.2]], rowcrop: [['forb', 0.76, 0.55, 0.45, 0.3]] }, ROW_FIELD = 190;
  /** The rows of a field (the 190 m cube holding direction d): its origin on the ground, across the rows and along them (world, unit). */
  const rowFrames = new Map();
  function rowFrame(d) {
    const R = world.R, fi = Math.floor(d[0] * R / ROW_FIELD), fj = Math.floor(d[1] * R / ROW_FIELD), fk = Math.floor(d[2] * R / ROW_FIELD), key = fi + ',' + fj + ',' + fk; let F = rowFrames.get(key); if (F) return F;
    const c = unit([(fi + 0.5) * ROW_FIELD, (fj + 0.5) * ROW_FIELD, (fk + 0.5) * ROW_FIELD]), fr = PL.frame(c);
    let h = Math.imul(fi, 73856093) ^ Math.imul(fj, 19349663) ^ Math.imul(fk, 83492791) ^ Math.imul(world.p.seed | 0, 2654435761); h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13;
    const a = ((h >>> 0) / 4294967296) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), along = [fr.e[0] * ca + fr.n[0] * sa, fr.e[1] * ca + fr.n[1] * sa, fr.e[2] * ca + fr.n[2] * sa], across = [-fr.e[0] * sa + fr.n[0] * ca, -fr.e[1] * sa + fr.n[1] * ca, -fr.e[2] * sa + fr.n[2] * ca];
    if (rowFrames.size > 4000) rowFrames.clear(); F = { key, h: h | 0, o: [c[0] * R, c[1] * R, c[2] * R], across, along }; rowFrames.set(key, F); return F;
  }
  const DRY_LAND = { desert: 1, cactus: 1, badlands: 1, gold: 1, chaparral: 1, grain: 0.8, desertscrub: 1, reg: 1, erg: 1 }, COLD_LAND = { tundra: 1, heath: 0.8, alpine: 0.6 }; // cold country: its dwarf shrubs russet or dark green, its sedge golden
  const COVER_MAT = { fern: ['fern', [0.23, 0.39, 0.12], [0.025, 0.018, 2.6]], grass: ['fern', [0.40, 0.43, 0.20], [0.12, 0.02, 3.6]], sedge: ['fern', [0.33, 0.40, 0.19], [0.10, 0.02, 3.3]], forb: ['forb', [0.32, 0.42, 0.24], [0, 0.01, 3]], heath: ['shrub', [0.26, 0.36, 0.18], [0.02, 0.01, 3]], shrub: ['shrub', [0.25, 0.38, 0.17], [0.03, 0.012, 3]], alder: ['shrub', [0.24, 0.36, 0.16], [0.03, 0.012, 3]], rock: ['fern', [0.45, 0.45, 0.43], [0, 0, 0]] };
  const protos = new Map(), growing = []; let plantsOn = lsGet('ozone.planetPlants') !== 'simple', grown = false;
  const pkey = (e) => e[1] + ':' + (e[2] || 'mature') + ':' + (e[3] || '') + ':' + (e[4] || 1);
  /* TREE VARIANTS, as the Studio has them. The Studio's forest (app.js VEG_FOREST) draws each species in several seeded
   * variants, in growth forms (forest, open, spire, slender, forked, crooked, suppressed; poles for the young), so no two
   * neighbours are the same tree. Here each kind of plant is PV models: variant 0 grown with the rest at the start, the
   * others only once a plant of that kind stands near (key + '#v'), in the background (veg/worker.js, the Studio's own
   * worker), the first model standing in until they come. Their seeds and forms are the Studio's: the first of its
   * variants for the species and stage, then ones of other forms; a kind given a form here (open, stunted) keeps it and takes
   * the Studio's seeds. A tree's variant is its own draw. */
  const PV = 3, vkey = (k, v) => (v ? k + '#' + v : k); let STUDIO_V = null; const later = [], VW = { w: null, none: false, cb: new Map(), id: 0 };
  function studioVars() { if (STUDIO_V) return STUDIO_V; STUDIO_V = {}; try { if (typeof VEG_FOREST !== 'undefined') for (const k in VEG_FOREST) { const F = VEG_FOREST[k]; if (!F || !F.v) continue; for (const q of F.v) { const sp = q[2] || F.veg, st = q[3] || 'mature'; if (st === 'sapling' || q[1] === 'young') continue; (STUDIO_V[sp + ':' + st] = STUDIO_V[sp + ':' + st] || []).push([q[0], q[1] || '']); } } } catch (err) { /* no Studio forest: seeds of our own */ } return STUDIO_V; }
  function variantDesc(e, v) {
    const st = e[2] || 'mature', list = studioVars()[e[1] + ':' + st] || [], own = 7 + v * 7919 + [...e[1]].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 0) % 10007;
    if (e[3]) return { seed: list[v] ? list[v][0] : own, form: e[3] };
    const order = [], forms = new Set(); for (const q of list) if (!forms.has(q[1])) { forms.add(q[1]); order.push(q); } for (const q of list) if (!order.includes(q)) order.push(q);
    return order[v] ? { seed: order[v][0], form: order[v][1] } : { seed: own, form: '' };
  }
  /** A plant's model to draw by its key: the variant if it has grown, else (asking for it) the first model of its kind. */
  function protoUse(key) {
    const P = protos.get(key); if (P && P.ready) return P; const i = key.indexOf('#'); if (i < 0) return P; const base = protos.get(key.slice(0, i));
    if (!P && base && !base.cover) { protos.set(key, { key, e: base.e, v: +key.slice(i + 1), ready: false, h: base.h, kind: base.kind }); later.push(key); if (later.length === 1 && !growing.length) setTimeout(growLater, 40); }
    return base;
  }
  /** Grow one plant (off the page where a worker can be had), then done(). */
  function growOne(P, done) {
    const N = nursery(), e = P.e, d = variantDesc(e, P.v || 0), desc = { species: e[1], stage: e[2] || 'mature', seed: d.seed }; if (d.form) desc.form = d.form;
    const fin = (T, err) => { if (T && world) { try { finishProto(P, T, N); } catch (x) { err = x.message || x; T = null; } } if (!T) { console.warn('[planet] ' + P.key + ' could not be grown: ' + err); P.failed = true; } done(); };
    const local = () => { try { fin(N.VT.generateTree(e[1], { seed: d.seed, stage: desc.stage, form: desc.form })); } catch (x) { fin(null, x.message || x); } };
    if (!VW.w && !VW.none) { try { VW.w = new Worker('veg/worker.js'); VW.w.onmessage = (m) => { const f = VW.cb.get(m.data.id); VW.cb.delete(m.data.id); if (f) f(m.data.error ? null : m.data.plant, m.data.error); };
      VW.w.onerror = (ev) => { console.warn('[planet] the plant worker failed; plants are grown on the page: ' + (ev.message || ev)); VW.none = true; try { VW.w.terminate(); } catch (x) { /* gone */ } VW.w = null; const l = [...VW.cb.values()]; VW.cb.clear(); for (const f of l) f(null, 'worker'); }; } catch (x) { VW.none = true; } }
    if (!VW.w || !N) { if (N) local(); else fin(null, 'no engine'); return; }
    const id = ++VW.id; VW.cb.set(id, (T, err) => { if (!T && err === 'worker') local(); else fin(T, err); }); VW.w.postMessage({ id, desc });
  }
  function growLater() { const k = later.shift(); if (!k) return; const P = protos.get(k); if (!P || P.ready || P.failed) { setTimeout(growLater, 0); return; } growOne(P, () => setTimeout(growLater, 30)); }
  const meshOf = (arr) => { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24], [1, 32], [1, 36]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); }); gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1); gl.enableVertexAttribArray(6); gl.vertexAttribDivisor(6, 1); gl.enableVertexAttribArray(7); gl.vertexAttribDivisor(7, 1); gl.bindVertexArray(null); return { vao, n: arr.length / 10 }; };
  /** A plant's bark: its photograph where there is one for it and the photographs have come, else the drawn bark. */
  function barkUse(u, M) { const on = G.barkOn && M.barkLayer != null && M.barkLayer >= 0 && G.barkHas[M.barkLayer], t = M.barkTint || [1, 1, 1]; gl.uniform4f(u.uBarkT, t[0], t[1], t[2], on ? M.barkLayer : -1); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.bark); gl.uniform1i(u.uBarkTex, 3); gl.activeTexture(gl.TEXTURE1); }
  /** What the engine has to grow plants with, or null where it is not up (then the simple shapes stand everywhere). */
  function nursery() { try { if (typeof VegTrees === 'undefined' || typeof VegAtlas === 'undefined' || !treeAtlas || !treeModelData) return null; return { VT: VegTrees, VA: VegAtlas, models: treeModelData }; } catch (e) { return null; } }
  /** Queue every kind of plant the biomes call for, and grow them one at a time between frames. */
  function growAll() {
    if (protos.size || !plantsOn) return; const N = nursery(); if (!N) return; under.clear(); const reg = (nm) => { const r = N.VA.regionsFor(nm)[0]; return [r.u0, r.v0, r.u1, r.v1]; };
    for (const id in FLORA) for (const e of FLORA[id]) { const k = pkey(e); if (!protos.has(k)) { protos.set(k, { key: k, e, ready: false, h: 10, tall: 0 }); growing.push(k); } }
    if (FL.on) for (const a of FO.ARCHETYPES) { const e = [1, a[1], a[2], a[3], a[4]], k = pkey(e); if (!protos.has(k)) { protos.set(k, { key: k, e, ready: false, h: a[5] }); growing.push(k); } }
    for (const nm in COVER_MAT) { const M = COVER_MAT[nm], vs = nm === 'fern' && window.VegFerns
      ? ['nyfern', 'sensitive'].map((id) => ({ lods: VegFerns.generateFern(id, { seed: 4211, quality: 0.35 }).lods.slice(1) }))
      : N.models[nm] || []; vs.forEach((m, i) => { // the finest model of each close to, and for the bushy ones the next beyond
      protos.set('~' + nm + i, { key: '~' + nm + i, ready: true, cover: true, h: 1, lods: (m.lods.slice(0, nm === 'rock' ? 1 : 2)).map(meshOf), mat: { leafA: M[1], leafB: nm === 'fern' ? [0.42, 0.54, 0.17] : M[1], bark: nm === 'rock' ? [0.5, 0.49, 0.47] : [0.3, 0.28, 0.2], dead: [0.42, 0.4, 0.37], avg: M[1], proj: reg(M[0]), projScale: 1, recolor: [0, 0, 0, 0], wind: M[2] } }); }); COVER_MAT[nm].n = vs.length; }
    // Sizes are needed at once, to plant by (the shapes far off are the same plants): the generator's own figure for each.
    for (const k of growing) { const P = protos.get(k), e = P.e; try { const o = { stage: e[2] || 'mature' }; if (e[3]) o.form = e[3]; P.h = (Number(N.VT.resolveTreeParams(e[1], o).heightM) || 6) * (e[4] || 1); } catch (err) { P.h = 6; }
      P.kind = kindOf(e[1], P.h); }
    setTimeout(growStep, 60);
  }
  function growStep() { const k = growing.shift(); if (!k) { grown = true; if (world) { for (const c of chunks.values()) dropChunk(c); chunks.clear(); } if (later.length) setTimeout(growLater, 40); return; } /* the shapes far off take the grown plants' colours */ const P = protos.get(k);
    growOne(P, () => setTimeout(growStep, 12)); }
  /** A grown model (the engine's lods) into a plant's meshes, size across and material. */
  function finishProto(P, T, N) { const e = P.e, m = N.VT.treeMaterial(e[1]), avg = (treeAtlas.avg || {})[m.atlas];
    P.lods = T.lods.map(meshOf); { const a = T.lods[T.lods.length - 1]; let r = 0; for (let q = 0; q < a.length; q += 10) r = Math.max(r, Math.hypot(a[q], a[q + 2])); P.span = clamp(r * 1.03, 0.12, 1.3); } P.mat = { leafA: m.leafA, leafB: m.leafB, bark: m.bark, barkLayer: m.barkLayer, barkTint: m.barkTint, dead: m.dead, avg: avg || [0, 1, 2].map((q) => (m.leafA[q] + m.leafB[q]) / 2), proj: m.proj, projScale: m.projScale, recolor: m.recolor, wind: m.wind }; P.ready = true; }
  const FALLBACK_H = { saguaro: 9.5, barrel: 1.1, creosote: 1.6, mangrove: 6.5, rspruce: 19, bspruce: 13, bfir: 15, tamarack: 16, wbirch: 16, smaple: 22, rmaple: 19, ybirch: 20, hemlock: 21, wpine: 26, jpine: 13 };
  /** Under the streamed forest's trees: the biome's own shrubs and saplings (its list, less its trees), as the engine grows them. */
  const under = new Map();
  function understory(id) { let l = under.get(id); if (l === undefined) { const all = FLORA[id] || [], tw = all.reduce((a, q) => a + q[0], 0); l = all.filter((q) => plantOf(q).kind >= 2); const sw = l.reduce((a, q) => a + q[0], 0); l.den = PL.BIOMES[id].trees * Math.min(0.5, sw / (tw || 1) * 3); if (!l.length) l = null; under.set(id, l); } return l; }
  /** The size and kind of a plant of the list, whether or not the engine is there to grow it. */
  function plantOf(e) { const P = protos.get(pkey(e)); if (P) return P; const con = /spruce|fir|pine|hemlock|tamarack/.test(e[1]); let h = (FALLBACK_H[e[1]] || regH(e[1]) || 1.2) * (e[4] || 1); if (e[2] === 'juvenile') h *= 0.4; if (e[3] === 'stunted') h *= 0.45; return { h, kind: kindOf(e[1], h), key: pkey(e) }; }
  /** A plant's simple shape: 0 a conifer, 1 a broadleaf tree, 2 a shrub (under 4.5 m), 3 a column (a saguaro, over 2 m). */
  function kindOf(sp, h) { return /saguaro/.test(sp) && h > 2 ? 3 : /spruce|fir|pine|hemlock|tamarack/.test(sp) || regCon(sp) ? 0 : h < 4.5 ? 2 : 1; }
  // A species registered with the generator (veg/trees.js registerSpecies) and not in the tables above: its height and kind from its own preset.
  function regH(sp) { try { return typeof VegTrees !== 'undefined' && VegTrees.WORLD_PRESETS[sp] ? VegTrees.speciesMeta(sp).fallbackH : 0; } catch (e) { return 0; } }
  function regCon(sp) { try { return typeof VegTrees !== 'undefined' && !!VegTrees.WORLD_PRESETS[sp] && VegTrees.isConifer(sp); } catch (e) { return false; } }

  /* The plants of one small tile: grown from the biome, the same every time. Each is filed twice: as a simple shape
   * (drawn far off), and by its kind in one of four quarters of the tile (drawn near, each quarter at its own detail). */
  const TREE_COL = { cactus: [62, 96, 52], taiga: [30, 60, 42], temperate: [60, 104, 44], jungle: [34, 96, 40], savanna: [112, 122, 52], grassland: [84, 116, 50], tundra: [104, 106, 66], heath: [80, 92, 56], steppe: [128, 124, 74], desert: [124, 126, 82], alpine: [70, 96, 60], chaparral: [104, 112, 62], cloudforest: [30, 90, 52], badlands: [120, 110, 70], volcanic: [70, 84, 56], crimson: [60, 104, 44], violet: [84, 116, 50], azure: [30, 60, 42], gold: [128, 124, 74], mangrove: [40, 84, 50] };
  /** A colour (0..255) turned to one of strange country's, as the shaders' alien() turns it. */
  const HUES = [null, [0.62, 0.11, 0.13], [0.47, 0.24, 0.66], [0.1, 0.44, 0.52], [0.8, 0.58, 0.14]], alienRGB = (c, h) => { const H = HUES[h]; if (!H) return c; const k = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / (H[0] * 0.3 + H[1] * 0.59 + H[2] * 0.11); return c.map((v, i) => v + (H[i] * k - v) * 0.86); };
  function makeChunk(f, L, ix, iy, far, bare) { // bare: no trees of its own (the streamed forest has them), only what grows between
    const R = world.R, size = 2 / (1 << L), u0 = -1 + ix * size, v0 = -1 + iy * size, edge = PL.tileEdge(R, L), cN = Math.max(4, Math.round(edge / (far ? 8.5 : 3.3))), big = far ? 1.55 : 1, d = [0, 0, 0], d2 = [0, 0, 0], cwq = [0, 0, 0, 0];
    PL.faceDir(f, u0 + size / 2, v0 + size / 2, d); const up = [d[0], d[1], d[2]], center = [d[0] * R, d[1] * R, d[2] * R], fr = PL.frame(up), out = [[], [], [], []], subs = [0, 1, 2, 3].map(() => new Map());
    let s = (f * 73856093) ^ (ix * 19349663) ^ (iy * 83492791) ^ (world.p.seed * 2654435761); const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    for (let j = 0; j < cN; j++) for (let i = 0; i < cN; i++) {
      const a = rnd(), b = rnd(), pr = rnd(), ty = rnd(), sz = rnd(), ro = rnd(), tint = rnd();
      PL.faceDir(f, u0 + (i + a) / cN * size, v0 + (j + b) / cN * size, d); const wk = world.water(d[0], d[1], d[2], 1, cwq), e = cwq[1]; if (e < -1.4) continue;
      const id = world.biome(d[0], d[1], d[2], e, 0); if ((e < 0.5 || wk > 0) && id !== 'mangrove') continue; if (world.onRoad(d[0], d[1], d[2], far ? 3 : 1.5)) continue; const cv = world.cover(d[0], d[1], d[2], id), kk = Math.min(1, cv.k), op = cv.open;
      // The land cover (planet.js make's cover): a place's fixed rank `pr` against the chance of a tree; where the forest is
      // thinned or gone, the open country's own plants (its scattered trees and shrubs) in the share it has left.
      let list = null; if (bare) { list = understory(id); if (list && pr > list.den * kk) list = null; } else if (pr < cv.p) list = FLORA[id]; else if (op !== id && pr < cv.p + PL.BIOMES[op].trees * 0.92 * (1 - kk) * (world.p.cover === 2 ? 0 : 1)) list = FLORA[op];
      if (!list) continue;
      PL.faceDir(f, u0 + (i + a) / cN * size + size / edge * 2.5, v0 + (j + b) / cN * size + size / edge * 2.5, d2); if (Math.abs(world.elev(d2[0], d2[1], d2[2], 1) - e) > 2.4) continue; // too steep to stand on
      let tw = 0; for (const q of list) tw += q[0]; let pickW = ty * tw, en = list[0]; for (const q of list) { pickW -= q[0]; if (pickW <= 0) { en = q; break; } }
      const P = plantOf(en), k = P.kind; if (far && k === 2) continue; if (k < 2 && world.p.cover === 2) continue; /* no trees at all: the shrubs (and the cacti) stay */ const hue = PL.BIOMES[id].hue || 0, c = alienRGB(P.mat ? (k === 3 ? P.mat.bark : P.mat.avg).map((v) => v * 255 * (k === 1 ? 0.68 : k === 3 ? 1.1 : 0.85)) : TREE_COL[id] || [70, 100, 50], hue), h = P.h * (0.76 + 0.48 * sz), w = big * (k === 2 ? h * (1.0 + 0.7 * ro) : k === 1 ? h * (id === 'savanna' ? 1.45 : 0.95 + 0.3 * ro) : k === 3 ? h * (0.8 + 0.4 * ro) : h * (0.8 + 0.3 * ro)), r = R + e - 0.15, sh = 0.82 + 0.36 * tint, cool = k === 0 ? 0.8 : 1;
      const x = d[0] * r - center[0], y = d[1] * r - center[1], z = d[2] * r - center[2];
      out[k].push(x, y, z, w, h, ro * 6.283, c[0] / 255 * sh * cool, c[1] / 255 * sh * (k === 0 ? 0.9 : 1), c[2] / 255 * sh);
      if (far) continue; const sm = subs[(i * 2 >= cN ? 1 : 0) + (j * 2 >= cN ? 2 : 0)], vk = vkey(P.key, Math.floor(ro * 7919 % 1 * PV)); let arr = sm.get(vk); if (!arr) sm.set(vk, arr = []); /* its variant: a draw of its own, from its turn */ arr.push(x, y, z, h, ro * 6.283, 0.86 + 0.28 * tint + 2 * hue, /savanna|steppe|desert|cactus|chaparral|badlands|gold/.test(id) ? 0.35 + 0.4 * tint : 0);
    }
    const m = out.map((arr, k) => { if (!arr.length) return null; const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.mesh[k].b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); for (let q = 0; q < 3; q++) { gl.enableVertexAttribArray(3 + q); gl.vertexAttribPointer(3 + q, 3, gl.FLOAT, false, 36, q * 12); gl.vertexAttribDivisor(3 + q, 1); }
      gl.bindVertexArray(null); return { vao, buf, n: arr.length / 9 }; });
    const sub = far ? [] : subs.map((sm, q) => { const uu = u0 + size * (q & 1 ? 0.75 : 0.25), vv = v0 + size * (q & 2 ? 0.75 : 0.25); PL.faceDir(f, uu, vv, d); const e = Math.max(0, world.elev(d[0], d[1], d[2], 4)), rr = R + e;
      return { c: [d[0] * rr, d[1] * rr, d[2] * rr], u0: u0 + (q & 1 ? size / 2 : 0), v0: v0 + (q & 2 ? size / 2 : 0), cover: null, g: [...sm].map(([key, arr]) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { key, buf, n: arr.length / 7 }; }) }; });
    return { m, sub, far: !!far, f, size: size / 2, edge: edge / 2, seed: s, center, basis: new Float32Array([fr.e[0], fr.e[1], fr.e[2], up[0], up[1], up[2], fr.n[0], fr.n[1], fr.n[2]]), up, radius: edge * 0.75 + 30, used: frame, count: out.reduce((t, a) => t + a.length / 9, 0) };
  }
  /** What grows on the ground of one quarter of a small tile: made when the eye comes near. */
  function makeCover(c, sb, qi) {
    const R = world.R, d = [0, 0, 0], G4 = 4, bio = [], lists = new Map(), cvq = [0, 0, 0, 0]; let s = (c.seed ^ (qi * 40503 + 977)) | 0; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    for (let j = 0; j < G4; j++) for (let i = 0; i < G4; i++) { PL.faceDir(c.f, sb.u0 + (i + 0.5) / G4 * c.size, sb.v0 + (j + 0.5) / G4 * c.size, d); const wk = world.water(d[0], d[1], d[2], 1, cvq), e = cvq[1]; let id = e > 0.4 && !wk ? world.biome(d[0], d[1], d[2], e, 0) : ''; if (id && world.cover) { const cv = world.cover(d[0], d[1], d[2], id); if (cv.open !== id && rnd() > cv.k) id = cv.open; } bio.push(id); } // where a forest is opened up, its open country's plants
    const area = c.edge * c.edge / (G4 * G4);
    for (let q = 0; q < G4 * G4; q++) { const C = COVER[bio[q]]; if (!C) continue; const i0 = q % G4, j0 = (q / G4) | 0;
      for (const [nm, den, hh, sp] of C) { const nv = COVER_MAT[nm].n; if (!nv || nm === 'grass' && grassTypes()) continue; /* grass is blades now (below), where they can be drawn */ let n = den * area; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
        for (let k = 0; k < n; k++) { const a = rnd(), b = rnd(), v = Math.floor(rnd() * nv), sz = rnd(), ro = rnd(), ti = rnd(); PL.faceDir(c.f, sb.u0 + (i0 + a) / G4 * c.size, sb.v0 + (j0 + b) / G4 * c.size, d); if (world.water(d[0], d[1], d[2], 0.5, cvq) || world.onRoad(d[0], d[1], d[2], 0.4)) continue; const e = cvq[1]; if (e < 0.4) continue;
          const r = R + e - (nm === 'rock' ? 0.12 : 0.04), key = '~' + nm + v; let arr = lists.get(key); if (!arr) lists.set(key, arr = []);
          arr.push(d[0] * r - c.center[0], d[1] * r - c.center[1], d[2] * r - c.center[2], hh * (1 - sp / 2 + sp * sz), ro * 6.283, 0.8 + 0.4 * ti + (nm === 'rock' ? 0 : 2 * (PL.BIOMES[bio[q]].hue || 0)), nm === 'grass' ? (bio[q] === 'savanna' || bio[q] === 'steppe' ? 0.45 + 0.5 * ti : 0.5 * ti * ti) : DRY_LAND[bio[q]] ? (nm === 'sedge' ? 0.6 + 0.35 * ti : 0.45 + 0.25 * ti) : COLD_LAND[bio[q]] ? (nm === 'sedge' ? 0.4 + 0.4 * ti : nm === 'heath' && rnd() < 0.6 * COLD_LAND[bio[q]] ? 1.35 + 0.55 * ti : 0) : 0); } } }
    // The crops in rows (ROWS): every place on a row in this quarter, field by field, where its cell's biome sows them.
    if (bio.some((b) => ROWS[b])) {
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].map(([a, b]) => { const q = [0, 0, 0]; PL.faceDir(c.f, sb.u0 + a * c.size, sb.v0 + b * c.size, q); return q; }), fields = new Map();
      for (const q of corners) { const F = rowFrame(q); fields.set(F.key, F); }
      for (const F of fields.values()) {
        const span = corners.map((q) => { const P = [q[0] * R - F.o[0], q[1] * R - F.o[1], q[2] * R - F.o[2]]; return [dot(P, F.across), dot(P, F.along)]; });
        for (const id in ROWS) { if (!bio.includes(id)) continue;
          for (const [nm, rs, st, hh, sp] of ROWS[id]) { const nv = COVER_MAT[nm].n; if (!nv) continue;
            const x0 = Math.min(...span.map((p) => p[0])), x1 = Math.max(...span.map((p) => p[0])), y0 = Math.min(...span.map((p) => p[1])), y1 = Math.max(...span.map((p) => p[1]));
            for (let xi = Math.floor(x0 / rs); xi * rs <= x1; xi++) for (let yi = Math.floor(y0 / st); yi * st <= y1; yi++) {
              let h = Math.imul(xi, 668265263) ^ Math.imul(yi, 374761393) ^ F.h; h = Math.imul(h ^ (h >>> 13), 1274126177); const r1 = ((h >>> 0) % 10007) / 10007, r2 = ((h >>> 7) % 9973) / 9973, r3 = ((h >>> 3) % 8191) / 8191;
              if (r1 < 0.04) continue; // the odd gap in a row
              const x = (xi + 0.5) * rs + (r2 - 0.5) * 0.06, y = (yi + 0.5) * st + (r3 - 0.5) * st * 0.3;
              const P = [F.o[0] + F.across[0] * x + F.along[0] * y, F.o[1] + F.across[1] * x + F.along[1] * y, F.o[2] + F.across[2] * x + F.along[2] * y], m = Math.hypot(P[0], P[1], P[2]); d[0] = P[0] / m; d[1] = P[1] / m; d[2] = P[2] / m;
              if (rowFrame(d) !== F) continue; const fuv = PL.dirFace(d[0], d[1], d[2]); if (fuv[0] !== c.f) continue; const iu = Math.floor((fuv[1] - sb.u0) / c.size * G4), iv = Math.floor((fuv[2] - sb.v0) / c.size * G4); if (iu < 0 || iv < 0 || iu >= G4 || iv >= G4 || bio[iv * G4 + iu] !== id) continue;
              if (world.water(d[0], d[1], d[2], 0.5, cvq) || world.onRoad(d[0], d[1], d[2], 0.4)) continue; const e = cvq[1]; if (e < 0.4) continue;
              const rr = R + e - 0.04, key = '~' + nm + Math.floor(r2 * nv); let arr = lists.get(key); if (!arr) lists.set(key, arr = []);
              arr.push(d[0] * rr - c.center[0], d[1] * rr - c.center[1], d[2] * rr - c.center[2], hh * (1 - sp / 2 + sp * r3), r1 * 62.83, 0.85 + 0.3 * r2, 0); } } } }
    }
    sb.cover = [...lists].map(([key, arr]) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { key, buf, n: arr.length / 7 }; });
  }

  /* ------------------------------------------------------------------------------------------------------ grass
   * Grass comes with the biome: a meadow on the grassland, dry tall grass on the savanna, wiry tufts on the steppe and
   * under the forests, sedge on the tundra, marram behind the beach. Nothing is painted and nothing is kept: three rings
   * of small tiles round the eye (cells of 0.2 m to 11 m, 0.5 m to 30 m, 1.1 m to 64 m) are filled with clumps where
   * the biome has grass — thinner in patches, none on steep ground or in the sea — and each clump's blades are made in
   * the shader. A tile's clumps stand on the ground's own heights, taken every metre or two. [kind, cover 0..1, dryness] */
  const GRASS_BIOME = { grassland: ['meadow', 0.9, 0], savanna: ['meadow', 0.7, 0.7], steppe: ['hair', 0.6, 0.2], tundra: ['sedge', 0.3, 0.4], heath: ['hair', 0.28, 0.35], taiga: ['hair', 0.22, 0], temperate: ['hair', 0.28, 0], jungle: ['sedge', 0.3, 0], desert: ['hair', 0.05, 0.6], cactus: ['hair', 0.08, 0.6], beach: ['dune', 0.18, 0],
    alpine: ['hair', 0.55, 0.1], chaparral: ['hair', 0.3, 0.6], cloudforest: ['sedge', 0.3, 0], badlands: ['hair', 0.04, 0.7], volcanic: ['hair', 0.05, 0.3], crimson: ['hair', 0.3, 0], violet: ['meadow', 0.9, 0], azure: ['hair', 0.22, 0], gold: ['meadow', 0.7, 0.2], mangrove: ['sedge', 0.12, 0], floodplain: ['meadow', 0.85, 0], marsh: ['sedge', 0.8, 0.1],
    hayfield: ['meadow', 1, 0.1], fallow: ['meadow', 0.55, 0.3], orchard: ['lawn', 0.8, 0], vineyard: ['hair', 0.35, 0.2], grain: ['meadow', 0.95, 0.85], corn: ['lawn', 0.12, 0], rowcrop: ['lawn', 0.1, 0], desertscrub: ['hair', 0.15, 0.6], reg: ['hair', 0.03, 0.7] };
  /* Under the sea, two more kinds, drawn as grass is: eelgrass, long ribbons in meadows on sheltered sand a few metres
   * down, and kelp, olive-brown fronds rising from rock toward the light, as tall as the water is deep (to 15 m), swaying
   * in the swell. (A kelp's height is handed over where a grass's dryness is.) */
  const SUB_GRASS = [
    { key: 'eelgrass', h: [0.45, 1.1], w: 0.004, blades: 1, lean: [0.1, 0.5], curl: [0.3, 1.1], stiff: 0.7, dry: 0, heads: 0, far: 45, base: [0.06, 0.15, 0.06], tip: [0.24, 0.38, 0.12], dryC: [0.3, 0.32, 0.14], head: [0.2, 0.3, 0.1] },
    { key: 'kelp', h: [2, 15], w: 0.08, blades: 0.4, lean: [0.02, 0.2], curl: [0.1, 0.45], stiff: 1.4, dry: 0, heads: 0, far: 64, base: [0.16, 0.12, 0.04], tip: [0.42, 0.36, 0.12], dryC: [0.4, 0.34, 0.12], head: [0.3, 0.24, 0.08] }];
  // [cell (m), fade in from, to, fade out from, to (m), blades in a clump, rows up a blade, widening, a tile's edge (m), heights along a tile's edge]
  const GRASS_RINGS = [[0.2, 0, 0, 8, 11.5, 10, [0, 0.3, 0.55, 0.76, 0.9, 1], 1, 6, 4], [0.5, 8, 11.5, 22, 30, 6, [0, 0.4, 0.76, 0.9, 1], 1.9, 12, 6], [1.1, 22, 30, 50, 64, 5, [0, 0.55, 1], 3.4, 24, 8]];
  const grassTiles = new Map(); let grassQ = [], grassN = null, grassW = null, grassT;
  function grassTypes() { if (grassT === undefined) { grassT = null; try { if (window.HRDEMGrass && G.grass) grassT = HRDEMGrass; } catch (e) { /* no grass module */ } } return plantsOn ? grassT : null; }
  function grassDrop() { for (const t of grassTiles.values()) if (t.vao) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.buf); } grassTiles.clear(); grassQ = []; }
  function grassInit() {
    const GT = grassTypes(), tp = []; for (const t of [...GT.TYPES.slice(0, 5), ...SUB_GRASS]) tp.push(t.h[0], t.h[1], t.w, t.blades, t.lean[0], t.lean[1], t.curl[0], t.curl[1], t.stiff, t.dry, t.heads, t.far, ...t.base, 0, ...t.tip, 0, ...t.dryC, 0, ...t.head, 0);
    gl.useProgram(G.grass.p); gl.uniform4fv(G.grass.u['uTP[0]'], new Float32Array(tp));
    G.grassTpl = GRASS_RINGS.map((r) => { const v = [], ix = []; for (let b = 0; b < r[5]; b++) { const base = v.length / 3; for (const t of r[6]) v.push(b, t, -1, b, t, 1); for (let q = 0; q < r[6].length - 1; q++) { const a = base + q * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); return { vb, ib, count: ix.length }; });
  }
  /** One tile of one ring: the clumps that stand in it. */
  function makeGrassTile(f, L, ix, iy, ri) {
    const GT = grassTypes(), R = world.R, RG = GRASS_RINGS[ri], size = 2 / (1 << L), u0 = -1 + ix * size, v0 = -1 + iy * size, edge = PL.tileEdge(R, L), n = Math.max(2, Math.round(edge / RG[0])), m = RG[9], M1 = m + 1, d = [0, 0, 0];
    if (grassW !== world) { grassW = world; grassN = PL.makeNoise3((world.p.seed | 0) * 7 + 3); }
    PL.faceDir(f, u0 + size / 2, v0 + size / 2, d); const up = [d[0], d[1], d[2]], r0 = R + Math.max(0, world.elev(d[0], d[1], d[2], 0.5)), center = [d[0] * r0, d[1] * r0, d[2] * r0], fr = PL.frame(up), E = fr.e, Nn = fr.n, tile = { n: 0, center, radius: edge * 0.75 + 1.5, used: frame, ri }; /* the middle is on the ground, not at the sea's level: the tile is judged in or out of view from there */
    const NP = new Float32Array(M1 * M1 * 3), ND = new Float32Array(M1 * M1), NT = new Int8Array(M1 * M1).fill(-1), NY = new Float32Array(M1 * M1); let any = false;
    const gw = [0, 0, 0, 0], subN = GT.KEYS.length >= 5 ? 5 : GT.KEYS.length;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { PL.faceDir(f, u0 + i / m * size, v0 + j / m * size, d); const wk = world.water(d[0], d[1], d[2], 0.5, gw), e = gw[1], k = j * M1 + i, r = R + (wk === 1 ? e : Math.max(e, 0)); NP[k * 3] = d[0] * r - center[0]; NP[k * 3 + 1] = d[1] * r - center[1]; NP[k * 3 + 2] = d[2] * r - center[2]; tile.radius = Math.max(tile.radius, Math.hypot(NP[k * 3], NP[k * 3 + 1], NP[k * 3 + 2]) + 1.5);
      if (wk === 1 && e < -0.3) { const sb = world.biome(d[0], d[1], d[2], e, 0); if (sb === 'kelp' || sb === 'eelgrass') { const q1 = R * 0.045, kelp = sb === 'kelp'; NT[k] = subN + (kelp ? 1 : 0); NY[k] = kelp ? Math.min(-e * 0.85, 14.9) / 15 : 0; ND[k] = (kelp ? 0.05 : 0.8) * clamp(0.7 + 1.2 * grassN(d[0] * q1, d[1] * q1, d[2] * q1), 0.2, 1.2); any = true; } continue; }
      if (e < 0.4 || wk > 0 || world.onRoad(d[0], d[1], d[2], 0.2)) continue; const bid = world.biome(d[0], d[1], d[2], e, 0), cv = world.cover(d[0], d[1], d[2], bid), kk = clamp(cv.k, 0, 1), go = GRASS_BIOME[cv.open], g = kk < 0.5 && go ? go : GRASS_BIOME[bid]; if (!g) continue; const q1 = R * 0.045, q2 = R * 0.21;
      // Under a forest thinned or taken off the grass of its open country comes up, as thick as the canopy has gone.
      const gd = go && cv.open !== bid ? go[1] + ((GRASS_BIOME[bid] || go)[1] - go[1]) * kk : g[1], hb = kk < 0.5 ? cv.open : bid;
      NT[k] = GT.KEYS.indexOf(g[0]); NY[k] = g[2] + 2 * (PL.BIOMES[hb].hue || 0); ND[k] = gd * clamp(0.8 + 1.4 * grassN(d[0] * q1, d[1] * q1, d[2] * q1) + 0.6 * grassN(d[0] * q2 + 7, d[1] * q2, d[2] * q2), 0.25, 1.25); any = true; }
    if (!any) return tile;
    // The ground's slope in each square of heights, in the tile's own east and north: blades off a clump's middle stand on it, and steep ground has none.
    const SL = new Float32Array(m * m * 3); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = (j * M1 + i) * 3, b = a + 3, c = a + M1 * 3, ax = NP[b] - NP[a], ay = NP[b + 1] - NP[a + 1], az = NP[b + 2] - NP[a + 2], bx = NP[c] - NP[a], by = NP[c + 1] - NP[a + 1], bz = NP[c + 2] - NP[a + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, nu = nx * up[0] + ny * up[1] + nz * up[2]; if (nu < 0) { nx = -nx; ny = -ny; nz = -nz; nu = -nu; } const l = Math.hypot(nx, ny, nz) || 1, ne = (nx * E[0] + ny * E[1] + nz * E[2]) / l, nn = (nx * Nn[0] + ny * Nn[1] + nz * Nn[2]) / l; nu = Math.max(nu / l, 0.05);
      const o = (j * m + i) * 3; SL[o] = -ne / nu; SL[o + 1] = -nn / nu; SL[o + 2] = clamp((0.95 - Math.hypot(ne, nn) / nu) / 0.3, 0, 1); }
    let s = (f * 73856093) ^ (ix * 19349663) ^ (iy * 83492791) ^ (world.p.seed * 2654435761) ^ (ri * 40503 + 11); const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }, out = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const gx = (i + rnd()) / n * m, gy = (j + rnd()) / n * m, pk = rnd(), jx = rnd(), jy = rnd(), ci = Math.min(m - 1, Math.floor(gx)), cj = Math.min(m - 1, Math.floor(gy)), fx = gx - ci, fy = gy - cj;
      const kn = clamp(Math.round(gy + (jy - 0.5) * 0.6), 0, m) * M1 + clamp(Math.round(gx + (jx - 0.5) * 0.6), 0, m), ty = NT[kn]; if (ty < 0) continue;
      const a = cj * M1 + ci, b = a + 1, c = a + M1, e2 = c + 1, w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy, so = (cj * m + ci) * 3, dens = (ND[a] * w00 + ND[b] * w10 + ND[c] * w01 + ND[e2] * w11) * SL[so + 2]; if (pk >= dens) continue;
      out.push(NP[a * 3] * w00 + NP[b * 3] * w10 + NP[c * 3] * w01 + NP[e2 * 3] * w11, NP[a * 3 + 1] * w00 + NP[b * 3 + 1] * w10 + NP[c * 3 + 1] * w01 + NP[e2 * 3 + 1] * w11, NP[a * 3 + 2] * w00 + NP[b * 3 + 2] * w10 + NP[c * 3 + 2] * w01 + NP[e2 * 3 + 2] * w11, ty + 0.99 * Math.min(1, dens), SL[so], SL[so + 1], NY[kn]); }
    if (!out.length) return tile; const T = G.grassTpl[ri];
    tile.vao = gl.createVertexArray(); tile.buf = gl.createBuffer(); gl.bindVertexArray(tile.vao); gl.bindBuffer(gl.ARRAY_BUFFER, T.vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, T.ib);
    gl.bindBuffer(gl.ARRAY_BUFFER, tile.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(1, 1); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 16); gl.vertexAttribDivisor(2, 1); gl.bindVertexArray(null);
    tile.n = out.length / 7; tile.seed = (s >>> 8) & 0xffff; tile.basis = new Float32Array([E[0], E[1], E[2], up[0], up[1], up[2], Nn[0], Nn[1], Nn[2]]); return tile;
  }
  /** Choose, make (a few a frame) and draw the grass round the eye. */
  function grassDraw(VP, B, cull, sd, sunCol, now, A, H) {
    if (!grassTypes() || agl > 45 || anim) { stats.grass = 0; return; } if (!G.grassTpl) grassInit();
    const R = world.R, u = unit(cam.pos), fr = PL.frame(u), draw = []; grassQ = [];
    GRASS_RINGS.forEach((RG, ri) => { const L = clamp(Math.round(Math.log2(PI * R / 2 / RG[8])), 0, 24), edge = PL.tileEdge(R, L), rad = RG[4] + agl * 0.5, nn = Math.ceil(rad / (edge * 0.8)), seen = new Set(), m = 1 << L;
      for (let j = -nn; j <= nn; j++) for (let i = -nn; i <= nn; i++) { const x = i * edge * 0.8, z = j * edge * 0.8, dd = Math.hypot(x, z); if (dd > rad + edge) continue; const a = dd / R, ca = Math.cos(a), sa = dd ? Math.sin(a) / dd : 0;
        const d = [u[0] * ca + (fr.e[0] * x + fr.n[0] * z) * sa, u[1] * ca + (fr.e[1] * x + fr.n[1] * z) * sa, u[2] * ca + (fr.e[2] * x + fr.n[2] * z) * sa], fc = PL.dirFace(d[0], d[1], d[2]);
        const ix = clamp(Math.floor((fc[1] + 1) / 2 * m), 0, m - 1), iy = clamp(Math.floor((fc[2] + 1) / 2 * m), 0, m - 1), key = ri + '/' + fc[0] + '/' + ix + '/' + iy; if (seen.has(key)) continue; seen.add(key);
        const t = grassTiles.get(key); if (t) { t.used = frame; if (t.n) draw.push(t); } else grassQ.push([dd + ri * 4, key, fc[0], L, ix, iy, ri]); } });
    grassQ.sort((a, b) => a[0] - b[0]); { const t0 = performance.now(); let made = 0; while (grassQ.length && (made < 1 || performance.now() - t0 < 4)) { const q = grassQ.shift(), t = makeGrassTile(q[2], q[3], q[4], q[5], q[6]); grassTiles.set(q[1], t); if (t.n) draw.push(t); made++; } }
    if (frame % 120 === 0) for (const [k, t] of grassTiles) if (frame - t.used > 240) { if (t.vao) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.buf); } grassTiles.delete(k); }
    const g = G.grass.u, mpp = 2 * Math.tan(FOV / 2) / Math.max(1, cv.height); let nc = 0; const ring = [0, 0, 0]; gl.useProgram(G.grass.p); gl.uniformMatrix4fv(g.uVP, false, VP); gl.uniform3fv(g.uSunDir, sd); gl.uniform3fv(g.uSunCol, sunCol); gl.uniform3fv(g.uUpDir, B.u); gl.uniform1f(g.uTime, now / 1000 % 1000); setWx(g, A, H, now);
    for (const t of draw) { const o = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]]; if (cull(o, t.radius)) continue; const RG = GRASS_RINGS[t.ri], T = G.grassTpl[t.ri];
      gl.uniform3fv(g.uOff, o); gl.uniformMatrix3fv(g.uB, false, t.basis); gl.uniform1f(g.uSeed, t.seed); gl.uniform4f(g.uRing, RG[1], RG[2], RG[3], RG[4]); gl.uniform4f(g.uLod, RG[5], RG[7], t.ri, mpp); gl.bindVertexArray(t.vao); gl.drawElementsInstanced(gl.TRIANGLES, T.count, gl.UNSIGNED_SHORT, 0, t.n); nc += t.n; ring[t.ri] += t.n; }
    gl.bindVertexArray(null); stats.grass = nc; stats.grassRing = ring; stats.grassWait = grassQ.length;
  }

  /* --------------------------------------------------------------------------------- the streamed forest (experimental)
   * Off unless asked for (the panel's "Streamed forest", or ?forest=1): then the plants above are not planted, and the
   * forest is forestlayer.js's — fixed seed cells of candidate lanes, the same trees whatever the eye does, made in a
   * worker (forestworker.js) and drawn by how tall each stands on the screen: the full model, the light model, one
   * picture on a quad, or nothing (the ground's own canopy colour, which comes from the same biomes). The pictures
   * are PLACEHOLDERS: one side view of each kind, taken here from its light model; no views from other angles yet.
   * Nothing is kept for the planet: only the cells in reach, under fixed caps, and they are freed when left behind. */
  /* --------------------------------------------------------------------------------------------------------- STONES
   * Loose rock near the eye, as rockgen.js makes it: STN.VAR stones of each kind, made the first time the globe is near the
   * ground (a few each frame), and each stone on the ground a copy of one, turned, tilted, sized. They are laid in small
   * tiles round the eye (STN.R metres; about 64 m across, made a few each frame and kept while they are near), from what
   * each place calls for (rockgen's site): the blocks fallen below a cliff, scree, rubble and slabs on steep slopes,
   * outcrops on shoulders, cobbles and boulders in river beds, on banks and beaches and in shallow water, a few boulders
   * anywhere, more in bare country. Further off, the ground's own painted boulders stand in for them. You can stand on them. */
  const RGN = window.OzoneRockGen, STN = { on: lsGet('ozone.planetRocks') !== 'off', R: 110, VAR: 4, mesh: new Map(), todo: null, tiles: new Map(), q: [], made: 0 };
  const STN_BARE = { reg: 0.9, desertscrub: 0.4, wavecut: 1, rock: 1, alpine: 0.6, tundra: 0.5, volcanic: 1, badlands: 0.8, glass: 1, desert: 0.5, cactus: 0.45, steppe: 0.3 }, STN_WARM = { reg: 0.85, desertscrub: 0.7, desert: 0.8, cactus: 0.8, badlands: 0.9, gold: 0.7, savanna: 0.35, chaparral: 0.4, steppe: 0.25 }, STN_SNOW = { ice: 1, seaice: 1 }, STN_MOSS = { taiga: 0.5, temperate: 0.45, jungle: 0.6, cloudforest: 0.8, heath: 0.35, tundra: 0.3, alpine: 0.25, grassland: 0.2, azure: 0.4 };
  function stoneMeshes() { // a few each frame until all are made
    if (!RGN) return; if (!STN.todo) { STN.todo = []; for (const k in RGN.KINDS) for (let v = 0; v < STN.VAR; v++) STN.todo.push([k, v]); }
    const t0 = performance.now(); while (STN.todo.length && performance.now() - t0 < 6) { const [k, v] = STN.todo.shift(), r = RGN.make(k, 1000 + v * 97 + (world.p.seed % 1000));
      STN.mesh.set(k + v, r.lods.map((A) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, A, gl.STATIC_DRAW); return { b, n: A.length / 10 }; })); STN.mesh.get(k + v).h = r.height; }
  }
  // A Water Lab recipe put in use or taken out (waterlab-studio.js): the stones are laid again.
  window.addEventListener('ozone:waterlab', () => { try { stoneDrop(); } catch (e) { /* no globe yet */ } });
  function stoneDrop() { for (const t of STN.tiles.values()) stoneTileDrop(t); STN.tiles.clear(); STN.q = []; }
  function stoneTileDrop(t) { for (const g of t.g) { gl.deleteBuffer(g.buf); for (const v of g.vao) if (v) gl.deleteVertexArray(v); } }
  /** The stones of one small tile: the same every time (from the planet's seed and the tile). Read from the tile of ground
   *  itself, made at 16 cells a side (about 4 m): the same cliff, scree, boulder, talus and lie-of-the-land bytes the ground's
   *  materials are laid by (planet.js buildTile), so the stones lie where the ground shows stony; its water and shore too. */
  /** The slow patchiness of the stones (0..1): boulder fields a few hundred metres across, most ground between them nearly
   *  clear; with k = 1, the rock's look (its tint), which changes over a kilometre or so. */
  function stoneField(u, k) { const W = world; if (!STN.fn || STN.fw !== W) { STN.fw = W; STN.fn = [PL.makeNoise3((W.p.seed | 0) * 7 + 313), PL.makeNoise3((W.p.seed | 0) * 7 + 919), PL.makeNoise3((W.p.seed | 0) * 7 + 1453)]; }
    if (k) { const fq = W.R / 900; return clamp(0.5 + 0.9 * STN.fn[2](u[0] * fq, u[1] * fq, u[2] * fq), 0, 1); }
    const f1 = W.R / 260, f2 = W.R / 70; return sstep(-0.12, 0.42, STN.fn[0](u[0] * f1, u[1] * f1, u[2] * f1) * 0.8 + STN.fn[1](u[0] * f2, u[1] * f2, u[2] * f2) * 0.35); }
  function makeStoneTile(f, L, ix, iy) {
    const R = world.R, n = 16, g = n + 3, b = PL.buildTile(world, f, L, ix, iy, n), F = new Float32Array(b.data), U = new Uint8Array(b.data), I8 = new Int8Array(b.data), S = PL.VERT_BYTES, center = b.center, edge = PL.tileEdge(R, L), cell = edge / n;
    const up = unit(center), fr = PL.frame(up), groups = new Map(), hits = [];
    const WLB = window.OzoneWaterLab, LABON = !!WLB && WLB.KIND_IDS.some((k) => WLB.inUse(k)), REACH = !!WLB && !!WLB.reach && !!world.hydro;
    let s = (f * 73856093) ^ (ix * 19349663) ^ (iy * 83492791) ^ (world.p.seed * 40503) ^ 0x51ed; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    const pos = (o) => [F[o * S / 4] + center[0], F[o * S / 4 + 1] + center[1], F[o * S / 4 + 2] + center[2]];
    for (let j = 1; j <= n; j++) for (let i = 1; i <= n; i++) {
      const o = j * g + i, q = o * S, r0 = rnd(), wk = I8[q + 19] & 7, p0 = pos(o), rho = len(p0), u0 = [p0[0] / rho, p0[1] / rho, p0[2] / rho], dep = F[o * S / 4 + 3];
      const surf = rho - R, e = wk ? surf - dep : surf; if (e < -8) continue; if (wk === 3 && REACH) continue; // a river's own stones are laid on its cross-section, below
      const nn = [I8[q + 16] / 127, I8[q + 17] / 127, I8[q + 18] / 127], cs = clamp(dot(unit(nn), u0), -1, 1), slope = Math.acos(cs) * 57.29578;
      const cliff = U[q + 36] / 255, scree = U[q + 37] / 255, boulder = U[q + 38] / 255, convex = U[q + 40] / 255, talus = U[q + 42] / 255, id = PL.BIOME_IDS[b.bio[o]] || 'grassland', bare = STN_BARE[id] || 0;
      const shoreH = !wk && dep < 0 ? -dep : NaN, seaShore = !wk && e > 0 && e < 1.6 && Math.abs(shoreH - e) < 0.2, shore = Number.isFinite(shoreH) && shoreH < 3 ? shoreH : NaN;
      // Water with a Water Lab recipe in use for its kind (waterlab.js) takes the recipe's rocks; all else, and every kind without one, rockgen's own.
      let lab = null; if (LABON && (wk || Number.isFinite(shore))) { const f = world.waterFacts(u0[0], u0[1], u0[2]), salt = wk === 1 || seaShore || (wk && f.closed);
        lab = WLB.site({ water: wk, depth: wk ? dep : 0, shore, seaShore, slope: salt ? world.coastSlope(u0[0], u0[1], u0[2]) : slope, cliff: salt ? 0 : cliff, beside: f.width > 0 ? 3 : 2, width: f.width, tidal: f.tidal, area: f.lake ? f.area : undefined, meanDepth: f.lake ? f.depth : undefined, wet: f.lake ? f.wet : 0 }, 0.3);
        if (lab && REACH && (lab.lab === 'stream' || lab.lab === 'river' || lab.lab === 'estuary')) continue; } // a river's bank: below
      const fld = stoneField(u0), site = lab || RGN.site({ slope, above: slope, hi: Math.max(0, e) / world.peak, convex, water: wk, depth: wk ? dep : 0, shore, seaShore, bare, cliff, scree, talus, boulder, biome: id, field: fld });
      if (!site) continue; let cnt = site.den * cell * cell; cnt = Math.floor(cnt) + (r0 < cnt % 1 ? 1 : 0); if (!cnt) continue;
      // The ground's tilt here (from the cell's neighbours), so a stone off the vertex sits on the slope.
      const pe = pos(o + 1), pn = pos(o + g), ge = (len(pe) - rho) / cell, gn2 = (len(pn) - rho) / cell, ex = unit([pe[0] - p0[0], pe[1] - p0[1], pe[2] - p0[2]]), ny = unit([pn[0] - p0[0], pn[1] - p0[1], pn[2] - p0[2]]);
      const kw = site.kinds.reduce((t, k) => t + k[1], 0), wl = wk ? dep : id === 'wavecut' ? -e : Number.isFinite(shore) ? -shore : -99, moss = lab ? lab.moss * (wk ? 0 : 1) : STN_SNOW[id] && !wk ? 2 + STN_SNOW[id] : STN_WARM[id] && !wk ? -STN_WARM[id] : (STN_MOSS[id] || 0.12) * (wk ? 0 : 1) * (1 - site.wet); // dry country: no moss; under zero, how warm the rock and its varnish; over 1.5, snow on it (2 + how much)
      // A place's stones share a look (one rock, weathered alike): their tint from the field, a little of their own.
      const lith = lab ? lab.tone : stoneField(u0, 1);
      const put = (ox, oz, kind, v, dia, tint, child) => {
        if (ox < -cell || oz < -cell || ox > 2 * cell || oz > 2 * cell) return; const e0 = e + ge * ox + gn2 * oz, yaw = site.name === 'wavecut' && (kind === 'shelf' || kind === 'slab') ? lith * 3.14 + rnd() * .26 : rnd() * 6.2832;
        // Shapes vary past the models' own: stretched along, squat or tall, a little; rubble and fragments the most.
        const st = 1 + (kind === 'rubble' || child ? 0.45 : 0.25) * rnd(), sq = (0.82 + 0.3 * rnd()) / Math.sqrt(st), fl = kind === 'slab' || kind === 'shelf' ? 0.8 + 0.4 * rnd() : 0.75 + 0.45 * rnd();
        // Its up: mostly the ground's (a stone lies on the slope), a little the sky's, and tipped a little at random (more for the small and the broken).
        const gnn = unit(nn), tip = (child || kind === 'rubble' ? 0.28 : 0.1) * rnd(), ta = rnd() * 6.2832, Y = unit([up[0] * 0.3 + gnn[0] * 0.7 + (fr.e[0] * Math.cos(ta) + fr.n[0] * Math.sin(ta)) * tip, up[1] * 0.3 + gnn[1] * 0.7 + (fr.e[1] * Math.cos(ta) + fr.n[1] * Math.sin(ta)) * tip, up[2] * 0.3 + gnn[2] * 0.7 + (fr.e[2] * Math.cos(ta) + fr.n[2] * Math.sin(ta)) * tip]);
        const X0 = unit([fr.e[0] - Y[0] * dot(fr.e, Y), fr.e[1] - Y[1] * dot(fr.e, Y), fr.e[2] - Y[2] * dot(fr.e, Y)]), Z0 = [Y[1] * X0[2] - Y[2] * X0[1], Y[2] * X0[0] - Y[0] * X0[2], Y[0] * X0[1] - Y[1] * X0[0]], cy = Math.cos(yaw), sy = Math.sin(yaw);
        const X = [0, 1, 2].map((c) => (X0[c] * cy + Z0[c] * sy) * dia * st), Z = [0, 1, 2].map((c) => (Z0[c] * cy - X0[c] * sy) * dia * sq), Yd = Y.map((c) => c * dia * fl);
        // How deep it is set: the larger the deeper (an erratic half in the turf, a pebble on it), by the biome's habit; on a slope a little more.
        const sink = (site.name === 'outcrop' ? 0.12 : site.name === 'riverbed' || site.name === 'underwater' ? 0.06 : 0) + Math.min(0.12, Math.tan(slope / 57.29578) * 0.1) + (site.sink || 0) * sstep(0.4, 2.5, dia) * (0.4 + 0.6 * rnd());
        const pd = unit([p0[0] + ex[0] * ox + ny[0] * oz, p0[1] + ex[1] * ox + ny[1] * oz, p0[2] + ex[2] * ox + ny[2] * oz]), rr = R + e0, P = [pd[0] * rr - Yd[0] * sink - center[0], pd[1] * rr - Yd[1] * sink - center[1], pd[2] * rr - Yd[2] * sink - center[2]];
        const big = dia > 1.6 ? 1 : 0, key = kind + v + ':' + big; let gr = groups.get(key); if (!gr) groups.set(key, gr = { kind, v, big, arr: [] });
        gr.arr.push(P[0], P[1], P[2], (kind === 'cobble' || site.wet > 0.5 ? 4 : 9) + clamp(tint, 0, 0.99), X[0], X[1], X[2], Yd[0], Yd[1], Yd[2], Z[0], Z[1], Z[2], site.wet, site.algae || 0, moss < 0 ? moss * (0.7 + 0.3 * rnd()) : moss > 1.5 ? 2 + (moss - 2) * (0.75 + 0.25 * rnd()) : moss * (0.5 + rnd()), wl + (e - e0));
        if (dia > 0.5) hits.push(P[0] + center[0], P[1] + center[1], P[2] + center[2], dia * 0.42 * fl * (1 - sink * 0.6), dia * Math.max(st, 1), kind); };
      for (let m = 0; m < cnt; m++) {
        const ox = rnd() * cell, oz = rnd() * cell; let pk = rnd() * kw, kind = site.kinds[0][0]; for (const k of site.kinds) { pk -= k[1]; if (pk <= 0) { kind = k[0]; break; } }
        let dia; if (site.pick) { const pp = site.pick(rnd); kind = pp.kind; dia = pp.dia; } else dia = RGN.size(site.size, rnd()) * (kind === 'spire' ? 0.6 : 1); const v = Math.floor(rnd() * STN.VAR), tint = lith * 0.7 + rnd() * 0.3;
        put(ox, oz, kind, v, dia, tint, false);
        // A cluster: a few smaller stones about it (its fragments, or the heap it tops), of the same rock, nearer the larger it is.
        if (site.cluster && dia > 0.35 && rnd() < site.cluster) { const nk = 2 + Math.floor(rnd() * (dia > 1.5 ? 6 : 4));
          for (let c = 0; c < nk; c++) { const a = rnd() * 6.2832, r = dia * (0.55 + 1.6 * rnd() * rnd()), sd = dia * (0.15 + 0.45 * rnd() * rnd()); if (sd < 0.08) continue;
            put(ox + Math.cos(a) * r, oz + Math.sin(a) * r, kind === 'spire' ? 'block' : rnd() < 0.7 ? kind : 'rubble', Math.floor(rnd() * STN.VAR), sd, tint + (rnd() - 0.5) * 0.08, true); } } }
    }
    /* THE RIVERS' STONES, laid as the River Rock Lab lays a reach (waterlab.js reach): along each piece of a river's course
     * that crosses the tile, the bed's stones across the bed and the bank's on both sides, gathered at the toe of the bank,
     * to the recipe in use for its kind of water (a stream, a river, an estuary) or else the kind as the lab opens it. The
     * course is taken in steps of about 12 m, each with its own seed, so a stone is the same whichever tile is made first,
     * and each lies in one tile only. A stone is set on the ground as it is there: the bed's under the water, the bank's on
     * dry ground beside it; none where the river has become the sea or a lake. */
    // The river's character (planet.js: bedrock, gravel, meander, wetland) sets what its bed is made of: a bedrock reach's
    // stones larger and more of them, a meander's fewer and finer, a wetland channel's next to none (its banks reeds, not rock).
    const reachRecipe = (P, ch) => { const f = [null, [1.8, 1.5, 1.2], null, [0.6, 0.5, 0.6], [0.5, 0.15, 0.3]][ch]; return f ? { ...P, bedSize: P.bedSize * f[0], bedD: P.bedD * f[1], bankD: P.bankD * f[2] } : P; };
    if (REACH) { const HD = world.hydro.data, PC = HD.PCA, HN = HD.HS, m = 1 << L, wq = [0, 0, 0, 0], trad = edge * 0.75 + 8, sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
      for (let o = 0, pi = 0; o < PC.length; o += HN, pi++) {
        if (Math.hypot(PC[o + 13] - center[0], PC[o + 14] - center[1], PC[o + 15] - center[2]) > PC[o + 16] + trad + 14) continue;
        const A = [PC[o], PC[o + 1], PC[o + 2]], C = [PC[o + 3], PC[o + 4], PC[o + 5]], B = [PC[o + 6], PC[o + 7], PC[o + 8]], wa = PC[o + 11], wb = PC[o + 17], cls = PC[o + 18] || 0;
        const plen = Math.hypot(C[0] - A[0], C[1] - A[1], C[2] - A[2]) + Math.hypot(B[0] - C[0], B[1] - C[1], B[2] - C[2]), K = Math.max(1, Math.round(plen / 12)), seg = plen / K;
        const at = (t, c) => { const u = 1 - t; return u * u * A[c] + 2 * u * t * C[c] + t * t * B[c]; };
        for (let k = 0; k < K; k++) { const tm = (k + 0.5) / K, pm = [at(tm, 0), at(tm, 1), at(tm, 2)]; if (Math.hypot(pm[0] - center[0], pm[1] - center[1], pm[2] - center[2]) > trad + seg + 14) continue;
          const um = unit(pm), w = wa + (wb - wa) * tm * tm, wf = world.waterFacts(um[0], um[1], um[2]), kind = WLB.classify({ water: 3, width: w, tidal: wf.tidal }), P = reachRecipe(WLB.recipeFor(kind), HD.PCH ? HD.PCH[pi] : 0);
          const RR = WLB.reach(kind, P, w, seg, (world.p.seed * 7919 + pi * 131 + k) | 0), id = world.biome(um[0], um[1], um[2], Math.max(0.5, world.elev(um[0], um[1], um[2], 4)), 0, 4), cold = STN_SNOW[id] ? 2 + STN_SNOW[id] : 0;
          for (const st of RR.stones) { const t = (k + st.t) / K, u = 1 - t, c0 = [at(t, 0), at(t, 1), at(t, 2)], up0 = unit(c0), tn = [0, 1, 2].map((c) => 2 * u * (C[c] - A[c]) + 2 * t * (B[c] - C[c])), sd = unit(cross(up0, tn)), wt = wa + (wb - wa) * t * t;
            const nn = st.zone === 'bed' ? st.n * wt / w : Math.sign(st.n) * (wt / 2 + Math.abs(st.n) - w / 2), d = unit([c0[0] + sd[0] * nn, c0[1] + sd[1] * nn, c0[2] + sd[2] * nn]), fc = PL.dirFace(d[0], d[1], d[2]);
            if (fc[0] !== f || clamp(Math.floor((fc[1] + 1) / 2 * m), 0, m - 1) !== ix || clamp(Math.floor((fc[2] + 1) / 2 * m), 0, m - 1) !== iy) continue;
            // A bed that is dry (all of an ephemeral one, the outer bed of an intermittent one: the watercourse classes) keeps its
            // stones as a wet bed does, dry; its banks' are reckoned from the bed's bank-full level (the piece's), as there is no water.
            const wk2 = world.water(d[0], d[1], d[2], 0.6, wq), e0 = wq[1], bed = st.zone === 'bed', dryBed = bed && !wk2 && cls > 0, dep2 = dryBed ? 0 : wq[0] - e0, R2 = bed ? RR.bed : RR.bank;
            const ref = Number.isFinite(wq[3]) ? wq[3] : cls === 2 ? PC[o + 9] + (PC[o + 10] - PC[o + 9]) * t : NaN;
            if (bed ? (!dryBed && (!wk2 || dep2 > 2.2 || wk2 === 2)) : (wk2 !== 0 || !Number.isFinite(ref) || e0 - ref > R2.height + 0.6)) continue;
            // Some of the bed's stones stand out of the water, as a rocky reach's do: where the water is shallow enough for one of
            // the recipe's larger stones to break it, nearly half are made large enough to.
            let dia = st.dia; if (bed && !dryBed) { const need = Math.max(0.46, dep2 * 2.1), top = P.bedSize * Math.exp(1.2 * P.bedSpread) * 2.2; if (need <= top && rnd() < 0.45) dia = Math.max(dia, need * (0.95 + 0.5 * rnd())); }
            const hgt = bed ? 0 : Math.max(0, e0 - ref), wet = dryBed ? 0.15 : bed ? 1 : 1 - sm(hgt / 1.2), kd = dia === st.dia ? st.kind : WLB.rockKind(RR.bed.shapeOf(rnd()), dia), v = Math.floor(rnd() * STN.VAR), yaw = rnd() * 6.2832, lf = PL.frame(d);
            const stc = 1 + (kd === 'rubble' ? 0.45 : 0.25) * rnd(), sq = (0.82 + 0.3 * rnd()) / Math.sqrt(stc), fl = kd === 'slab' || kd === 'shelf' ? 0.8 + 0.4 * rnd() : 0.75 + 0.45 * rnd(), tip = (kd === 'rubble' ? 0.28 : 0.12) * rnd(), ta = rnd() * 6.2832;
            const Y = unit([0, 1, 2].map((c) => d[c] + (lf.e[c] * Math.cos(ta) + lf.n[c] * Math.sin(ta)) * tip)), ey = dot(lf.e, Y), X0 = unit([lf.e[0] - Y[0] * ey, lf.e[1] - Y[1] * ey, lf.e[2] - Y[2] * ey]), Z0 = cross(Y, X0), cy = Math.cos(yaw), sy = Math.sin(yaw);
            const X = [0, 1, 2].map((c) => (X0[c] * cy + Z0[c] * sy) * dia * stc), Z = [0, 1, 2].map((c) => (Z0[c] * cy - X0[c] * sy) * dia * sq), Yd = Y.map((c) => c * dia * fl), sink = bed && !dryBed ? 0.12 : 0.16, rr = R + e0;
            const Pp = [d[0] * rr - Yd[0] * sink - center[0], d[1] * rr - Yd[1] * sink - center[1], d[2] * rr - Yd[2] * sink - center[2]], moss = cold && !bed ? cold : bed ? 0 : R2.moss * (0.5 + rnd()) * (1 - 0.6 * wet), tint = R2.tone * 0.7 + rnd() * 0.3;
            const big = dia > 1.6 ? 1 : 0, key = kd + v + ':' + big; let gr = groups.get(key); if (!gr) groups.set(key, gr = { kind: kd, v, big, arr: [] });
            gr.arr.push(Pp[0], Pp[1], Pp[2], (kd === 'cobble' || wet > 0.5 ? 4 : 9) + clamp(tint, 0, 0.99), X[0], X[1], X[2], Yd[0], Yd[1], Yd[2], Z[0], Z[1], Z[2], wet, dryBed ? 0 : R2.algae, moss, dryBed ? -0.05 : bed ? dep2 : ref - e0);
            if (dia > 0.5) hits.push(Pp[0] + center[0], Pp[1] + center[1], Pp[2] + center[2], dia * 0.42 * fl * (1 - sink * 0.6), dia * Math.max(stc, 1), kd); } } } }
    const gs = [...groups.values()].map((q2) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q2.arr), gl.STATIC_DRAW); return { kind: q2.kind, v: q2.v, big: q2.big, buf, n: q2.arr.length / 17, vao: [null, null, null] }; });
    return { center, up, radius: edge * 0.75 + 8, g: gs, hits, n: gs.reduce((t, q2) => t + q2.n, 0), used: frame };
  }
  /** One group's drawing at a level of detail: the stone's mesh, and the copies (made when first asked for). */
  function stoneVao(g, lod) {
    if (g.vao[lod]) return g.vao[lod]; const M = STN.mesh.get(g.kind + g.v); if (!M) return null; const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, M[lod].b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 40, 36);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.buf); [[3, 4, 0], [4, 3, 16], [5, 3, 28], [6, 3, 40], [7, 4, 52]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 68, o); gl.vertexAttribDivisor(l, 1); });
    gl.bindVertexArray(null); return (g.vao[lod] = vao);
  }
  /** The tiles round the eye: those wanted, made a few a frame, the rest forgotten after a while. */
  function stoneTiles() {
    if (agl > 150 || anim && agl > 40 || !RGN) return []; stoneMeshes(); const R = world.R, u = unit(cam.pos), fr = PL.frame(u), L = clamp(Math.round(Math.log2(PI * R / 2 / 64)), 0, 24), edge = PL.tileEdge(R, L), rad = STN.R + edge * 0.5, nn = Math.ceil(rad / (edge * 0.8)), m = 1 << L, out = [], seen = new Set(), want = [];
    for (let j = -nn; j <= nn; j++) for (let i = -nn; i <= nn; i++) { const x = i * edge * 0.8, z = j * edge * 0.8, dd = Math.hypot(x, z); if (dd > rad + edge) continue; const a = dd / R, ca = Math.cos(a), sa = dd ? Math.sin(a) / dd : 0;
      const d = [u[0] * ca + (fr.e[0] * x + fr.n[0] * z) * sa, u[1] * ca + (fr.e[1] * x + fr.n[1] * z) * sa, u[2] * ca + (fr.e[2] * x + fr.n[2] * z) * sa], fc = PL.dirFace(d[0], d[1], d[2]);
      const ix = clamp(Math.floor((fc[1] + 1) / 2 * m), 0, m - 1), iy = clamp(Math.floor((fc[2] + 1) / 2 * m), 0, m - 1), key = fc[0] + '/' + L + '/' + ix + '/' + iy; if (seen.has(key)) continue; seen.add(key);
      const t = STN.tiles.get(key); if (t) { t.used = frame; out.push(t); } else want.push([dd, key, fc[0], L, ix, iy]); }
    want.sort((a, b) => a[0] - b[0]); const t0 = performance.now(); for (const w of want) { if (performance.now() - t0 > 6 && out.length) break; const t = makeStoneTile(w[2], w[3], w[4], w[5]); STN.tiles.set(w[1], t); out.push(t); }
    if (frame % 120 === 0) for (const [k, t] of STN.tiles) if (frame - t.used > 240) { stoneTileDrop(t); STN.tiles.delete(k); }
    return out;
  }
  // Reuse the rock shader and one instance buffer. Keep translations
  // relative to the batch centre so centimetre detail survives at planet scale.
  function drawGravel(u) {
    if (!world.roads || agl > 16 || !window.OzoneGroundcover) return;
    if (!G.grit) {
      const patch = window.OzoneGroundcover.patch('grit'), data = new Float32Array(patch.i.length * 10);
      patch.i.forEach((index,j) => {
        const a = index*8;
        data.set(patch.v.subarray(a,a+6),j*10);
        data[j*10+9] = patch.v[a+6]*(.8+.35*patch.v[a+7]);
      });
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      STN.mesh.set('grit0',[{ b, n: patch.i.length }]);
      G.grit = { kind:'grit', v:0, vao:[], buf:gl.createBuffer() };
    }
    const g = G.grit;
    if (g.roads !== world.roads || len(cam.pos.map((v,k)=>v-g.center[k])) > 5) {
      g.center = [...cam.pos]; g.roads = world.roads;
      const data = [];
      world.roads.gravelSites(unit(cam.pos),(up,h,dir,grade,r) => {
        const offset = up.map((v,k)=>v*(world.R+h+.004)-g.center[k]);
        const Y = unit(up.map((v,k)=>v-dir[k]*grade));
        const X = unit(cross(Y,dir)), Z = cross(X,Y);
        const size = .68+.56*r, c = size*Math.cos(r*83), s = size*Math.sin(r*83);
        data.push(...offset,8+r,...X.map((v,k)=>v*c+Z[k]*s),...Y.map(v=>v*size),
          ...Z.map((v,k)=>v*c-X[k]*s),0,0,0,-99);
      });
      g.n = data.length/17;
      gl.bindBuffer(gl.ARRAY_BUFFER,g.buf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
    }
    if (!g.n) return;
    gl.uniform3fv(u.uOff,g.center.map((v,k)=>v-cam.pos[k]));
    gl.uniform2f(u.uFade,9,13);
    gl.bindVertexArray(stoneVao(g,0));
    gl.drawArraysInstanced(gl.TRIANGLES,0,STN.mesh.get('grit0')[0].n,g.n);
  }
  let stoneList = [];
  function stoneDraw(VP, B, cull, sd, sunCol, now, A, H) {
    stoneList = stoneTiles(); if (!stoneList.length) { stats.stones = 0; return; } const u = G.rock.u; gl.useProgram(G.rock.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uSunCol, sunCol); setWx(u, A, H, now);
    gl.uniform2f(u.uFade, STN.R * 0.8, STN.R); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.gt); gl.uniform1i(u.uGT, 0); gl.uniform1f(u.uTexOn, G.texOn ? 1 : 0); gl.uniform3fv(u['uGAvg[0]'] || u.uGAvg, G.gavg); gl.uniform4fv(u['uGM[0]'] || u.uGM, G.gm);
    let n = 0; for (const t of stoneList) { const o = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]]; if (!t.n || cull(o, t.radius)) continue; const dt = Math.max(0, len(o) - t.radius); gl.uniform3fv(u.uOff, o);
      for (const g of t.g) { const lod = Math.max(0, (dt < 18 ? 0 : dt < 50 ? 1 : 2) - g.big), vao = stoneVao(g, lod); if (!vao) continue; gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, STN.mesh.get(g.kind + g.v)[lod].n, g.n); n += g.n; } }
    drawGravel(u);
    gl.bindVertexArray(null); stats.stones = n;
  }
  /** Into the sun's shadow map (SHADOWS): the stones it covers, coarse. */
  function stoneShadow(M, near) {
    if (!stoneList.length) return; const u = G.rockD.u; gl.useProgram(G.rockD.p); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform3fv(u.uCam, cam.pos); gl.uniform2f(u.uFade, STN.R * 0.8, STN.R);
    for (const t of stoneList) { const o = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]]; if (!t.n || !near(o, t.radius)) continue; gl.uniform3fv(u.uOff, o);
      for (const g of t.g) { const lod = Math.min(2, 1 + (len(o) > 60 ? 1 : 0) - g.big), vao = stoneVao(g, Math.max(0, lod)); if (!vao) continue; gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, STN.mesh.get(g.kind + g.v)[Math.max(0, lod)].n, g.n); } }
  }
  /** The top of a stone under a direction (m above the sea), or -Infinity: to stand on. A stone's top is taken as a dome
   *  over the middle of it (its height from the mesh, less what is sunk). */
  function stoneTop(u) {
    let best = -Infinity; if (!STN.on) return best; const R = world.R, p = [u[0] * R, u[1] * R, u[2] * R];
    for (const t of STN.tiles.values()) { const dx = t.center[0] - p[0], dy = t.center[1] - p[1], dz = t.center[2] - p[2]; if (dx * dx + dy * dy + dz * dz > (t.radius + 6) * (t.radius + 6)) continue;
      for (let i = 0; i < t.hits.length; i += 6) { const hx = t.hits[i] - p[0], hy = t.hits[i + 1] - p[1], hz = t.hits[i + 2] - p[2], up = hx * u[0] + hy * u[1] + hz * u[2], r2 = hx * hx + hy * hy + hz * hz - up * up, rad = t.hits[i + 3]; if (r2 > rad * rad) continue;
        const M = STN.mesh.get(t.hits[i + 5] + '0'), h = (M ? M.h : 0.6) * t.hits[i + 4] * 0.72, top = len([t.hits[i], t.hits[i + 1], t.hits[i + 2]]) - R + h * Math.sqrt(1 - r2 / (rad * rad)); if (top > best) best = top; } }
    return best;
  }
  /* ------------------------------------------------------------------------------------------------ rock formations
   * The planet's geology where it shows (planetgeology.js decides from the planet's seed; lithos.js, the Geological Studio's
   * engine, makes the rock): cliffs of the province's rock along steep ground, outcrops and tors on knolls, far more in bare
   * country than under forest. Asked of tiles about 200 m across within GEO.R of the eye (walking, driving or flying low);
   * each exposure is made by a worker (lithos-worker.js), set into the planet's true ground, then drawn in its three levels of
   * detail with its own colours, lit, shadowed and hazed like the rest. Walking, a low ledge is stepped onto and stood on (as
   * the stones are); a face higher than a step stops you. */
  const PGEO = window.OzonePlanetGeology, LITH = window.OzoneLithos, GEO_PHONE = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  /* THE ENVIRONMENT (experimental, planetenv.js): a diagnostic colouring of the ground by one attribute, the structural geology
   * for the rock formations, and hybrid routing for the rivers. All off by default, and with all off the planet is drawn,
   * and its rivers worked out, exactly as before. Any of them on asks the hydrology for its drainage fields. */
  const PENV = window.OzonePlanetEnv, ENV = { layer: lsGet('ozone.planetEnvLayer') || 'off', cache: new Map(), asked: 0, answered: 0, hits: 0, wms: 0, at: 0, ms: 0, n: 0 };
  if (!PENV || (ENV.layer !== 'off' && !PENV.LAYERS[ENV.layer])) ENV.layer = 'off';
  /* The switches are the PLANET's settings (world.p: geo, route, incise, evolve, gbio — set on the start screen, kept with
   * the planet and with any square landed on it), not this device's: ENV holds only the layer. */
  const GEO_FLAGS = { struct: 'geo', hybrid: 'route', incise: 'incise', evolve: 'evolve', biome: 'gbio' };
  const envFlag = (k) => !!(world && world.p[GEO_FLAGS[k]] > 0);
  /** The world's settings from its planet (and the layer); true if the rivers must be worked out again. */
  function envWorld() {
    if (!world || !PENV) return false; const ho = PL.hydroOptionsFor(world.p); if (ENV.layer !== 'off') ho.fields = true; const need = !!ho.fields;
    const changed = JSON.stringify(world.hydroOptions) !== JSON.stringify(ho); world.setHydroOptions(ho); if (need) PENV.attach(world, PL, ho); else { world.setErodibility(null); world.setGeoBiome(null); } world.geoMode = envFlag('struct') ? 'structural' : null; return changed;
  }
  /** A tile's ground coloured by the diagnostic layer (after buildTile): the land's vertices only; the shader still lights it. */
  function envTint(b, L) {
    const env = world.env; if (!env) return; const t0 = performance.now(), F = new Float32Array(b.data), U8 = new Uint8Array(b.data), I8 = new Int8Array(b.data), S = PL.VERT_BYTES, FW = S / 4, n = b.data.byteLength / S, R = world.R, a = {}, d = [0, 0, 0];
    for (let o = 0; o < n; o++) { const q = o * S; if (I8[q + 19] & 7) continue; const x = F[o * FW] + b.center[0], y = F[o * FW + 1] + b.center[1], z = F[o * FW + 2] + b.center[2], r = Math.hypot(x, y, z); d[0] = x / r; d[1] = y / r; d[2] = z / r;
      const e = r - R; if (e <= 0) continue; const up = (I8[q + 16] * d[0] + I8[q + 17] * d[1] + I8[q + 18] * d[2]) / 127, c = PENV.colour(ENV.layer, env.attributes(d, e, Math.acos(clamp(up, -1, 1)) * 180 / PI, 0, a)); if (!c) continue;
      U8[q + 20] = Math.round(c[0]); U8[q + 21] = Math.round(c[1]); U8[q + 22] = Math.round(c[2]); U8[q + 23] = 0; }
    ENV.ms += performance.now() - t0; ENV.n++;
  }
  /* The diagnostic's colours for a tile, from the water worker when it keeps the world (planetworker.js TINT), else here.
   * Each tile's answer is cached under the environment's version, the water's generation, the layer and the tile, so a
   * tile made again (as the view moves back) is coloured at once; an answer that comes back for a tile since made again,
   * another layer or another water generation is dropped (the key no longer matches). */
  const ENV_CACHE = 400;
  function envTintPlan(b, L, key) {
    if (!(HY.worker && HY.kept === HY.gen && HY.kept >= 0)) { envTint(b, L); return null; } const ck = PENV.ENV_VERSION + '|' + HY.kept + '|' + ENV.layer + '|' + key, hit = ENV.cache.get(ck);
    if (hit) { ENV.hits++; ENV.cache.delete(ck); ENV.cache.set(ck, hit); envTintApply(b.data, hit.idx, hit.rgb); return null; }
    const F = new Float32Array(b.data), I8 = new Int8Array(b.data), S = PL.VERT_BYTES, FW = S / 4, n = b.data.byteLength / S, idx = [], pos = [], slope = [];
    for (let o = 0; o < n; o++) { const q = o * S; if (I8[q + 19] & 7) continue; const x = F[o * FW] + b.center[0], y = F[o * FW + 1] + b.center[1], z = F[o * FW + 2] + b.center[2], r = Math.hypot(x, y, z); if (r <= world.R) continue;
      const up = (I8[q + 16] * x + I8[q + 17] * y + I8[q + 18] * z) / (127 * r); idx.push(o); pos.push(x, y, z); slope.push(Math.acos(clamp(up, -1, 1)) * 180 / PI); }
    return { ck, key, idx: Int32Array.from(idx), pos: Float32Array.from(pos), slope: Float32Array.from(slope) };
  }
  function envTintApply(data, idx, rgb) { const U8 = new Uint8Array(data), S = PL.VERT_BYTES; for (let i = 0; i < idx.length; i++) { if (!rgb[i * 4 + 3]) continue; const q = idx[i] * S; U8[q + 20] = rgb[i * 4]; U8[q + 21] = rgb[i * 4 + 1]; U8[q + 22] = rgb[i * 4 + 2]; U8[q + 23] = 0; } }
  function envTintAsk(t, b, ask) { if (!ask.idx.length) return; t.envReq = ask.ck; t.envData = b.data; t.envIdx = ask.idx; ENV.asked++; HY.worker.postMessage({ t: 'tint', gen: HY.kept, key: ask.ck, tile: ask.key, layer: ENV.layer, pos: ask.pos, slope: ask.slope }, [ask.pos.buffer, ask.slope.buffer]); }
  function envTintReply(m) {
    if (m.stale) return; ENV.answered++; ENV.wms += m.ms || 0; const t = tiles.get(m.tile); if (!t || t.envReq !== m.key || !t.envData) return; // made again since, or another layer: dropped
    ENV.cache.set(m.key, { idx: t.envIdx, rgb: m.rgb }); while (ENV.cache.size > ENV_CACHE) ENV.cache.delete(ENV.cache.keys().next().value);
    envTintApply(t.envData, t.envIdx, m.rgb); gl.bindBuffer(gl.ARRAY_BUFFER, t.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, t.envData); gl.bindBuffer(gl.ARRAY_BUFFER, null); t.envData = null; t.envReq = null;
  }
  function envLegend() {
    const box = $p('gvEnvLegend'); if (!box) return; if (!PENV || ENV.layer === 'off') { box.innerHTML = ''; return; } const lg = PENV.legend(ENV.layer), sw = (c) => `rgb(${c.map(Math.round).join(',')})`;
    const label = `<b>${PENV.LAYERS[ENV.layer]}</b>${/proxy|potential|Drained/.test(PENV.LAYERS[ENV.layer]) ? ' <i>(a proxy, not a measurement)</i>' : ''}`;
    if (Array.isArray(lg)) box.innerHTML = label + lg.map(([t, c]) => `<span><i style="background:${sw(c)}"></i>${t}</span>`).join('');
    else box.innerHTML = label + `<span class="gv-envramp"><em>${lg.low}</em><i style="background:linear-gradient(90deg,${lg.stops.map(sw).join(',')})"></i><em>${lg.high}</em></span>`;
  }
  const fmt = (v, k) => (isFinite(v) ? v.toFixed(k == null ? 1 : k) : '—');
  /** What is at the middle of the view (or where the brush is): the attributes, for the inspector. */
  function envInspect(force) {
    const out = $p('gvEnvInspect'); if (!out || !world || !PENV || !world.env) return; const now = performance.now(); if (!force && now - ENV.at < 600) return; ENV.at = now;
    const sec = out.closest('details'); if (!force && sec && !sec.open) return; const d = hover || marker || pickAt(cv.clientWidth / 2, cv.clientHeight / 2) || unit(cam.pos), a = world.env.sample(d), ll = PL.latLon(d);
    out.textContent = `${marker && !hover ? 'Marked spot · ' : ''}${fmt(ll[0], 4)}°, ${fmt(ll[1], 4)}° · ${fmt(a.e)} m${a.e <= 0 ? ' (under water: the bed)' : ''} · slope ${fmt(a.slope)}°\n${a.provinceName} · ${a.lithology}${isFinite(a.dip) && a.dip > 0 ? ` · dip ${fmt(a.dip, 0)}° toward ${fmt(a.dipDir, 0)}°` : ''}\n` +
      `fracture ${fmt(a.fracture, 2)} · erodibility ${fmt(a.erodibility, 2)} · permeability ${fmt(a.permeability, 2)}\nregolith ${fmt(a.regolith)} m (proxy) · ${a.surficialName} · exposure ${fmt(a.exposure, 2)}\n` +
      (a.lake >= 0 ? `lake basin: holds ${fmt(a.lakeHeld / 1e3, 0)} of ${fmt(a.lakeCapacity / 1e3, 0)} thousand m³ (nominal runoff)${a.lakeSpillsTo >= 0 ? ', spills to another lake' : ''}\n` : '') + (a.hydro ? `drained ${fmt(a.area / 1e4, 1)} ha · above drainage ${fmt(a.hand)} m · wetness ${fmt(a.twi)}\ndepth to water ${fmt(a.dtw)} m (proxy) · wetland ${fmt(a.wetland, 2)} (proxy)\n${a.soilName} (proxy)` : 'drainage fields: being worked out') + `\nproxies from the planet's own ground, climate and drainage; not measured or calibrated`;
  }
  function envSet(o) {
    if ('layer' in o) { ENV.layer = o.layer; lsSet('ozone.planetEnvLayer', ENV.layer); }
    if (world) { const q = {}; for (const k in GEO_FLAGS) if (k in o) q[GEO_FLAGS[k]] = k === 'evolve' ? (o[k] ? (world.p.evolve > 0 ? world.p.evolve : 1) : 0) : (o[k] ? 1 : 0);
      if (Object.keys(q).length) { Object.assign(world.p, PL.normalize({ ...world.p, ...q })); if (pick.seed === world.p.seed) { pick = PL.normalize({ ...pick, ...q }); lsSet(STORE, JSON.stringify(pick)); } } }
    if ($p('gvEnvLayer')) { $p('gvEnvLayer').value = ENV.layer; for (const [k, id] of [['struct', 'gvEnvStruct'], ['hybrid', 'gvEnvHybrid'], ['incise', 'gvEnvIncise'], ['evolve', 'gvEnvEvolve'], ['biome', 'gvEnvBiome']]) $p(id).checked = envFlag(k); }
    if (!world) return; const again = envWorld(); envLegend(); geoDrop(); redraw(); if (MAP.open) MAP.dirty = true; if ('biome' in o) forestRedo(); if (again) waterAsk(); envInspect(true);
  }
  const GEO = { on: !!(PGEO && LITH) && lsGet('ozone.planetGeology') !== 'off', R: GEO_PHONE ? 420 : 650, tiles: new Map(), assets: new Map(), q: [], workers: null, seq: 0, stand: null, last: null, failed: 0 };
  function geoWorkers() {
    if (GEO.workers) return GEO.workers; GEO.workers = [];
    if (typeof Worker === 'function') for (let i = 0; i < (GEO_PHONE ? 1 : 2); i++) { try { const w = new Worker('lithos-worker.js'); w.job = null; w.onmessage = (ev) => geoReply(w, ev.data); w.onerror = () => { w.dead = true; w.job = null; }; GEO.workers.push(w); } catch (e) { break; } }
    return GEO.workers;
  }
  /** The tiles round the eye: new ones are given their sites (planetgeology.js, deterministic per tile) and their exposures queued. */
  function geoTiles() {
    if (!GEO.on || !world || agl > 450 || (anim && agl > 60)) return; const R = world.R, u = unit(cam.pos), fr = PL.frame(u), L = clamp(Math.round(Math.log2(PI * R / 2 / 200)), 0, 24), edge = PL.tileEdge(R, L), nn = Math.ceil(GEO.R / (edge * 0.8)), m = 1 << L, PG0 = PGEO.of(world, PL), seen = new Set(), fd = [0, 0, 0];
    for (let j = -nn; j <= nn; j++) for (let i = -nn; i <= nn; i++) { const x = i * edge * 0.8, z = j * edge * 0.8, dd = Math.hypot(x, z); if (dd > GEO.R + edge) continue; const a = dd / R, ca = Math.cos(a), sa = dd ? Math.sin(a) / dd : 0;
      const d = [u[0] * ca + (fr.e[0] * x + fr.n[0] * z) * sa, u[1] * ca + (fr.e[1] * x + fr.n[1] * z) * sa, u[2] * ca + (fr.e[2] * x + fr.n[2] * z) * sa], fc = PL.dirFace(d[0], d[1], d[2]);
      const ix = clamp(Math.floor((fc[1] + 1) / 2 * m), 0, m - 1), iy = clamp(Math.floor((fc[2] + 1) / 2 * m), 0, m - 1), key = fc[0] + '/' + L + '/' + ix + '/' + iy; if (seen.has(key)) continue; seen.add(key);
      let t = GEO.tiles.get(key); if (!t) { const c = PL.faceDir(fc[0], (ix + 0.5) / m * 2 - 1, (iy + 0.5) / m * 2 - 1, fd).slice(); t = { key, sites: PG0.sitesIn(c, edge / 2, world.p.seed + '/' + key), ids: [] }; GEO.tiles.set(key, t);
        for (const site of t.sites) GEO.q.push({ site, tile: key }); }
      t.used = frame; }
    if (frame % 90 === 0) for (const [k, t] of GEO.tiles) if (frame - t.used > 300) { for (const id of t.ids) geoAssetDrop(id); GEO.tiles.delete(k); GEO.q = GEO.q.filter((j) => j.tile !== k); }
    geoSend();
  }
  /** Hand the nearest waiting exposures to idle workers (or make one here, if workers cannot be had). */
  function geoSend() {
    if (!GEO.q.length) return; const W = geoWorkers(), p = unit(cam.pos); GEO.q.sort((a, b) => dot(b.site.dir, p) - dot(a.site.dir, p));
    for (const w of W.length ? W : [null]) { if (w && (w.job || w.dead)) continue; const job = GEO.q.shift(); if (!job) return; if (!GEO.tiles.has(job.tile)) continue;
      const s = job.site, half = Math.max(s.length, s.depth) * 0.85 + 12, hf = PGEO.of(world, PL).heightfield(s.dir, half, 33, s.tilt); let ex; try { ex = PGEO.exposures(s, LITH, hf, { quality: 16 }); } catch (e) { continue; }
      for (const e of ex) { const id = ++GEO.seq, msg = { id, action: 'generate', exposure: e, heightfield: hf, bake: true, lod: GEO_PHONE ? { cell: 0.5 } : {} };
        if (w) { w.job = { id, site: s, tile: job.tile }; w.postMessage(msg); break; } // one at a time each; the rest of a long cliff waits its turn
        try { const a = LITH.generatePlanned(e, { heightfield: hf }), lods = LITH.makeLODs(a, msg.lod); for (const l of lods) { const t = LITH.bakeTalus(l); if (t) l.parts = l.parts.concat([t]); } geoAdd({ origin: a.origin, heading: a.heading, bounds: a.bounds, lods }, s, job.tile); } catch (er) { GEO.failed++; } }
      if (!w) return; }
  }
  function geoReply(w, m) {
    const job = w.job; w.job = null; if (!job || m.id !== job.id) return; if (!m.ok) { GEO.failed++; console.warn('[planet] a rock formation was not made: ' + m.error); } else if (GEO.tiles.has(job.tile) && active) geoAdd(m.value, job.site, job.tile); geoSend();
  }
  /** An exposure made: its levels to the GPU (one mesh each), where it stands on the planet, and its tops to stand on. */
  function geoAdd(v, site, tile) {
    const F = PGEO.of(world, PL).localFrame(site.dir, site.tilt), ch = Math.cos(v.heading), sh = Math.sin(v.heading), o = v.origin;
    const X = [F.e[0] * ch + F.s[0] * sh, F.e[1] * ch + F.s[1] * sh, F.e[2] * ch + F.s[2] * sh], Y = F.u, Z = [-F.e[0] * sh + F.s[0] * ch, -F.e[1] * sh + F.s[1] * ch, -F.e[2] * sh + F.s[2] * ch];
    const O = [F.o[0] + F.e[0] * o[0] + F.u[0] * o[1] + F.s[0] * o[2], F.o[1] + F.e[1] * o[0] + F.u[1] * o[1] + F.s[1] * o[2], F.o[2] + F.e[2] * o[0] + F.u[2] * o[1] + F.s[2] * o[2]];
    const c = v.bounds.center, center = [O[0] + X[0] * c[0] + Y[0] * c[1] + Z[0] * c[2], O[1] + X[1] * c[0] + Y[1] * c[1] + Z[1] * c[2], O[2] + X[2] * c[0] + Y[2] * c[1] + Z[2] * c[2]];
    const lods = v.lods.map((l) => { let nv = 0, ni = 0; for (const p of l.parts) { nv += p.p.length / 3; ni += p.i.length; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Uint8Array(nv * 4), I = new Uint32Array(ni); let bv = 0, bi = 0;
      for (const p of l.parts) { P.set(p.p, bv * 3); N.set(p.n, bv * 3); C.set(p.c, bv * 4); for (let k = 0; k < p.i.length; k++) I[bi + k] = p.i[k] + bv; bv += p.p.length / 3; bi += p.i.length; }
      const vao = gl.createVertexArray(), bufs = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer(), gl.createBuffer()]; gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ARRAY_BUFFER, N, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[2]); gl.bufferData(gl.ARRAY_BUFFER, C, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[3]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, bufs, n: ni }; });
    // Its tops, from the coarsest level: the highest rock in each metre of its plan, in its own coordinates.
    const L2 = v.lods[v.lods.length - 1], b = v.bounds, cell = 1, gx0 = Math.floor(b.min[0]), gz0 = Math.floor(b.min[2]), gw = Math.ceil(b.max[0]) - gx0 + 1, gh = Math.ceil(b.max[2]) - gz0 + 1, top = new Float32Array(gw * gh).fill(-Infinity);
    for (const p of L2.parts) for (let k = 0; k < p.p.length; k += 3) { const gi = Math.floor((p.p[k] - gx0) / cell), gj = Math.floor((p.p[k + 2] - gz0) / cell), q = gj * gw + gi; if (gi >= 0 && gj >= 0 && gi < gw && gj < gh && p.p[k + 1] > top[q]) top[q] = p.p[k + 1]; }
    const id = site.id + '#' + v.heading.toFixed(3) + ':' + o.map((x) => x.toFixed(1)).join(','), A = { id, tile, m: new Float32Array([...X, ...Y, ...Z]), X, Y, Z, O, center, radius: b.radius, lods, lod: 1, top: { g: top, gw, gh, x0: gx0, z0: gz0 }, prov: site.province, preset: site.preset };
    geoAssetDrop(id); GEO.assets.set(id, A); const t = GEO.tiles.get(tile); if (t) t.ids.push(id);
  }
  function geoAssetDrop(id) { const A = GEO.assets.get(id); if (!A) return; for (const l of A.lods) { gl.deleteVertexArray(l.vao); for (const b of l.bufs) gl.deleteBuffer(b); } GEO.assets.delete(id); }
  function geoDrop() { for (const id of [...GEO.assets.keys()]) geoAssetDrop(id); GEO.tiles.clear(); GEO.q = []; for (const w of GEO.workers || []) w.job = null; GEO.stand = null; GEO.last = null; }
  let geoList = [];
  function geoDraw(VP, B, cull, sd, sunCol, now, A, H) {
    geoTiles(); geoList = []; if (!GEO.assets.size) { stats.geology = 0; return; } const g = G.geo.u; gl.useProgram(G.geo.p); gl.uniformMatrix4fv(g.uVP, false, VP); gl.uniform3fv(g.uSunDir, sd); gl.uniform3fv(g.uSunCol, sunCol); gl.uniform3fv(g.uUpDir, B.u); setWx(g, A, H, now); gl.uniform4f(g.uMat, 0.18, 14, 0, 0);
    let n = 0; for (const a of GEO.assets.values()) { const o = [a.center[0] - cam.pos[0], a.center[1] - cam.pos[1], a.center[2] - cam.pos[2]], dd = Math.max(0, len(o) - a.radius); if (dd > GEO.R * 1.3 || cull(o, a.radius)) continue;
      const want = Math.min(2, (dd < 45 ? 0 : dd < 160 ? 1 : 2) + (GEO_PHONE ? 1 : 0)); a.lod = want; const l = a.lods[want]; geoList.push(a);
      gl.uniformMatrix3fv(g.uM, false, a.m); gl.uniform3fv(g.uOff, [a.O[0] - cam.pos[0], a.O[1] - cam.pos[1], a.O[2] - cam.pos[2]]); gl.bindVertexArray(l.vao); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, 0); n++; }
    gl.bindVertexArray(null); stats.geology = n;
  }
  /** Into the sun's shadow map: the formations it covers, coarse. */
  function geoShadow(M, near) {
    if (!geoList.length || !G.figD) return; const u = G.figD.u; gl.useProgram(G.figD.p); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform3fv(u.uCam, cam.pos); if (u.uCloud) gl.uniform4f(u.uCloud, 0, 0, 0, 0);
    for (const a of geoList) { if (GEO.assets.get(a.id) !== a) continue; const o = [a.center[0] - cam.pos[0], a.center[1] - cam.pos[1], a.center[2] - cam.pos[2]]; if (!near(o, a.radius)) continue; const l = a.lods[Math.min(2, Math.max(1, a.lod))];
      gl.uniformMatrix3fv(u.uM, false, a.m); gl.uniform3fv(u.uOff, [a.O[0] - cam.pos[0], a.O[1] - cam.pos[1], a.O[2] - cam.pos[2]]); gl.bindVertexArray(l.vao); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, 0); }
  }
  /** The top of the rock under a direction (m above the sea), or -Infinity. */
  function geoTop(u) {
    let best = -Infinity; if (!GEO.on || !GEO.assets.size) return best; const R = world.R, p = [u[0] * R, u[1] * R, u[2] * R];
    for (const a of GEO.assets.values()) { const dx = a.center[0] - p[0], dy = a.center[1] - p[1], dz = a.center[2] - p[2], up = dx * u[0] + dy * u[1] + dz * u[2]; if (dx * dx + dy * dy + dz * dz - up * up > (a.radius + 2) * (a.radius + 2)) continue;
      const v = [p[0] - a.O[0], p[1] - a.O[1], p[2] - a.O[2]], x = dot(v, a.X), z = dot(v, a.Z), T = a.top, gi = Math.floor(x - T.x0), gj = Math.floor(z - T.z0); if (gi < 0 || gj < 0 || gi >= T.gw || gj >= T.gh) continue;
      const y = T.g[gj * T.gw + gi]; if (!(y > -Infinity)) continue; const P = [a.O[0] + a.X[0] * x + a.Y[0] * y + a.Z[0] * z, a.O[1] + a.X[1] * x + a.Y[1] * y + a.Z[1] * z, a.O[2] + a.X[2] * x + a.Y[2] * y + a.Z[2] * z], h = len(P) - R; if (h > best) best = h; }
    return best;
  }
  const FO = window.OzoneForest, FCAP = { range: 5000, cells: 900, instances: 1400000, flight: 6, uploads: 3, queue: 64 };
  const FL = { on: !!FO && (lsGet('ozone.forestLayer') === '1' || /[?&]forest=1/.test(location.search)), cells: new Map(), gen: 0, worker: null, flying: 0, geom: null, imp: null, debug: 0, preset: FO ? { ...FO.TIERS } : null, range: FCAP.range,
    tot: { made: 0, genMs: 0, uploadMs: 0, uploads: 0, freed: 0, dropped: 0 }, s: {} };
  const archKey = (a) => pkey([1, a[1], a[2], a[3], a[4]]);
  function forestWorld() {
    if (!FL.on || !world) return; FL.gen++; FL.geom = FO.sphereGeometry(PL, world); FL.flying = 0;
    const edits = world.edits.map((s) => ({ ...s }));
    if (!FL.worker && !FL.noWorker) { try { FL.worker = new Worker('forestworker.js'); FL.worker.onmessage = (ev) => { const m = ev.data; if (m.t !== 'cell') return; FL.flying = Math.max(0, FL.flying - 1); if (m.gen !== FL.gen || !FL.on) { FL.tot.dropped++; return; } FL.tot.genMs += m.ms; FL.tot.made++; m.cell.texels = m.texels; m.cell.valid = m.valid; (FL.arrived = FL.arrived || []).push(m.cell); };
      FL.worker.onerror = (e) => { console.warn('[forest] the worker failed; cells are made on the page instead: ' + (e.message || e)); try { FL.worker.terminate(); } catch (x) { /* gone */ } FL.worker = null; FL.noWorker = true; FL.flying = 0; for (const [k, c] of FL.cells) if (c.wait) FL.cells.delete(k); }; } catch (e) { FL.noWorker = true; } }
    if (FL.worker) FL.worker.postMessage({ t: 'world', p: world.p, edits, gen: FL.gen, water: world.hydro ? world.hydro.data : null, evo: world.evolution ? world.evolution.data : null, ho: world.hydroOptions }); else { const source = FO.planetSource(PL, world); FL.local = { source, provider: FO.makeProvider(FL.geom, source, { cache: 64 }) }; }
  }
  /* The rivers and lakes: worked out by a worker (planetworker.js) once the planet is open, and again after its ground has
   * been shaped. Until they come, the ground is drawn without them; then everything is drawn again, a tile at a time. */
  const HY = { worker: null, gen: 0, none: false, ms: 0, kept: -1 };
  function waterAsk() {
    if (!world) return; const gen = ++HY.gen, w = world, done = (D, evo) => { if (gen !== HY.gen || world !== w) return; const had = !!world.evolution; world.setEvolution(evo || null); world.setWater(D); redraw(); bridgesBuild(); if (had || evo) forestRedo(); }; // the trees stand on the evolved ground
    if (!HY.worker && !HY.none) { try { HY.worker = new Worker('planetworker.js'); HY.worker.onmessage = (ev) => { const m = ev.data; if (m.t === 'water') { HY.ms = m.ms; if (HY.cb) HY.cb(m); } else if (m.t === 'tint') envTintReply(m); };
      HY.worker.onerror = (e) => { console.warn('[planet] the water worker failed; the rivers are worked out on the page instead: ' + (e.message || e)); try { HY.worker.terminate(); } catch (x) { /* gone */ } HY.worker = null; HY.none = true; if (HY.cb) HY.cb(null); }; } catch (e) { HY.none = true; } }
    const local = () => setTimeout(() => { if (gen !== HY.gen || world !== w) return; const r = PL.prepareWater(w, w.hydroOptions, PENV); done(r.D, r.evo); }, 60); // as the worker makes it (planet.js prepareWater)
    if (HY.worker) { HY.cb = (m) => { if (!m) local(); else if (m.gen === gen) { HY.kept = m.kept ? gen : -1; ENV.cache.clear(); done(m.D, m.evo); } }; HY.worker.postMessage({ t: 'water', p: world.p, edits: world.edits.map((s) => ({ ...s })), gen, ho: world.hydroOptions, keep: !!world.hydroOptions.fields }); } else local();
  }
  function forestFree(c) { if (c.buf) { gl.deleteBuffer(c.buf); FL.tot.freed++; } }
  /** Forget the cells within `reach` metres of d (all of them, with no d): what was done to the ground there is theirs to obey. */
  function forestRedo(d, reach) { if (!FL.on) return; forestWorld(); for (const [k, c] of FL.cells) { if (d && c.center) { const R = world.R, x = c.center[0] - d[0] * R, y = c.center[1] - d[1] * R, z = c.center[2] - d[2] * R, q = c.radius + reach + world.peak; if (x * x + y * y + z * z > q * q) continue; } forestFree(c); FL.cells.delete(k); } FL.arrived = []; }
  function forestOff() { for (const c of FL.cells.values()) forestFree(c); FL.cells.clear(); FL.arrived = []; FL.flying = 0; if (FL.worker) { FL.worker.terminate(); FL.worker = null; } FL.local = null; FL.s = {}; }
  function forestSet(on) { on = !!on && !!FO; if (on === FL.on) return; FL.on = on; lsSet('ozone.forestLayer', on ? '1' : '0'); for (const c of chunks.values()) dropChunk(c); chunks.clear(); for (const t of tiles.values()) t.stale = true; if (on) { protos.size ? growForest() : growAll(); forestWorld(); } else forestOff(); if ($p('gvForest')) $p('gvForest').checked = on; forestHud(); }
  /** The kinds of tree the forest's texels can name, added to what is grown. */
  function growForest() { if (!FO || !nursery()) return; let added = 0; for (const a of FO.ARCHETYPES) { const e = [1, a[1], a[2], a[3], a[4]], k = pkey(e); if (!protos.has(k)) { protos.set(k, { key: k, e, ready: false, h: a[5], kind: a[6] }); growing.push(k); added++; } } if (added && grown) { grown = false; FL.imp = null; setTimeout(growStep, 30); } }
  function forestTake(c) {
    const t0 = performance.now(); { let h = 0; const a = new Uint32Array(c.data.buffer, 0, c.data.length); for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); c.sum = h >>> 0; } // what was made, in one number: the same cell made again must give the same
    c.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, c.buf); gl.bufferData(gl.ARRAY_BUFFER, c.data, gl.STATIC_DRAW); c.bytes = c.data.byteLength; c.data = null; c.used = frame;
    c.tall = c.groups.reduce((m, g) => Math.max(m, FO.ARCHETYPES[g.arch][5] * 1.2), 0); c.basis = new Float32Array([c.east[0], c.east[1], c.east[2], c.up[0], c.up[1], c.up[2], c.north[0], c.north[1], c.north[2]]); c.tier = new Int8Array(32 * FO.BLOCKS * FO.BLOCKS).fill(-1);
    // Where each drawing block's middle is, from the cell's: its trees are judged for size on the screen from there.
    const B = FO.BLOCKS, pt = { p: [0, 0, 0], up: [0, 0, 0] }, mid = (c.base + c.top) / 2; c.bc = new Float32Array(B * B * 3); for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { FL.geom.point(c.f, c.ix + (i + 0.5) / B, c.iy + (j + 0.5) / B, pt); for (let q = 0; q < 3; q++) c.bc[(j * B + i) * 3 + q] = pt.p[q] + pt.up[q] * mid - c.center[q]; }
    FL.cells.set(c.key, c); FL.tot.uploadMs += performance.now() - t0; FL.tot.uploads++;
  }
  /** The pictures of each kind of tree, from its light model: the far tier's quad. Three views (side, 45° up, overhead),
   *  each as colour and as facing (see IMP_VS). */
  function forestBake() {
    const N = 208, C = IMP_C, fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), one = gl.createBuffer(), tiles = new Float32Array(C * C * 4), spans = new Float32Array(C * C).fill(0.5), W = N * C, Hh = N * C * 3, q = Math.SQRT1_2;
    const texs = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA8, W, Hh); return t; }); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, Hh); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.bindBuffer(gl.ARRAY_BUFFER, one); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 0, 1, 0, 0]), gl.STATIC_DRAW); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 0);
    const u = G.plant.u; gl.useProgram(G.plant.p); gl.uniformMatrix3fv(u.uB, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])); gl.uniform3f(u.uSunDir, 0, 1, 0); gl.uniform3f(u.uSunCol, 1, 1, 1); gl.uniform3f(u.uUpDir, 0, 1, 0);
    gl.uniform3f(u.uCam, 0, 0, 0); gl.uniform4f(u.uCloud, 0, 1, 0, 1); gl.uniform3f(u.uAirExt, 0, 0, 0); gl.uniform3f(u.uAirCol, 0, 0, 0); gl.uniform2f(u.uWx, 0, 0); // no light and no weather in the pictures: those are put on when they are drawn
    gl.uniform1f(u.uTime, 0); gl.uniform3f(u.uWind, 0, 0, 0); gl.uniform2f(u.uFade, 1e6, 2e6); gl.uniform1f(u.uDry, 0); gl.uniform4f(u.uDbg, 0, 0, 0, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.atlas); gl.uniform1i(u.uAtlas, 1);
    for (let pass = 0; pass < 2; pass++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texs[pass], 0); gl.viewport(0, 0, W, Hh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform1f(u.uBake, pass + 1);
      FO.ARCHETYPES.forEach((a, i) => { const P = protos.get(archKey(a)); if (!P || !P.ready || i >= C * C) return; const span = P.span || 0.5, M = P.mat, mesh = P.lods[Math.min(1, P.lods.length - 1)], zs = 0.5 / Math.max(span, 0.5), E = 0.37 + q * span, x0 = (i % C) * N, y0 = ((i / C) | 0) * N;
        gl.uniform3fv(u.uLeafA, M.leafA); gl.uniform3fv(u.uLeafB, M.leafB); gl.uniform3fv(u.uBark, M.bark); gl.uniform3fv(u.uDead, M.dead); gl.uniform3fv(u.uAvg, M.avg); gl.uniform4fv(u.uProj, M.proj); gl.uniform4fv(u.uRecolor, M.recolor); gl.uniform1f(u.uProjScale, M.projScale); barkUse(u, M);
        gl.bindVertexArray(mesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, one); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 32, 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 32, 28);
        // From the side: the eye far off to the south. From 45° up: the same eye, raised. From above: the eye far overhead.
        gl.viewport(x0, y0, N, N); gl.uniform3f(u.uOff, 0, 0, -60); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / span, 0, 0, 0, 0, 2 / 1.04, 0, 0, 0, 0, -zs, 0, 0, -1, -60 * zs, 1])); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, 1);
        gl.viewport(x0, y0 + C * N, N, N); gl.uniform3f(u.uOff, 0, -60 * q, -60 * q); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / span, 0, 0, 0, 0, q / E, -q * zs, 0, 0, -q / E, -q * zs, 0, 0, -0.5 * q / E, -60 * zs, 1])); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, 1);
        gl.viewport(x0, y0 + 2 * C * N, N, N); gl.uniform3f(u.uOff, 0, -60, 0); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / span, 0, 0, 0, 0, 0, -1.8, 0, 0, -1 / span, 0, 0, 0, 0, -107, 1])); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, 1);
        tiles.set([(i % C) / C, ((i / C) | 0) / (C * 3), 1 / C, 1 / (C * 3)], i * 4); spans[i] = span; }); }
    gl.uniform1f(u.uBake, 0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteBuffer(one); gl.activeTexture(gl.TEXTURE0);
    for (const t of texs) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    if (!G.impVao) { G.impVao = gl.createVertexArray(); gl.bindVertexArray(G.impVao); const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 0, 1, 1, -1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (const a of [5, 6, 7]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); } gl.bindVertexArray(null); }
    FL.imp = { tex: texs[0], texN: texs[1], tiles, spans, atlasPx: G.atlasPx };
  }
  const TIER_COL = [[1, 0.25, 0.2], [1, 0.8, 0.2], [0.3, 0.75, 1]];
  /** Choose, ask for, take and draw the forest's cells for this frame. */
  function forestDraw(VP, B, cull, sd, sunCol, now, A, H) {
    const S = { sel: 0, ready: 0, waiting: 0, candidates: 0, survivors: 0, inst: [0, 0, 0], below: 0, draws: 0, overCells: 0, overInst: 0, overQueue: 0, bytes: 0 }; FL.s = S; if (!FL.geom) forestWorld();
    // Arrivals first (a few a frame), then what to draw and what to ask for.
    if (FL.arrived) for (let n = 0; n < FCAP.uploads && FL.arrived.length; n++) { const c = FL.arrived.shift(), w = FL.cells.get(c.key); if (w && w.wait) forestTake(c); }
    const lift = world.peak * 1.4 + 45, sel = FO.selectSphere(PL, FL.geom, cam.pos, FL.range, { lift, cull, max: FCAP.cells }); S.sel = sel.length; S.overCells = sel.overflow || 0;
    const real = plantsOn && grown && syncAtlas(); if (real && (!FL.imp || FL.imp.atlasPx !== G.atlasPx)) { if (FL.imp) { gl.deleteTexture(FL.imp.tex); gl.deleteTexture(FL.imp.texN); } forestBake(); gl.viewport(0, 0, cv.width, cv.height); }
    const fovPx = cv.height / (2 * Math.tan(FOV / 2)), P = FL.preset, by = new Map(), imp = [], add = (tier, gi, c, o, first, count) => { const k = tier * 256 + gi; let l = by.get(k); if (!l) by.set(k, l = []); l.push(c, o, first, count); S.inst[tier] += count; };
    let asked = 0, total = 0; const BB = FO.BLOCKS * FO.BLOCKS, br = FL.geom.edge / FO.BLOCKS * 0.75;
    for (const s of sel) {
      const key = s[0] + '/' + s[1] + '/' + s[2]; let c = FL.cells.get(key);
      if (!c) { if (FL.worker) { if (FL.flying < FCAP.flight && asked < FCAP.queue) { FL.cells.set(key, { wait: true, used: frame }); FL.worker.postMessage({ t: 'cell', f: s[0], ix: s[1], iy: s[2], gen: FL.gen }); FL.flying++; asked++; } else S.overQueue++; }
        else if (FL.local && !asked) { asked++; const t0 = performance.now(); c = FO.buildCell(FL.geom, FL.local.provider, FL.local.source, s[0], s[1], s[2]); c.texels = c.tile.data; c.valid = c.tile.valid; c.tile = null; FL.tot.genMs += performance.now() - t0; FL.tot.made++; forestTake(c); } else S.overQueue++;
        if (!c) { S.waiting++; continue; } }
      c.used = frame; if (c.wait) { S.waiting++; continue; } S.ready++; S.candidates += c.candidates; S.survivors += c.survivors; if (!c.survivors || !real) continue;
      if (total + c.survivors > FCAP.instances) { S.overInst += c.survivors; continue; } // over the cap: these stay the ground's canopy colour
      const o = [c.center[0] - cam.pos[0], c.center[1] - cam.pos[1], c.center[2] - cam.pos[2]], d0 = s[3];
      // Far enough that every tree in the cell is a picture at most: the whole cell is one draw, and each tree is
      // drawn or left out by its own height on the screen, in the shader. (Its trees are filed kind after kind.)
      if (d0 > FL.geom.edge && FO.tierOf(c.tall * fovPx / Math.max(d0, 0.01), P) >= 2) { if (FO.tierOf(c.tall * fovPx / Math.max(d0, 0.01), P) === 2) { imp.push(c, o, 0, c.survivors); S.inst[2] += c.survivors; total += c.survivors; } else S.below += c.survivors; continue; }
      for (const g of c.groups) { const h = FO.ARCHETYPES[g.arch][5];
        let run = -1, r0 = 0; for (let b = 0; b <= BB; b++) { let t = -2; if (b < BB) { const n = g.blocks[b + 1] - g.blocks[b]; if (n) { const x = c.bc[b * 3] + o[0], y = c.bc[b * 3 + 1] + o[1], z = c.bc[b * 3 + 2] + o[2], d = Math.max(0, Math.hypot(x, y, z) - br), pv = c.tier[g.arch * BB + b]; t = FO.tierOf(h * fovPx / Math.max(d, 0.01), P, pv < 0 ? null : pv); c.tier[g.arch * BB + b] = t; } else t = run; }
          if (t !== run) { if (run >= 0 && run < 3 && g.blocks[b] > r0) { if (run === 2) { imp.push(c, o, g.start + r0, g.blocks[b] - r0); S.inst[2] += g.blocks[b] - r0; } else add(run, g.arch * FO.VARIANTS + (g.v || 0), c, o, g.start + r0, g.blocks[b] - r0); total += g.blocks[b] - r0; } else if (run === 3) S.below += g.blocks[b] - r0; run = t; r0 = g.blocks[Math.min(b, BB)]; } } }
    }
    if (real && (by.size || imp.length)) {
      const dbg = FL.debug >= 2; let u = G.plant.u, on = false;
      for (const [k, l] of by) { const tier = k >> 8, gi = k & 255, arch = (gi / FO.VARIANTS) | 0; if (tier > 1) continue; const Pr = protoUse(vkey(archKey(FO.ARCHETYPES[arch]), gi % FO.VARIANTS)); if (!Pr || !Pr.ready) continue; const M = Pr.mat, mesh = Pr.lods[Math.min(tier, Pr.lods.length - 1)];
        if (!on) { on = true; gl.useProgram(G.plant.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uSunCol, sunCol); gl.uniform3fv(u.uUpDir, B.u); gl.uniform1f(u.uTime, now / 1000 % 1000); gl.uniform2f(u.uFade, 1e7, 2e7); gl.uniform1f(u.uDry, 0); setWx(u, A, H, now); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.atlas); gl.uniform1i(u.uAtlas, 1); }
        gl.uniform3fv(u.uLeafA, M.leafA); gl.uniform3fv(u.uLeafB, M.leafB); gl.uniform3fv(u.uBark, M.bark); gl.uniform3fv(u.uDead, M.dead); gl.uniform3fv(u.uAvg, M.avg); gl.uniform4fv(u.uProj, M.proj); gl.uniform4fv(u.uRecolor, M.recolor); gl.uniform1f(u.uProjScale, M.projScale); barkUse(u, M); gl.uniform3fv(u.uWind, M.wind);
        gl.uniform4f(u.uDbg, TIER_COL[tier][0], TIER_COL[tier][1], TIER_COL[tier][2], FL.debug === 2 ? 0.6 : FL.debug === 3 ? -1 : 0); gl.bindVertexArray(mesh.vao);
        for (let i = 0; i < l.length; i += 4) { const c = l[i], off = l[i + 2] * 32; gl.uniform3fv(u.uOff, l[i + 1]); gl.uniformMatrix3fv(u.uB, false, c.basis); gl.bindBuffer(gl.ARRAY_BUFFER, c.buf); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, off); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 32, off + 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 32, off + 28); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, l[i + 3]); S.draws++; } }
      if (on) gl.uniform4f(u.uDbg, 0, 0, 0, 0);
      if (imp.length) { u = G.imp.u; gl.useProgram(G.imp.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, sd); setWx(u, A, H, now); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, FL.imp.tex); gl.uniform1i(u.uImp, 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, FL.imp.texN); gl.uniform1i(u.uImpN, 2); gl.uniform3fv(u.uSunCol, sunCol); gl.uniform3fv(u.uUpDir, B.u); gl.bindVertexArray(G.impVao);
        gl.uniform4fv(u['uTiles[0]'], FL.imp.tiles); gl.uniform1fv(u['uSpans[0]'], FL.imp.spans); gl.uniform2f(u.uPx, fovPx, P.impostor); gl.uniform4f(u.uDbg, TIER_COL[2][0], TIER_COL[2][1], TIER_COL[2][2], FL.debug === 2 ? 0.6 : FL.debug === 3 ? -1 : 0);
        for (let i = 0; i < imp.length; i += 4) { const c = imp[i], off = imp[i + 2] * 32; gl.uniform3fv(u.uOff, imp[i + 1]); gl.uniformMatrix3fv(u.uB, false, c.basis); gl.bindBuffer(gl.ARRAY_BUFFER, c.buf); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, off); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 32, off + 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 32, off + 28); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, imp[i + 3]); S.draws++; } }
      gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null);
    }
    // The seed cells' outlines, for looking at what is loaded.
    if (FL.debug) { const pts = [], pt = { p: [0, 0, 0], up: [0, 0, 0] }, K = [[0, 0], [1, 0], [1, 0], [1, 1], [1, 1], [0, 1], [0, 1], [0, 0]]; for (const s of sel) { if (s[3] > 2500) break; const c = FL.cells.get(s[0] + '/' + s[1] + '/' + s[2]), e = (c && !c.wait ? c.base : 0) + 1.5; for (const q of K) { FL.geom.point(s[0], s[1] + q[0], s[2] + q[1], pt); pts.push(pt.p[0] + pt.up[0] * e - cam.pos[0], pt.p[1] + pt.up[1] * e - cam.pos[1], pt.p[2] + pt.up[2] * e - cam.pos[2]); } }
      const u = G.line.u; gl.useProgram(G.line.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3f(u.uOff, 0, 0, 0); gl.uniform4f(u.uCol, 1, 0.5, 0.9, 1); gl.bindVertexArray(G.ringVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.ringBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, pts.length / 3); ringKey = ''; }
    // Left behind: freed. Over the cap: the longest unseen go first.
    if (frame % 30 === 0) { const old = []; for (const [k, c] of FL.cells) { if (frame - c.used > 240) { forestFree(c); FL.cells.delete(k); } else old.push([c.used, k]); } if (old.length > FCAP.cells * 1.5) { old.sort((a, b) => a[0] - b[0]); for (let i = 0; i < old.length - FCAP.cells * 1.5; i++) { forestFree(FL.cells.get(old[i][1])); FL.cells.delete(old[i][1]); } } }
    for (const c of FL.cells.values()) S.bytes += c.bytes || 0; S.kept = FL.cells.size; S.flying = FL.flying;
    if (FL.debug && frame % 8 === 0) forestHud();
  }
  function forestHud() {
    const e = $p('gvForestDbg'); if (!e) return; e.hidden = !(FL.on && FL.debug); if (e.hidden) return; const S = FL.s, T = FL.tot, u = unit(cam.pos), fc = PL.dirFace(u[0], u[1], u[2]), n = FL.geom ? FL.geom.n : 1, cu = (fc[1] + 1) / 2 * n, cvv = (fc[2] + 1) / 2 * n, ix = Math.min(n - 1, Math.floor(cu)), iy = Math.min(n - 1, Math.floor(cvv)), c = FL.cells.get(fc[0] + '/' + ix + '/' + iy);
    let tx = 'cell not loaded'; if (c && c.texels) { const Tn = FO.TEXELS, q = Math.min(Tn - 1, Math.floor((cvv - iy) * Tn)) * Tn + Math.min(Tn - 1, Math.floor((cu - ix) * Tn)), d = FO.decodeTexel(c.texels, q * 4); tx = c.valid[q] ? `R ${c.texels[q * 4]} density ${d.density.toFixed(2)} · G ${FO.ARCHETYPES[d.a][0]}|${FO.ARCHETYPES[d.b][0]} · B ${c.texels[q * 4 + 2]} mix ${d.mix.toFixed(2)} · A ${c.texels[q * 4 + 3]} size ${d.size.toFixed(2)}` : 'no data'; }
    e.textContent = `STREAMED FOREST (experimental) · modelled placements, not surveyed trees\nformat v${FO.VERSION} · seed cell ${Math.round(FL.geom ? FL.geom.edge : 0)} m · ${FO.LANES}×${FO.LANES} lanes · data ${FO.TEXELS}×${FO.TEXELS} texels a cell · reach ${km(FL.range)}\n` +
      `under the eye: face ${fc[0]} cell ${ix},${iy} lane ${Math.floor(cu * FO.LANES)},${Math.floor(cvv * FO.LANES)}\ntexel: ${tx}\n` +
      `cells: ${S.sel || 0} in reach · ${S.ready || 0} ready · ${S.waiting || 0} waiting · ${S.kept || 0} kept · ${S.flying || 0} being made\ncandidates ${(S.candidates || 0).toLocaleString()} · survivors ${(S.survivors || 0).toLocaleString()}\n` +
      `drawn: full ${(S.inst || [0])[0].toLocaleString()} · light ${(S.inst || [0, 0])[1].toLocaleString()} · picture ${(S.inst || [0, 0, 0])[2].toLocaleString()} · smaller ones are left out by the shader (under ${FL.preset.impostor} px), whole cells of them: ${(S.below || 0).toLocaleString()} · ${S.draws || 0} draws\n` +
      `tiers at ≥ ${FL.preset.full} / ${FL.preset.light} / ${FL.preset.impostor} px of ${cv.height} · made ${T.made} cells, ${(T.genMs / Math.max(1, T.made)).toFixed(1)} ms each (${FL.worker ? 'worker' : 'page'}) · upload ${(T.uploadMs / Math.max(1, T.uploads)).toFixed(2)} ms each\n` +
      `memory ${((S.bytes || 0) / 1048576).toFixed(1)} MB of instances · over caps: ${S.overCells || 0} cells, ${(S.overInst || 0).toLocaleString()} trees, ${S.overQueue || 0} queued · stale answers dropped ${T.dropped}\n` +
      `colours: ${['', 'as drawn', 'by tier (red full, yellow light, blue picture)', 'by placement'][FL.debug]}`;
  }
  /* A fixed journey from the forest floor to orbit and back, timing every frame: OzonePlanetView.route() → a report. */
  const ROUTE = [[44, 174, 1.7, 0, 'walk', 2], [44, 174, 1.7, 0.05, 'walk', 3], [44.02, 174.02, 40, -0.2, 'fly', 3], [44.1, 174.1, 220, -0.35, 'fly', 4], [44.4, 174.4, 900, -0.6, 'fly', 4], [45, 175, 3500, -1.0, 'fly', 4], [45, 175, 14000, -PI / 2, 'orbit', 4], [44.4, 174.4, 900, -0.6, 'fly', 4], [44, 174, 60, -0.15, 'fly', 4], [44, 174, 1.7, 0, 'walk', 3]];
  let bench = null;
  function route(opt) {
    opt = opt || {}; return new Promise((done) => { let leg = 0; const rec = { dt: [], cpu: [], legs: [], peak: {} }; bench = rec; sunLon = 144; spin = false;
      const next = () => { if (leg >= ROUTE.length) { bench = null; const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
        done({ frames: rec.dt.length, frameMs: { p50: q(rec.dt, 0.5), p95: q(rec.dt, 0.95) }, cpuMs: { p50: q(rec.cpu, 0.5), p95: q(rec.cpu, 0.95) }, peak: rec.peak, legs: rec.legs, forest: FL.on, totals: { ...FL.tot }, canvas: [cv.width, cv.height], renderer: (() => { try { const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { return '?'; } })() }); return; }
        const k = ROUTE[leg++], u = PL.dirOf(k[0], k[1]); flyTo(u, k[4] === 'orbit' ? k[2] : elevAt(u, 0.6) + k[2], k[3], k[4], (k[5] || 3) * (opt.speed || 1)); rec.legs.push({ to: k.slice(0, 5), at: rec.dt.length });
        const wait = () => { if (anim) setTimeout(wait, 50); else setTimeout(next, 600 * (opt.speed || 1)); }; setTimeout(wait, 80); }; next(); });
  }

  /* ---------------------------------------------------------------------------------------------- work by hand
   * Biomes painted and ground raised, lowered or levelled on the planet itself (planet.js keeps the strokes and makes
   * the ground and the biomes obey them). A stroke is told to the world, and what it reaches is drawn again: the
   * tiles a few each frame, nearest first, the plants as they come back into reach. The strokes are kept in this
   * browser, by planet, so a planet opened again is as it was left and a square landed on it has them too. */
  const BIOME_IDS = Object.keys(PL.BIOMES), LAND_BIOMES = BIOME_IDS.filter((b) => !/ocean|seaice|beach|lake|river|kelp|eelgrass/.test(b)), MAX_EDITS = 6000;
  const editKey = (p) => 'ozone.planetEdits.' + PL.paramKey(p); // as before for planets whose mountains are as before
  function loadEdits(p) { try { const a = JSON.parse(lsGet(editKey(PL.normalize(p))) || '[]'); return a.map((q) => q[0] === 0 ? { t: 'paint', d: [q[1], q[2], q[3]], r: q[4], b: BIOME_IDS[q[5]] || 'grassland', g: q[6] } : { t: 'sculpt', d: [q[1], q[2], q[3]], r: q[4], a: q[5], m: q[0] === 2 ? 'flat' : 'add', g: q[6] }); } catch (e) { return []; } }
  function saveEdits() { const r6 = (v) => Math.round(v * 1e7) / 1e7, r2 = (v) => Math.round(v * 100) / 100, list = world.edits.map((st) => [st.t === 'paint' ? 0 : st.m === 'flat' ? 2 : 1, r6(st.d[0]), r6(st.d[1]), r6(st.d[2]), r2(st.r), st.t === 'paint' ? BIOME_IDS.indexOf(st.b) : r2(st.a), st.g || 0]);
    if (list.length) lsSet(editKey(world.p), JSON.stringify(list)); else try { localStorage.removeItem(editKey(world.p)); } catch (e) { /* no storage */ } syncTools(); }
  let tool = 'look', brushR = 60, brushB = 'temperate', hover = null, stroke = null, ringKey = '', clearAt = 0;
  /** Draw again what lies within `reach` metres of the direction d (everything, with no d). */
  function redraw(d, reach) {
    forestRedo(d, reach); grassDrop(); geoDrop(); if (!d) { stoneDrop(); for (const t of tiles.values()) t.stale = true; for (const c of chunks.values()) dropChunk(c); chunks.clear(); footKey = ''; return; }
    const R = world.R, p = [d[0] * R, d[1] * R, d[2] * R], near = (c, r) => { const x = c[0] - p[0], y = c[1] - p[1], z = c[2] - p[2], q = r + reach + world.peak; return x * x + y * y + z * z < q * q; };
    for (const t of tiles.values()) if (near(t.center, t.radius)) t.stale = true; for (const [k, t] of STN.tiles) if (near(t.center, t.radius)) { stoneTileDrop(t); STN.tiles.delete(k); } // the stones too: they lie on the ground as it was
    for (const [k, c] of chunks) if (near(c.center, c.radius)) { dropChunk(c); chunks.delete(k); } footKey = '';
  }
  /** One touch of the brush at the direction d. */
  function stamp(d) {
    if (world.edits.length >= MAX_EDITS) { say('This planet has all the strokes it can keep (' + MAX_EDITS + '). Undo some, or clear them.', 'error'); return false; }
    const e = world.elev(d[0], d[1], d[2], 1), g = stroke ? stroke.g : (world.edits.reduce((m, s) => Math.max(m, s.g || 0), 0) + 1), dd = [d[0], d[1], d[2]];
    if (tool === 'paint') { if (e <= 0) return false; world.addEdit({ t: 'paint', d: dd, r: brushR, b: brushB, g }); }
    else if (tool === 'level') world.addEdit({ t: 'sculpt', d: dd, r: brushR, a: stroke && stroke.level != null ? stroke.level : e, m: 'flat', g });
    else world.addEdit({ t: 'sculpt', d: dd, r: brushR, a: (tool === 'lower' ? -1 : 1) * brushR * 0.12, m: 'add', g });
    redraw(dd, brushR * 1.3); return true;
  }
  function undo() { if (tool === 'turbine') { thingUndo(); return; } const E = world.edits; if (!E.length) return; const g = E[E.length - 1].g || 0, keep = E.filter((s) => (s.g || 0) !== g || !g && s !== E[E.length - 1]); world.setEdits(keep); redraw(); saveEdits(); waterAsk(); }
  function setTool(t) { tool = t; stroke = null; hover = null; syncTools(); if (t === 'paint' ? rbOpen !== 'work' : rbOpen && rbOpen !== 'work' && t !== 'look') ribbon('work'); } // the biome and the brush are in EDIT
  function syncTools() {
    if (!el) return; for (const b of el.querySelectorAll('[data-gvtool]')) { const on = b.dataset.gvtool === tool; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    el.dataset.tool = tool; $p('gvBiomeRow').hidden = tool !== 'paint'; $p('gvBrushRow').hidden = tool === 'look' || tool === 'turbine'; const n = world ? world.edits.length : 0, groups = world ? new Set(world.edits.map((s) => s.g || 0)).size : 0, nt = THG.list.length;
    $p('gvUndo').disabled = tool === 'turbine' ? !nt : !n; $p('gvUndo').title = tool === 'turbine' ? 'Take away the last turbine placed' : 'Take back the last stroke'; $p('gvClear').disabled = !(n + nt); $p('gvClear').textContent = 'CLEAR ALL'; clearAt = 0; $p('gvBrushValue').textContent = km(brushR);
    const things = nt ? `${nt} wind turbine${nt === 1 ? '' : 's'}` : '';
    $p('gvEdits').textContent = tool === 'turbine' ? (things ? things + ' on this planet, kept in this browser. Click the land for another.' : 'Click the land to stand a wind turbine there. Right-drag or Shift-drag still turns the view.') : n ? `${groups} stroke${groups === 1 ? '' : 's'}${things ? ' and ' + things : ''} on this planet, kept in this browser.` : things ? things + ' on this planet, kept in this browser.' : tool === 'look' ? 'Paint biomes or shape the ground, here on the planet.' : tool === 'paint' ? 'Drag on the land to paint. Right-drag or Shift-drag still turns the view.' : 'Drag on the ground to shape it. Right-drag or Shift-drag still turns the view.';
    cv.style.cursor = tool === 'look' ? '' : 'crosshair';
  }
  /** The brush's outline on the ground under the pointer. */
  function ring() {
    if (!hover || tool === 'look' || tool === 'turbine') return null; const key = hover.join(',') + brushR + world.edits.length; const c = [hover[0] * world.R, hover[1] * world.R, hover[2] * world.R]; if (key === ringKey) return c; ringKey = key;
    const fr = PL.frame(hover), pts = [], n = 64, a = brushR / world.R, ca = Math.cos(a), sa = Math.sin(a), lift = 0.25 + brushR * 0.01;
    for (let i = 0; i < n; i++) { const t = i / n * 2 * PI, x = Math.cos(t) * sa, z = Math.sin(t) * sa, d = unit([hover[0] * ca + fr.e[0] * x + fr.n[0] * z, hover[1] * ca + fr.e[1] * x + fr.n[1] * z, hover[2] * ca + fr.e[2] * x + fr.n[2] * z]), r = world.R + elevAt(d, Math.max(1, brushR / 20)) + lift; pts.push(d[0] * r - c[0], d[1] * r - c[1], d[2] * r - c[2]); }
    gl.bindBuffer(gl.ARRAY_BUFFER, G.ringBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); return c;
  }

  /** The pointer moved: the brush follows it, and marks the ground while a stroke is being made. True if it was the brush's. */
  function brushMove(e, p) {
    if (tool === 'look' || !world || anim) return false; const r = cv.getBoundingClientRect(); hover = pickAt(e.clientX - r.left, e.clientY - r.top); if (!stroke || !p) return false;
    if (hover && Math.acos(clamp(dot(hover, stroke.last), -1, 1)) * world.R >= brushR * 0.4) { stamp(hover); stroke.last = hover; } p.x = e.clientX; p.y = e.clientY; return true;
  }
  function brushDown(e) {
    if (tool === 'look' || !world || anim || e.button !== 0 || e.shiftKey) return; const r = cv.getBoundingClientRect(), hit = pickAt(e.clientX - r.left, e.clientY - r.top); if (!hit) return; hover = hit;
    if (tool === 'turbine') { if (!thingPlace(hit)) say('A turbine needs land to stand on.', 'error'); return; }
    stroke = { g: world.edits.reduce((m, s) => Math.max(m, s.g || 0), 0) + 1, last: hit, level: tool === 'level' ? world.elev(hit[0], hit[1], hit[2], 1) : null }; if (!stamp(hit)) stroke = null;
  }
  function brushUp() { if (!stroke) return false; stroke = null; saveEdits(); if (tool !== 'paint') waterAsk(); return true; }
  const brushMax = () => Math.min(3000, world.R * 0.25), brushFrom = (v) => 3 * Math.pow(brushMax() / 3, v / 100), brushTo = (r) => clamp(Math.round(100 * Math.log(r / 3) / Math.log(brushMax() / 3)), 0, 100);
  let coverOut = () => {};
  /* The ground's drawing: its quality (0 standard, 1 enhanced) and the developer's views (view: 0 the picture, 1 colour
   * only, 2 normals, 3 the materials' shares, 4 tile levels; off: bits of what is left out, as the shader's uDbg says). */
  const GD = { view: 0, off: 0, quality: 0 };
  /** The two axes the planet's joints run round (the shader's GEOLOGY), from its seed: the same planet, the same joints. */
  let geoKey = null, geoAx = null;
  function geoAxes() {
    const sd = world ? world.p.seed : 0; if (geoKey === sd) return geoAx; geoKey = sd; let h = (sd * 2654435761) >>> 0; const rnd = () => { h = (h ^ (h << 13)) >>> 0; h = (h ^ (h >>> 17)) >>> 0; h = (h ^ (h << 5)) >>> 0; return h / 4294967296; };
    const a = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), t = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), b = unit(mix3(t, a, 1, -dot(t, a) * 0.6));
    geoAx = [new Float32Array(a), new Float32Array(b)]; return geoAx;
  }
  function bindTools() {
    for (const b of el.querySelectorAll('[data-gvtool]')) b.addEventListener('click', () => setTool(b.dataset.gvtool));
    $p('gvBiome').innerHTML = LAND_BIOMES.map((b) => `<option value="${b}">${PL.BIOMES[b].name}</option>`).join(''); $p('gvBiome').value = brushB; $p('gvBiome').addEventListener('change', (e) => { brushB = e.target.value; });
    $p('gvBrush').addEventListener('input', (e) => { brushR = Math.round(brushFrom(Number(e.target.value))); $p('gvBrushValue').textContent = km(brushR); ringKey = ''; if (typeof setRangeBackground === 'function') setRangeBackground(e.target); });
    $p('gvUndo').addEventListener('click', () => { if (world) undo(); });
    $p('gvClear').addEventListener('click', (e) => { const all = world ? world.edits.length + THG.list.length : 0; if (!all) return; const now = performance.now(); if (now - clearAt > 4000) { clearAt = now; e.target.textContent = 'SURE? CLEAR ' + all; return; } if (THG.list.length) { THG.list = []; thingsSave(); } if (world.edits.length) { world.setEdits([]); redraw(); saveEdits(); waterAsk(); } syncTools(); });
    { const F = window.OzoneFigure, sel = $p('gvFigure'); sel.innerHTML = '<option value="none">None (your own eyes)</option>' + (F ? Object.keys(F.FIGURES).filter((k) => F.FIGURES[k].glb && !F.FIGURES[k].hidden).map((k) => `<option value="${k}">${F.FIGURES[k].name}</option>`).join('') : ''); sel.addEventListener('change', (e) => figSet(e.target.value)); figSet(lsGet('ozone.planetFigure') || 'none');
      FG.near = lsGet('ozone.figureView') === 'near'; $p('gvFigView').value = FG.near ? 'near' : 'far'; $p('gvFigView').addEventListener('change', (e) => { FG.near = e.target.value === 'near'; lsSet('ozone.figureView', e.target.value); }); }
    { const sel = $p('gvVehicle'); sel.innerHTML = PD ? Object.keys(PD.SPECS).map((k) => `<option value="${k}">${PD.SPECS[k].name}</option>`).join('') : ''; sel.value = DRV.id; sel.addEventListener('change', (e) => driveSet(e.target.value));
      $p('gvDriveView').value = DRV.view; $p('gvDriveView').addEventListener('change', (e) => { DRV.view = e.target.value; lsSet('ozone.planetDriveView', DRV.view); }); }
    // The land cover, changed while looking: the ground, rivers and biomes stay; what grows on them is drawn again.
    coverOut = () => { if (!world) return; $p('gvOpen').value = world.p.open; $p('gvOpenValue').textContent = Math.round(world.p.open * 100) + '%'; $p('gvDens').value = world.p.dens; $p('gvDensValue').textContent = Math.round(world.p.dens * 100) + '%'; $p('gvTrees').checked = world.p.cover !== 2; $p('gvCover').value = String(world.p.cover); };
    const coverSet = (o) => { if (!world) return; world.setCover(o); pick = PL.normalize({ ...pick, open: world.p.open, dens: world.p.dens, cover: world.p.cover }); lsSet(STORE, JSON.stringify(pick)); coverOut(); redraw(); forestWorld(); };
    coverOut(); for (const [id, k] of [['gvOpen', 'open'], ['gvDens', 'dens']]) { $p(id).addEventListener('input', (e) => { $p(id + 'Value').textContent = Math.round(e.target.value * 100) + '%'; }); $p(id).addEventListener('change', (e) => coverSet({ [k]: Number(e.target.value) })); }
    $p('gvCover').addEventListener('change', (e) => coverSet({ cover: Number(e.target.value) }));
    // The master switch: off keeps the cover it was at (ozone.planetTreesWas) and sets No trees at all; on puts it back.
    $p('gvTrees').addEventListener('change', (e) => { if (!world) return; if (!e.target.checked) { if (world.p.cover !== 2) lsSet('ozone.planetTreesWas', String(world.p.cover)); coverSet({ cover: 2 }); }
      else { const was = Number(lsGet('ozone.planetTreesWas')); coverSet({ cover: was === 1 ? 1 : 0 }); } });
    // The ground's quality, and the developer's views of it.
    GD.quality = lsGet('ozone.planetQuality') === '1' ? 1 : 0; $p('gvQuality').value = String(GD.quality); $p('gvQuality').addEventListener('change', (e) => { GD.quality = Number(e.target.value) ? 1 : 0; lsSet('ozone.planetQuality', String(GD.quality)); });
    $p('gvGView').addEventListener('change', (e) => { GD.view = Number(e.target.value) || 0; }); for (const c of el.querySelectorAll('[data-gvoff]')) c.addEventListener('change', () => { GD.off = 0; for (const q of el.querySelectorAll('[data-gvoff]')) if (q.checked) GD.off |= Number(q.dataset.gvoff); });
    $p('gvBench').addEventListener('click', () => { if (!world || bench) return; const o = $p('gvBenchOut'); o.textContent = 'flying…'; route().then((r) => { o.textContent = `${r.frames} frames · frame ${r.frameMs.p50.toFixed(1)} ms median, ${r.frameMs.p95.toFixed(1)} ms 95th · CPU ${r.cpuMs.p50.toFixed(1)} / ${r.cpuMs.p95.toFixed(1)} ms · ${r.canvas[0]}×${r.canvas[1]} · ${r.renderer}`; console.log('[planet] benchmark', r); }); });
    { const sel = $p('gvEnvLayer'); sel.innerHTML = '<option value="off">Off</option>' + (PENV ? Object.keys(PENV.LAYERS).map((k) => `<option value="${k}">${PENV.LAYERS[k]}</option>`).join('') : ''); sel.value = ENV.layer; sel.disabled = !PENV;
      sel.addEventListener('change', (e) => envSet({ layer: e.target.value })); $p('gvEnvStruct').checked = envFlag('struct'); $p('gvEnvStruct').disabled = !PENV; $p('gvEnvStruct').addEventListener('change', (e) => envSet({ struct: e.target.checked }));
      $p('gvEnvHybrid').checked = envFlag('hybrid'); $p('gvEnvHybrid').disabled = !PENV; $p('gvEnvHybrid').addEventListener('change', (e) => envSet({ hybrid: e.target.checked }));
      for (const [id, k] of [['gvEnvIncise', 'incise'], ['gvEnvEvolve', 'evolve'], ['gvEnvBiome', 'biome']]) { $p(id).checked = envFlag(k); $p(id).disabled = !PENV; $p(id).addEventListener('change', (e) => envSet({ [k]: e.target.checked })); } envLegend(); }
    $p('gvGeology').checked = GEO.on; $p('gvGeology').disabled = !(PGEO && LITH); $p('gvGeology').addEventListener('change', (e) => { GEO.on = e.target.checked && !!(PGEO && LITH); lsSet('ozone.planetGeology', GEO.on ? 'on' : 'off'); if (!GEO.on) geoDrop(); });
    $p('gvRocks').checked = STN.on; $p('gvRocks').addEventListener('change', (e) => { STN.on = e.target.checked; lsSet('ozone.planetRocks', STN.on ? 'on' : 'off'); if (!STN.on) stoneDrop(); });
    $p('gvPlants').checked = plantsOn; $p('gvPlants').addEventListener('change', (e) => { plantsOn = e.target.checked; lsSet('ozone.planetPlants', plantsOn ? 'detailed' : 'simple'); if (plantsOn) growAll(); grassDrop(); });
    cv.addEventListener('pointerleave', () => { if (!stroke) hover = null; });
    $p('gvForest').checked = FL.on; $p('gvForest').disabled = !FO; $p('gvForest').addEventListener('change', (e) => forestSet(e.target.checked)); $p('gvForestDebug').addEventListener('click', (e) => { e.preventDefault(); FL.debug = (FL.debug + 1) % 4; forestHud(); });
  }

  /* ------------------------------------------------------------------------------------------------------ the eye */
  function basis() {
    const u = unit(cam.pos), d = dot(cam.h, u); let h = unit([cam.h[0] - u[0] * d, cam.h[1] - u[1] * d, cam.h[2] - u[2] * d]); if (!(len(h) > 0.5)) h = PL.frame(u).n; cam.h = h;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), f = mix3(h, u, cp, sp), r = cross(h, u), cu = cross(r, f); return { u, h, f, r, cu };
  }
  const elevAt = (dir, res) => world.surface(dir[0], dir[1], dir[2], res || 1); // the ground, or the water over it
  /** Move over the ground: s metres toward the tangent direction t. */
  function slide(t, s) { const u = unit(cam.pos), rho = len(cam.pos), a = s / world.R, c = Math.cos(a), sn = Math.sin(a); cam.pos = [(u[0] * c + t[0] * sn) * rho, (u[1] * c + t[1] * sn) * rho, (u[2] * c + t[2] * sn) * rho]; }
  function yaw(a) { const u = unit(cam.pos), x = cross(u, cam.h), c = Math.cos(a), s = Math.sin(a); cam.h = unit(mix3(cam.h, x, c, s)); }
  /** Keep the eye where its way of travelling allows: on the ground walking, above it otherwise, and not lost in space. */
  /* Water: walking into it, you swim with your eyes just over it, and dive (Q, C or the ⤓ button) down to the bed; where it
   * is shallow you wade, on the bed. Flying, you can go under it, down to a metre and a half over the bed. Under the water
   * the world is seen through it: the colour the water scatters, and less and less of what is further off. */
  const cw = [0, 0, 0, 0], clI = [0, 0]; let bedH = 0, wetEye = null, swim = false;
  function settle(again) {
    const u = unit(cam.pos), R = world.R; world.water(u[0], u[1], u[2], 0.6, cw); ground = cw[0]; bedH = cw[1]; const ice = cw[2] > 1 && world.climate(u[0], u[1], u[2], Math.max(0, ground), clI)[0] < 0.1, wet = cw[2] > 0 && !ice, kind = cw[2]; let rho = len(cam.pos); // a lake or river frozen over (planet.js buildTile) is walked on
    if (cam.mode === 'walk' && !anim) { if (wet) { cam.dive = clamp(cam.dive || 0, 0, Math.max(0, ground - bedH - 1.2)); rho = R + Math.max(bedH + EYE, ground + (cam.dive > 0.05 ? -cam.dive : 0.35)); } else { cam.dive = 0; let top = Math.max(ground, stoneTop(u)); const gt = geoTop(u);
        if (gt > top) { const was = GEO.stand == null ? top : GEO.stand; if (gt - was > 1.3 && GEO.last && !again) { cam.pos = GEO.last.slice(); return settle(true); } top = gt; } // a ledge is stepped up onto; a face is not walked into
        GEO.stand = top; rho = R + top + EYE; } swim = wet && bedH + EYE < ground + 0.35; }
    else if (cam.mode === 'drive' && !anim) swim = false;
    else { swim = false; rho = clamp(rho, R + (cam.mode === 'fly' ? (wet ? bedH + 1.5 : ground + 2.5) : cam.mode === 'drive' ? ground + 1.5 : ground + 25), R * 7); }
    cam.pos = [u[0] * rho, u[1] * rho, u[2] * rho]; if (cam.mode === 'walk' && !anim) GEO.last = cam.pos.slice(); else { GEO.last = null; GEO.stand = null; } const h = rho - R; wetEye = wet && h < ground - 0.02 ? { kind, depth: ground - h, surface: ground } : null; agl = wetEye ? h - bedH : h - ground;
    if (el && el.dataset.swim !== (swim ? '1' : '')) el.dataset.swim = swim ? '1' : '';
  }
  /** The ground a ray from the eye through the screen point (pixels) meets, as a direction; null where it meets the sky. */
  function pickAt(sx, sy) {
    const B = basis(), w = cv.clientWidth, h = cv.clientHeight, ty = Math.tan(FOV / 2), tx = ty * w / h, nx = (sx / w * 2 - 1) * tx, ny = (1 - sy / h * 2) * ty;
    const rd = unit([B.f[0] + B.r[0] * nx + B.cu[0] * ny, B.f[1] + B.r[1] * nx + B.cu[1] * ny, B.f[2] + B.r[2] * nx + B.cu[2] * ny]); let e = 0, hit = null;
    for (let i = 0; i < 5; i++) { const r = world.R + e, b = dot(cam.pos, rd), c = dot(cam.pos, cam.pos) - r * r, dd = b * b - c; if (dd < 0) return hit; const t = -b - Math.sqrt(dd); if (t < 0) return hit; hit = unit([cam.pos[0] + rd[0] * t, cam.pos[1] + rd[1] * t, cam.pos[2] + rd[2] * t]); e = elevAt(hit, 2); }
    return hit;
  }
  /** Travel to stand `alt` metres above the sea over `dir`, looking at `pitch`, in `mode`; over `dur` seconds. */
  function flyTo(dir, alt, pitch, mode, dur) {
    const from = { u: unit(cam.pos), alt: len(cam.pos) - world.R, pitch: cam.pitch }; flightReset(); cam.mode = mode; syncModes();
    anim = { t: 0, dur: dur || 2.4, from, to: { u: unit(dir), alt, pitch } };
  }
  function stepAnim(dt) {
    const a = anim; a.t += dt / a.dur; const k = Math.min(1, a.t), s = k * k * (3 - 2 * k), om = Math.acos(clamp(dot(a.from.u, a.to.u), -1, 1));
    let u = om < 1e-6 ? a.to.u : unit(mix3(a.from.u, a.to.u, Math.sin((1 - s) * om) / Math.sin(om), Math.sin(s * om) / Math.sin(om)));
    // Height is eased as a ratio (a descent from orbit slows as the ground comes up), with a rise in the middle of a long hop.
    const g0 = a.from.alt + 20, g1 = a.to.alt + 20, hop = om * world.R * 0.35 * Math.sin(PI * s), alt = Math.exp(Math.log(g0) * (1 - s) + Math.log(g1) * s) - 20 + hop, rho = world.R + Math.max(alt, cam.mode === 'fly' ? world.elev(u[0], u[1], u[2], 2) + 1.5 : elevAt(u, 2) + EYE);
    cam.pos = [u[0] * rho, u[1] * rho, u[2] * rho]; cam.pitch = a.from.pitch + (a.to.pitch - a.from.pitch) * s;
    if (a.heading != null) { const cur = headingDeg(u), df = ((a.heading - cur + 540) % 360 + 360) % 360 - 180; cam.h = headingVec(u, k >= 1 ? a.heading : cur + df * (1 - Math.exp(-dt * 5 / a.dur))); } // a kept view: the heading comes round on the way (poseGo)
    if (k >= 1) anim = null;
  }
  /* ------------------------------------------------------------------------------------------- the panel and the quick bar */
  /* The panel folds to its title (P, or PANEL in the bar down the left), and each of its sections folds on its own; both are
   * kept in this browser. The bar holds what is reached for most: the map, the tools that work on the ground, undo. */
  /* THE MENUS. The settings are in a ribbon: a row of menus under the top bar (LIGHT & WEATHER, EDIT, PLANTS & GROUND,
   * GEOLOGY, FIGURE & VEHICLE, LAND HERE), each opening a band of its controls in groups across the screen, over the view.
   * One is open at a time; its menu again, the ✕, Esc or P closes it (P, or MENU in the bar down the left, opens the last one
   * again). Which was last open is kept in this browser. */
  let rbOpen = null;
  function ribbon(k) {
    if (!el) return; if (k === rbOpen) k = null; rbOpen = k || null; const rb = $p('gvRibbon'); rb.hidden = !rbOpen; el.dataset.ribbon = rbOpen || '';
    for (const p of rb.querySelectorAll('.rb-pane')) p.hidden = p.dataset.rb !== rbOpen;
    for (const b of el.querySelectorAll('.gv-menu [data-rb]')) { const on = b.dataset.rb === rbOpen; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    if (rbOpen) lsSet('ozone.planetRibbon', rbOpen); $p('gvFoldQ').classList.toggle('active', !!rbOpen);
  }
  function panelFold() { ribbon(rbOpen || lsGet('ozone.planetRibbon') || 'light'); }
  function bindPanel() {
    for (const b of el.querySelectorAll('.gv-menu [data-rb]')) b.addEventListener('click', () => ribbon(b.dataset.rb));
    $p('gvRbClose').addEventListener('click', () => ribbon(null)); $p('gvFoldQ').addEventListener('click', () => panelFold());
    $p('gvUndoQ').addEventListener('click', () => { if (world) undo(); }); $p('gvMapBtn').addEventListener('click', () => mapOpen());
  }

  /* ------------------------------------------------------------------------------------------------------ the plan map */
  /* The whole planet flat (equirectangular: longitude across, latitude up), drawn by PL.planRows a few rows a frame, coarse
   * first (every 8th row, copied down) and then finer, at half the screen's pixels. While the map is open the globe is not
   * drawn. Drag moves it, pinch or the wheel zooms (to about 4 m a pixel); the picture is redrawn for the new view when the
   * gesture ends, the old one shown stretched until then. Over it: the roads, the towns, where you are and which way you face,
   * the vehicle, a marked spot. A tap puts a pin, with what is there and how far; GO travels there in the way chosen (the
   * way you travel now, to begin with), a double tap goes at once. */
  const MAP = { open: false, cv: null, ctx: null, v: null, job: null, prev: null, pin: null, as: 'walk', world: null, live: false, pts: new Map(), pinch: 0, moved: 0, tapAt: 0, idle: 0, dirty: false };
  const MAP_SC = 0.5, MAP_PASS = [[8, 0], [8, 4], [4, 2], [2, 1]];
  function mapFitPpd() { const r = MAP.cv.getBoundingClientRect(); return Math.min(r.width / 360, r.height / 180); }
  function mapMax() { return world.R * PI / 180 / 4; }
  function mapClamp() { const r = MAP.cv.getBoundingClientRect(), v = MAP.v; v.ppd = clamp(v.ppd, mapFitPpd() * 0.85, mapMax()); const half = r.height / 2 / v.ppd; v.lat = half >= 90 ? 0 : clamp(v.lat, -90 + half, 90 - half); }
  function mapHere() { const ll = PL.latLon(modeFrom()); MAP.v.lat = ll[0]; MAP.v.lon = ll[1]; mapClamp(); MAP.dirty = true; }
  function mapOpen() {
    if (!world || MAP.open) return; MAP.open = true; $p('gvMap').hidden = false; keys.clear(); mapSize();
    if (MAP.world !== world) { MAP.world = world; MAP.pin = null; MAP.prev = null; MAP.v = { lat: 0, lon: 0, ppd: mapFitPpd() }; $p('gvMapGo').hidden = true; }
    keys.clear();STICK.x=STICK.y=0; if(cam.mode==='fly')flightHover();
    MAP.as = cam.mode; mapAs(); mapHere(); mapLoop();
  }
  function mapClose() { MAP.open = false; $p('gvMap').hidden = true; MAP.pts.clear(); cv.focus({ preventScroll: true }); }
  function mapSize() { const c = MAP.cv, r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2); if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); MAP.dirty = true; } }
  /** The view's edges in degrees: west, east, north, south. */
  function mapBounds() { const r = MAP.cv.getBoundingClientRect(), v = MAP.v; return { lon0: v.lon - r.width / 2 / v.ppd, lon1: v.lon + r.width / 2 / v.ppd, lat0: v.lat + r.height / 2 / v.ppd, lat1: v.lat - r.height / 2 / v.ppd }; }
  /** The diagnostic layer's colour for the map's land (null with none). */
  function envMapColour() { if (!PENV || ENV.layer === 'off' || !world || !world.env) return null; const a = {}, L = ENV.layer; return (d, e, slope) => PENV.colour(L, world.env.attributes(d, e, slope, 0, a)); }
  /** The map as drawn, as a PNG file: the planet, the view and the layer in its name. */
  function mapPng() {
    const J = MAP.job; if (!J || !world) return; J.cx.putImageData(J.img, 0, 0); const ll = (v) => v.toFixed(2), wrap = (v) => ((((v + 180) % 360) + 360) % 360) - 180, mid = (J.lat0 + J.lat1) / 2, mlon = wrap((J.lon0 + J.lon1) / 2); const nm = `ozone-planet-${world.p.seed}-${J.layer === 'off' ? 'map' : J.layer}-${ll(mid)}_${ll(mlon)}.png`;
    J.cv.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nm; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
  }
  function mapRestart() {
    const r = MAP.cv.getBoundingClientRect(), w = Math.max(8, Math.ceil(r.width * MAP_SC)), h = Math.max(8, Math.ceil(r.height * MAP_SC));
    if (MAP.job && MAP.job.pass > 0) MAP.prev = MAP.job; // what was drawn stays under the new picture until it is filled in
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    MAP.job = Object.assign(mapBounds(), { w, h, rgba: new Uint8ClampedArray(w * h * 4), cv: c, cx: c.getContext('2d'), img: null, pass: 0, j: 0, rows: 0, layer: ENV.layer, colour: envMapColour() }); MAP.job.img = new ImageData(MAP.job.rgba, w, h); MAP.dirty = false;
  }
  /** Some rows of the picture, for about `ms` milliseconds. */
  function mapWork(ms) { planWork(MAP.job, ms); }
  /** Some rows of a picture J (the map's or the mini map's), for about `ms` milliseconds. */
  function planWork(J, ms) {
    if (!J || J.pass >= MAP_PASS.length) return; const t0 = performance.now(); let did = false;
    while (J.pass < MAP_PASS.length && performance.now() - t0 < ms) {
      const [st, off] = MAP_PASS[J.pass], j = off + J.j * st; if (j >= J.h) { J.pass++; J.j = 0; continue; }
      J.step = J.pass === 0 ? 8 : J.pass === 1 ? 4 : J.pass === 2 ? 2 : 1; PL.planRows(world, J, j, j + 1); J.j++; did = true;
    }
    if (did) J.cx.putImageData(J.img, 0, 0);
  }
  const mapXY = (lat, lon) => { const r = MAP.cv.getBoundingClientRect(), v = MAP.v; let dl = lon - v.lon; dl -= Math.round(dl / 360) * 360; return [r.width / 2 + dl * v.ppd, r.height / 2 - (lat - v.lat) * v.ppd]; };
  const mapLL = (x, y) => { const r = MAP.cv.getBoundingClientRect(), v = MAP.v; return [v.lat - (y - r.height / 2) / v.ppd, v.lon + (x - r.width / 2) / v.ppd]; };
  function mapDraw() {
    const c = MAP.cv, x = MAP.ctx, r = c.getBoundingClientRect(), dpr = c.width / Math.max(r.width, 1), v = MAP.v; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#071018'; x.fillRect(0, 0, r.width, r.height); x.imageSmoothingEnabled = true;
    const put = (J) => { if (!J) return; x.drawImage(J.cv, r.width / 2 + (J.lon0 - v.lon) * v.ppd, r.height / 2 - (J.lat0 - v.lat) * v.ppd, (J.lon1 - J.lon0) * v.ppd, (J.lat0 - J.lat1) * v.ppd); }; // the view's longitude is never wrapped, so a picture's place is its own
    put(MAP.prev); put(MAP.job);
    // The lines of latitude and longitude, every 30° (finer as the map is zoomed).
    const g = v.ppd > 40 ? 1 : v.ppd > 12 ? 5 : v.ppd > 4 ? 10 : 30, B = mapBounds(); x.strokeStyle = '#ffffff1c'; x.lineWidth = 1; x.beginPath();
    for (let lo = Math.ceil(B.lon0 / g) * g; lo <= B.lon1; lo += g) { const px = r.width / 2 + (lo - v.lon) * v.ppd; x.moveTo(px, Math.max(0, mapXY(90, lo)[1])); x.lineTo(px, Math.min(r.height, mapXY(-90, lo)[1])); }
    for (let la = Math.ceil(Math.max(B.lat1, -90) / g) * g; la <= Math.min(B.lat0, 90); la += g) { const py = mapXY(la, 0)[1]; x.moveTo(0, py); x.lineTo(r.width, py); } x.stroke();
    // The roads, and the towns they join.
    const RD = world.roads; if (RD) { const P = RD.data.P, L = RD.data.L; x.strokeStyle = '#f2e3c0b0'; x.lineWidth = v.ppd > 20 ? 1.6 : 1; x.beginPath();
      for (let l = 0; l + 1 < L.length; l++) { let pv = null; for (let i = L[l]; i < L[l + 1]; i++) { const ll = PL.latLon([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), q = mapXY(ll[0], ll[1]); if (pv && Math.abs(q[0] - pv[0]) < r.width / 2) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); pv = q; } } x.stroke();
      const T = RD.data.T; if (T) { x.fillStyle = '#fff3d6'; for (let i = 0; i < T.length; i += 3) { const ll = PL.latLon(unit([T[i], T[i + 1], T[i + 2]])), q = mapXY(ll[0], ll[1]); x.fillRect(q[0] - 2, q[1] - 2, 4, 4); } } }
    if(ROAD.preview){
      x.beginPath();x.strokeStyle=ROAD.preview.problem?'#ffab64':'#88eaff';x.lineWidth=3;
      let prev=null;
      for(const d of ROAD.preview.points){
        const ll=PL.latLon(d),q=mapXY(...ll);
        if(prev&&Math.abs(q[0]-prev[0])<r.width/2)x.lineTo(...q);else x.moveTo(...q);
        prev=q;
      }
      x.stroke();
    }
    const dot2 = (d, col, rad) => { const ll = PL.latLon(d), q = mapXY(ll[0], ll[1]); x.beginPath(); x.arc(q[0], q[1], rad, 0, 2 * PI); x.fillStyle = col; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#000a'; x.stroke(); return q; };
    trackPaint(x, mapXY, r.width, v.ppd > 200 ? 1.2 : 1);
    if (marker) dot2(marker, '#ffd166', 4);
    if (DRV.car) dot2(DRV.car.up, '#7fd3ff', 4);
    { // where you are, and the way you face (east and north at your place, against your heading)
      const B2 = basis(), fr = PL.frame(B2.u), q = dot2(B2.u, '#c9ee9d', 5.5), a = Math.atan2(dot(B2.h, fr.e), dot(B2.h, fr.n)); x.save(); x.translate(q[0], q[1]); x.rotate(a); x.beginPath(); x.moveTo(0, -20); x.lineTo(7, -8); x.lineTo(-7, -8); x.closePath(); x.fillStyle = '#c9ee9d'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#000b'; x.stroke(); x.restore(); }
    if (MAP.pin) { const q = mapXY(MAP.pin.lat, MAP.pin.lon); x.beginPath(); x.moveTo(q[0], q[1]); x.arc(q[0], q[1] - 18, 8, PI * 0.75, PI * 2.25); x.closePath(); x.fillStyle = '#ff6b5a'; x.fill(); x.strokeStyle = '#0009'; x.lineWidth = 1.5; x.stroke(); x.beginPath(); x.arc(q[0], q[1] - 18, 3, 0, 2 * PI); x.fillStyle = '#fff'; x.fill(); }
    const J = MAP.job; if (J && J.pass < MAP_PASS.length) { x.fillStyle = '#9fb8cf'; x.font = '11px system-ui,sans-serif'; x.fillText('drawing ' + Math.round(100 * (J.pass + J.j * MAP_PASS[J.pass][0] / J.h) / MAP_PASS.length) + '%', 12, r.height - 12); }
  }
  function mapLoop() { if (!MAP.open) return; requestAnimationFrame(mapLoop); mapSize(); if (MAP.dirty && !MAP.pts.size && performance.now() > MAP.idle) mapRestart(); mapWork(9); mapDraw(); }
  function mapAs() { if (MAP.as === 'drive' && !PD) MAP.as = 'walk'; for (const b of el.querySelectorAll('[data-gvgo]')) { const on = b.dataset.gvgo === MAP.as; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.hidden = b.dataset.gvgo === 'drive' && !PD; } }
  function mapPin(lat, lon) {
    const d = PL.dirOf(lat, lon); MAP.pin = { lat, lon, d }; $p('gvMapPin').textContent = pinText(d, modeFrom()); $p('gvMapGo').hidden = false;
  }

  /** Go to a direction on the planet, arriving in the way `as`: from orbit over it, flying low over it, standing on it, or in a
   *  vehicle on it (on a road if one is within 300 m). The hop takes longer the farther it is. */
  function travel(d, as) {
    if (!world) return; const R = world.R, far = Math.acos(clamp(dot(d, unit(cam.pos)), -1, 1)) * R, dur = clamp(1.4 + Math.log10(1 + far / 150) * 0.85, 1.4, 4.6), g = elevAt(d, 0.6); anim = null;
    if (as === 'orbit') { marker = d; spotAt = 0; flyTo(d, clamp(cam.mode === 'orbit' ? len(cam.pos) - R : R * 0.2, g + 300, R * 0.6), -PI / 2, 'orbit', dur); }
    else { marker = null; if (as === 'fly') flyTo(d, Math.max(g, 0) + 60, -0.25, 'fly', dur); else if (as === 'drive' && PD) { const nr = nearRoad(d, 300); DRV.car = null; DRV.spawn = nr || { dir: d, f: basis().h }; flyTo(DRV.spawn.dir, elevAt(DRV.spawn.dir, 0.6) + 3, -0.16, 'drive', dur); driveModel(DRV.id); } else flyTo(d, g + EYE, 0, 'walk', dur); }
    syncModes();
  }
  function mapGo() { if (!MAP.pin) return; const d = MAP.pin.d; mapClose(); travel(d, MAP.as); }
  function mapBind() {
    MAP.cv = $p('gvMapCv'); MAP.ctx = MAP.cv.getContext('2d'); const c = MAP.cv;
    $p('gvMapPng').addEventListener('click', mapPng);
    $p('gvMapClose').addEventListener('click', mapClose); $p('gvMapGoBtn').addEventListener('click', mapGo);
    $p('gvMapFit').addEventListener('click', () => { MAP.v.ppd = mapFitPpd(); MAP.v.lat = 0; mapClamp(); MAP.dirty = true; }); $p('gvMapHere').addEventListener('click', () => { mapHere(); });
    for (const b of el.querySelectorAll('[data-gvgo]')) b.addEventListener('click', () => { MAP.as = b.dataset.gvgo; mapAs(); });
    const zoomAt = (x, y, f) => { const a = mapLL(x, y); MAP.v.ppd *= f; mapClamp(); const b = mapLL(x, y); MAP.v.lon += a[1] - b[1]; MAP.v.lat += a[0] - b[0]; mapClamp(); MAP.dirty = true; MAP.idle = performance.now() + 220; };
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (!MAP.open) return; const p = pos(e); zoomAt(p[0], p[1], Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016))); }, { passive: false });
    c.addEventListener('pointerdown', (e) => { if (!MAP.open) return; c.setPointerCapture(e.pointerId); const p = pos(e); MAP.pts.set(e.pointerId, { x: p[0], y: p[1] }); if (MAP.pts.size === 1) MAP.moved = 0; else { const [a, b] = [...MAP.pts.values()]; MAP.pinch = Math.hypot(a.x - b.x, a.y - b.y); MAP.moved = 99; } });
    c.addEventListener('pointermove', (e) => { if (!MAP.open) return; const q = MAP.pts.get(e.pointerId), p = pos(e);
      if (!q) { const ll = mapLL(p[0], p[1]); if (ll[0] <= 90 && ll[0] >= -90 && !MAP.pin) $p('gvMapRead').textContent = Math.abs(ll[0]).toFixed(2) + '°' + (ll[0] < 0 ? 'S' : 'N') + ' · tap a place, then GO · drag to move · pinch or wheel to zoom · double-tap to go at once'; return; }
      const dx = p[0] - q.x, dy = p[1] - q.y; q.x = p[0]; q.y = p[1];
      if (MAP.pts.size === 2) { const [a, b] = [...MAP.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / Math.max(MAP.pinch, 1)); MAP.pinch = d; MAP.v.lon -= dx / 2 / MAP.v.ppd; MAP.v.lat += dy / 2 / MAP.v.ppd; mapClamp(); return; }
      MAP.moved += Math.abs(dx) + Math.abs(dy); if (MAP.moved > 6) { MAP.v.lon -= dx / MAP.v.ppd; MAP.v.lat += dy / MAP.v.ppd; mapClamp(); MAP.dirty = true; } });
    const up = (e) => { const q = MAP.pts.get(e.pointerId); MAP.pts.delete(e.pointerId); MAP.idle = performance.now() + 120; if (!q || MAP.moved > 6 || MAP.pts.size) return;
      const ll = mapLL(q.x, q.y); if (ll[0] > 90 || ll[0] < -90) return; const now = performance.now(), dbl = now - MAP.tapAt < 330; MAP.tapAt = now; mapPin(ll[0], ll[1]); if (dbl) mapGo(); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', (e) => { MAP.pts.delete(e.pointerId); });
  }

  /* ------------------------------------------------------------------------------------- a pin on the globe, and GO */
  /* In ORBIT (or flying), a tap on the globe marks the spot, as the map's tap does, with what is there and how far, and the
   * same choice of how to arrive; GO travels there. The pin is also LAND HERE's spot. ✕ or Esc takes it away. */
  /** What is at the direction d, and how far it is from `from`: the text of a pin. */
  function pinText(d, from) {
    const ll = PL.latLon(d), lat = ll[0], lon = ((ll[1] + 540) % 360) - 180, e = world.elev(d[0], d[1], d[2], 2), wo = [0, 0, 0, 0], k = world.water(d[0], d[1], d[2], 2, wo), id = world.biome(d[0], d[1], d[2], e, 0), far = Math.acos(clamp(dot(d, from), -1, 1)) * world.R;
    const what = k === 1 ? 'Sea, ' + Math.round(-e) + ' m deep' : k === 2 ? 'Lake' : k === 3 ? 'River' : (PL.BIOMES[id] ? PL.BIOMES[id].name : id) + ', ' + Math.round(e) + ' m';
    return Math.abs(lat).toFixed(2) + '°' + (lat < 0 ? 'S' : 'N') + ' ' + Math.abs(lon).toFixed(2) + '°' + (lon < 0 ? 'W' : 'E') + ' · ' + what + ' · ' + km(far) + ' away';
  }
  function globePin(d) {
    marker = d; spotAt = 0; MAP.as = cam.mode === 'orbit' ? (lsGet('ozone.planetGoAs') || 'walk') : cam.mode; mapAs();
    $p('gvGoPin').textContent = pinText(d, cam.mode === 'drive' && DRV.car ? DRV.car.up : unit(cam.pos)); $p('gvGo').hidden = false;
  }
  function globeUnpin() { $p('gvGo').hidden = true; }
  function globeGo() { const d = marker; globeUnpin(); if (!d) return; lsSet('ozone.planetGoAs', MAP.as); travel(d, MAP.as); }

  /* --------------------------------------------------------------------------------------------------- the track log */
  /* Where you have walked, flown and driven on this planet (planettrack.js keeps it; ORBIT is not logged, nor the hops of
   * GO), kept in this browser per planet. Drawn on the map and the mini map, and, ticked, over the globe from high up: walked
   * in orange dots, driven in solid pink, flown in blue dashes. TRAVEL & TRACK ▸ Track log saves it as GeoJSON or clears it. */
  const PT = window.OzonePlanetTrack;
  const TRK = { T: null, key: '', on: lsGet('ozone.planetTrackOn') !== '0', map: lsGet('ozone.planetTrackMap') !== '0', globe: lsGet('ozone.planetTrackGlobe') === '1', dirty: false, savedAt: 0, lookAt: 0, gen: 0, pos: new WeakMap(), drawn: '' };
  function trackLoad() {
    if (!PT || !world) return; const k = 'ozone.planetTrack.' + PL.paramKey(world.p); if (k === TRK.key) return;
    trackSave(); TRK.key = k; TRK.T = PT.parse(lsGet(k) || ''); TRK.gen++; TRK.pos = new WeakMap(); trackStats();
  }
  function trackSave() {
    if (!TRK.T || !TRK.dirty || !TRK.key) return; TRK.dirty = false; TRK.savedAt = performance.now();
    if (TRK.T.segs.length) lsSet(TRK.key, PT.serialize(TRK.T)); else try { localStorage.removeItem(TRK.key); } catch (e) { /* no storage */ }
  }
  function trackStats() {
    const o = $p('gvTrackStats'); if (!o) return; if (!TRK.T || !TRK.T.segs.length) { o.textContent = 'No track yet on this planet'; return; }
    const s = PT.stats(TRK.T, world.R), bits = []; if (s.walk) bits.push('walked ' + km(s.walk)); if (s.drive) bits.push('driven ' + km(s.drive)); if (s.fly) bits.push('flown ' + km(s.fly));
    o.textContent = (bits.join(' · ') || 'started') + ' · ' + s.points + ' points';
  }
  /** One look at where you are (a few a second): the log goes on if you are walking, flying or driving. */
  function trackLook(now) {
    if (!PT || !TRK.T || now - TRK.lookAt < 250) return; TRK.lookAt = now;
    if (TRK.on) { const d = cam.mode === 'drive' && DRV.car ? DRV.car.up : unit(cam.pos), ll = PL.latLon(d); if (PT.step(TRK.T, ll[0], ll[1], anim ? null : cam.mode, world.R)) { TRK.dirty = true; TRK.gen++; } }
    if (TRK.dirty && now - TRK.savedAt > 5000) { trackSave(); trackStats(); }
  }
  /** Draw the track with a 2D context: xy(lat, lon) gives a point's place in pixels; W the width (a jump of half of it is the
   *  map's wrap at 180°, not a line). */
  function trackPaint(x, xy, W, scale) {
    if (!PT || !TRK.T || !TRK.map || !TRK.T.segs.length) return; const k = scale || 1; x.save(); x.lineCap = 'round'; x.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) for (const g of TRK.T.segs) {
      const S = PT.STYLE[g.m], p = g.p; x.beginPath(); let pv = null;
      for (let i = 0; i < p.length; i += 2) { const q = xy(p[i], p[i + 1]); if (pv && Math.abs(q[0] - pv[0]) < W / 2) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); pv = q; }
      if (p.length === 2) { x.lineTo(pv[0] + 0.01, pv[1]); }
      x.setLineDash(pass ? S.dash.map((v) => v * k) : []); x.lineWidth = (pass ? S.w : S.w + 2.4) * k; x.strokeStyle = pass ? S.col : '#000000a0'; x.stroke();
    }
    x.restore();
  }
  /** A piece's points as places in space (m), on the ground (kept: only new points are worked out). */
  function trackXYZ(g) {
    let c = TRK.pos.get(g); if (!c) TRK.pos.set(g, c = { a: [], n: 0 }); const n = g.p.length / 2, from = Math.max(0, Math.min(c.n, n) - 1);
    for (let i = from; i < n; i++) { const d = PL.dirOf(g.p[i * 2], g.p[i * 2 + 1]), r = world.R + Math.max(world.elev(d[0], d[1], d[2], 8), 0) + 2; c.a[i * 3] = d[0] * r; c.a[i * 3 + 1] = d[1] * r; c.a[i * 3 + 2] = d[2] * r; }
    c.n = n; c.a.length = n * 3; return c.a;
  }
  /** The track over the globe (a 2D layer over the picture), from high enough that the ground does not hide it: points over
   *  the horizon are left out. Drawn again only when the view or the track changes. */
  function trackGlobe() {
    const c = $p('gvTrackCv'), want = !!(PT && TRK.T && TRK.globe && TRK.T.segs.length && agl > 150 && !anim), W = cv.clientWidth, H = cv.clientHeight;
    if (!want) { if (TRK.drawn) { c.getContext('2d').clearRect(0, 0, c.width, c.height); TRK.drawn = ''; } return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2), key = cam.pos.map((v) => v.toFixed(1)).join() + cam.h.map((v) => v.toFixed(5)).join() + cam.pitch.toFixed(5) + W + 'x' + H + ':' + TRK.gen;
    if (key === TRK.drawn) return; TRK.drawn = key;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); x.globalAlpha = clamp((agl - 150) / 500, 0, 1);
    const B = basis(), ty = Math.tan(FOV / 2), tx = ty * W / H, C = cam.pos; x.lineCap = 'round'; x.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) for (const g of TRK.T.segs) {
      const S = PT.STYLE[g.m], a = trackXYZ(g), n = a.length / 3; x.beginPath(); let on = false;
      for (let i = 0; i < n; i++) {
        const P0 = a[i * 3], P1 = a[i * 3 + 1], P2 = a[i * 3 + 2], v0 = P0 - C[0], v1 = P1 - C[1], v2 = P2 - C[2], z = v0 * B.f[0] + v1 * B.f[1] + v2 * B.f[2];
        if (z < 1 || -(P0 * v0 + P1 * v1 + P2 * v2) < 0) { on = false; continue; } // behind the eye, or over the horizon
        const sx = W / 2 + (v0 * B.r[0] + v1 * B.r[1] + v2 * B.r[2]) / z / tx * W / 2, sy = H / 2 - (v0 * B.cu[0] + v1 * B.cu[1] + v2 * B.cu[2]) / z / ty * H / 2;
        if (on) x.lineTo(sx, sy); else { x.moveTo(sx, sy); x.lineTo(sx + 0.01, sy); } on = true;
      }
      x.setLineDash(pass ? S.dash : []); x.lineWidth = pass ? S.w : S.w + 2.4; x.strokeStyle = pass ? S.col : '#000000a0'; x.stroke();
    }
  }
  function trackFile() {
    if (!TRK.T || !TRK.T.segs.length) { say('There is no track to save yet: walk, fly or drive with Log my track ticked.'); return; }
    const nm = (wname || 'planet').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'planet', gj = PT.geojson(TRK.T, wname + ' track', world.R);
    gj.planet = { name: wname, seed: world.p.seed, radius_m: world.R, note: 'Longitude and latitude on this generated planet, not on Earth' };
    const b = new Blob([JSON.stringify(gj)], { type: 'application/geo+json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `ozone-${nm}-track.geojson`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function trackBind() {
    const on = $p('gvTrackOn'), mp = $p('gvTrackMap'), gb = $p('gvTrackGlobe'); if (!on) return; on.checked = TRK.on; mp.checked = TRK.map; gb.checked = TRK.globe;
    if (!PT) { for (const e of [on, mp, gb, $p('gvTrackSave'), $p('gvTrackClear')]) e.disabled = true; }
    on.addEventListener('change', () => { TRK.on = on.checked; lsSet('ozone.planetTrackOn', TRK.on ? '1' : '0'); if (TRK.T) TRK.T.cur = null; });
    mp.addEventListener('change', () => { TRK.map = mp.checked; lsSet('ozone.planetTrackMap', TRK.map ? '1' : '0'); });
    gb.addEventListener('change', () => { TRK.globe = gb.checked; lsSet('ozone.planetTrackGlobe', TRK.globe ? '1' : '0'); TRK.drawn = 'x'; });
    $p('gvTrackSave').addEventListener('click', trackFile);
    $p('gvTrackClear').addEventListener('click', () => { if (!TRK.T || !TRK.T.segs.length) return; if (!confirm('Take away the whole track on this planet? This cannot be undone.')) return; PT.clear(TRK.T); TRK.dirty = true; TRK.gen++; trackSave(); trackStats(); });
  }

  /* ------------------------------------------------------------------------------------------------------ the mini map */
  /* A small map of the country round you, north up, in the corner: where you are and which way you face, the pin, and the
   * track. − and + show more or less of it (about three times the height you are at, to begin with, halved or doubled);
   * ▾ folds it to a button. A tap on it opens the map with a pin there. It is drawn a few rows a frame, like the map, over
   * a square a little larger than it shows, so it is drawn again only when you have gone a good way or the scale changes. */
  const MINI = { on: lsGet('ozone.planetMini') !== '0', cv: null, ctx: null, job: null, z: clamp(Number(lsGet('ozone.planetMiniZoom')) || 0, -6, 8), drawAt: 0, span: 0 };
  const MINI_PX = 120, MINI_PAD = 1.6;
  function miniSpan() { const raw = clamp(Math.max(agl * 3, 600) * Math.pow(2, MINI.z), 150, PI * world.R); return Math.min(Math.pow(2, Math.round(Math.log2(raw))), PI * world.R); }
  function miniSync() { const on = MINI.on && !!world; $p('gvMini').hidden = !on; $p('gvMiniShow').hidden = on || !world; }
  function miniRestart(lat, lon, span) {
    const dLat = span * MINI_PAD / (world.R * PI / 180), dLon = dLat / Math.max(Math.cos(lat * PI / 180), 0.05), w = MINI_PX, h = MINI_PX;
    const J = { lat0: lat + dLat / 2, lat1: lat - dLat / 2, lon0: lon - dLon / 2, lon1: lon + dLon / 2, w, h, rgba: new Uint8ClampedArray(w * h * 4), pass: 0, j: 0, span, lat, lon, world };
    J.img = new ImageData(J.rgba, w, h); J.cv = document.createElement('canvas'); J.cv.width = w; J.cv.height = h; J.cx = J.cv.getContext('2d'); MINI.job = J;
  }
  function miniFrame(now) {
    if (!MINI.on || !world || !MINI.cv) return; const u = cam.mode === 'drive' && DRV.car ? DRV.car.up : unit(cam.pos), ll = PL.latLon(u), span = miniSpan(), J = MINI.job;
    if (!J || J.world !== world || J.span !== span || PT && PT.dist(world.R, J.lat, J.lon, ll[0], ll[1]) > span * 0.28) miniRestart(ll[0], ll[1], span);
    planWork(MINI.job, anim ? 1 : 2.5);
    if (now - MINI.drawAt < 70) return; MINI.drawAt = now; MINI.span = span;
    const c = MINI.cv, r = c.getBoundingClientRect(); if (!r.width) return; const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    const x = MINI.ctx, W = r.width, H = r.height, M = MINI.job, ppd = W / (span / (world.R * PI / 180)), cl = Math.max(Math.cos(ll[0] * PI / 180), 0.05);
    const xy = (la, lo) => { let dl = lo - ll[1]; dl -= Math.round(dl / 360) * 360; return [W / 2 + dl * cl * ppd, H / 2 - (la - ll[0]) * ppd]; };
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#071018'; x.fillRect(0, 0, W, H); x.imageSmoothingEnabled = true;
    { const a = xy(M.lat0, M.lon0), b = xy(M.lat1, M.lon1); x.drawImage(M.cv, a[0], a[1], b[0] - a[0], b[1] - a[1]); }
    trackPaint(x, xy, W * 50, 0.85);
    if (marker) { const ml = PL.latLon(marker), q = xy(ml[0], ml[1]); if (q[0] > -10 && q[0] < W + 10 && q[1] > -10 && q[1] < H + 10) { x.beginPath(); x.arc(q[0], q[1], 4, 0, 2 * PI); x.fillStyle = '#ff6b5a'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#000b'; x.stroke(); } }
    { const B = basis(), fr = PL.frame(u), a = Math.atan2(dot(B.h, fr.e), dot(B.h, fr.n)); x.save(); x.translate(W / 2, H / 2); x.rotate(a); x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 6); x.lineTo(0, 3); x.lineTo(-6, 6); x.closePath(); x.fillStyle = '#c9ee9d'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#000c'; x.stroke(); x.restore(); }
    x.fillStyle = '#e4edf5'; x.font = '600 9px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('N', W / 2, 11);
    $p('gvMiniScale').textContent = km(span) + ' across' + (M.pass < MAP_PASS.length ? ' · drawing' : '');
  }
  function miniBind() {
    MINI.cv = $p('gvMiniCv'); MINI.ctx = MINI.cv.getContext('2d'); $p('gvMiniOn').checked = MINI.on;
    const set = (on) => { MINI.on = on; lsSet('ozone.planetMini', on ? '1' : '0'); $p('gvMiniOn').checked = on; miniSync(); };
    $p('gvMiniOn').addEventListener('change', (e) => set(e.target.checked)); $p('gvMiniFold').addEventListener('click', () => set(false)); $p('gvMiniShow').addEventListener('click', () => set(true));
    const zoom = (dz) => { MINI.z = clamp(MINI.z + dz, -6, 8); lsSet('ozone.planetMiniZoom', String(MINI.z)); MINI.drawAt = 0; };
    $p('gvMiniIn').addEventListener('click', () => zoom(-1)); $p('gvMiniOut').addEventListener('click', () => zoom(1));
    MINI.cv.addEventListener('click', (e) => { if (!world || !MINI.span) return; const r = MINI.cv.getBoundingClientRect(), u = cam.mode === 'drive' && DRV.car ? DRV.car.up : unit(cam.pos), ll = PL.latLon(u), ppd = r.width / (MINI.span / (world.R * PI / 180)), cl = Math.max(Math.cos(ll[0] * PI / 180), 0.05);
      const lat = clamp(ll[0] - (e.clientY - r.top - r.height / 2) / ppd, -89.9, 89.9), lon = ll[1] + (e.clientX - r.left - r.width / 2) / ppd / cl;
      mapOpen(); MAP.v.lat = lat; MAP.v.lon = lon; MAP.v.ppd = Math.max(mapFitPpd(), MAP.cv.getBoundingClientRect().width / (MINI.span * 3 / (world.R * PI / 180))); mapClamp(); MAP.dirty = true; mapPin(lat, lon); });
  }

  /* Changing the way of travelling carries on from where you are. On the ground or in the air that is the point under the eye
   * (in DRIVE, the vehicle), with your heading kept: WALK comes down to the ground there, FLY lifts off from it, DRIVE puts a
   * vehicle there facing your way (on a road only if one is within a few metres), ORBIT climbs straight up over it. From ORBIT,
   * where you are is the spot you marked, else the middle of the view. A vehicle left more than 25 m away is not gone back to:
   * a new one is put where you are. */
  function modeFrom() { const here = unit(cam.pos); if (cam.mode === 'orbit') return marker || pickAt(cv.clientWidth / 2, cv.clientHeight / 2) || here; return cam.mode === 'drive' && DRV.car ? DRV.car.up : here; }
  function setMode(mode) {
    if (!world || mode === cam.mode && !anim) return; flightReset(); resetRoad(); const R = world.R, at = modeFrom(), was = cam.mode, low = was !== 'orbit' && agl < 60, gAt = elevAt(at, 0.6);
    if (was !== 'orbit') marker = null; anim = null;
    if (was === 'drive' && DRV.car && mode === 'walk') { const c = DRV.car, sd = unit(cross(c.up, c.fwd)), w = R + c.alt, half = (PD.SPECS[DRV.id] || PD.SPECS.raptor).half[0] + 1; const p = unit([c.up[0] * w + sd[0] * half, c.up[1] * w + sd[1] * half, c.up[2] * w + sd[2] * half]); cam.h = c.fwd; flyTo(p, elevAt(p, 0.6) + EYE, 0, 'walk', 0.6); syncModes(); return; } /* out beside the vehicle, not inside it */
    if (mode === 'walk') flyTo(at, gAt + EYE, low ? clamp(cam.pitch, -0.6, 0.6) : 0, 'walk', low ? 0.5 : agl > 2000 ? 3.2 : 2);
    else if (mode === 'fly') { if (was === 'orbit') { cam.mode = 'fly'; } else flyTo(at, Math.max(len(cam.pos) - R, gAt + 12), clamp(cam.pitch, -0.6, 0.3), 'fly', 0.7); }
    else if (mode === 'drive') { if (!PD) return; const c = DRV.car, near = c && Math.acos(clamp(dot(c.up, at), -1, 1)) * R < 25;
      if (near) { DRV.spawn = null; flyTo(c.up, c.alt + 3, -0.16, 'drive', 0.6); }
      else { const nr = nearRoad(at, was === 'orbit' ? 300 : 30); DRV.car = null; DRV.spawn = nr || { dir: at, f: basis().h };
        flyTo(DRV.spawn.dir, elevAt(DRV.spawn.dir, 0.6) + 3, -0.16, 'drive', low ? 0.6 : agl > 2000 ? 3.2 : 2); }
      driveModel(DRV.id); say(world.roads ? '' : 'This planet has no roads (tick Roads on the start screen when making one): drive across its ground.'); }
    else { const alt = Math.max(len(cam.pos) - R, gAt + 400, R * 0.15); flyTo(at, Math.min(alt, R * 0.6), -PI / 2, 'orbit', 2); }
    syncModes();
  }
  const FLIGHT={mode:'asl',target:NaN,profile:1,cruise:false,forward:0,side:0,lifting:false,vertical:0,wheel:0,wheelTime:0};
  const STICK={x:0,y:0,id:null},PADIN={forward:0,side:0,lift:0,fast:false,brake:false}; // the touch stick, and a gamepad's axes for this frame (gamepad.js; zero without one)
  const flightSpeeds=NAV.FLIGHT_SPEEDS,flightNames=NAV.FLIGHT_PROFILES;
  const flightWater=[0,0,0,0];
  function flightGround(u){
    world.water(u[0],u[1],u[2],.7,flightWater);
    return Math.max(flightWater[0],flightWater[1]);
  }
  function flightTarget(value){
    if(!world||!Number.isFinite(value))return;
    const low=FLIGHT.mode==='agl'?3:-world.R*.2;
    FLIGHT.target=clamp(value,low,world.R*6);
  }
  function flightCapture(){
    const h=len(cam.pos)-world.R;
    flightTarget(h-(FLIGHT.mode==='agl'?flightGround(unit(cam.pos)):0));
  }
  function flightReset(){
    FLIGHT.target=NaN;FLIGHT.cruise=false;FLIGHT.forward=FLIGHT.side=FLIGHT.vertical=0;FLIGHT.lifting=false;
  }
  function flightNudge(amount){
    if(!Number.isFinite(FLIGHT.target))flightCapture();
    flightTarget(FLIGHT.target+amount);
    flightRead();
  }
  function flightRead(){
    if(!world||cam.mode!=='fly')return;
    const alt=len(cam.pos)-world.R,ground=flightGround(unit(cam.pos));
    $p('gvProfile').textContent=flightNames[FLIGHT.profile];
    $p('gvCruise').setAttribute('aria-pressed',String(FLIGHT.cruise));
    $p('gvAltMode').textContent=FLIGHT.mode==='asl'?'Hold ASL':'Follow AGL';
    if(document.activeElement!==$p('gvAlt')&&Number.isFinite(FLIGHT.target))$p('gvAlt').value=String(Math.round(FLIGHT.target));
    $p('gvFlightRead').textContent=Math.round(Math.hypot(FLIGHT.forward,FLIGHT.side)*3.6)+' km/h · '+
      Math.round(alt)+' m ASL · '+Math.round(alt-ground)+' m AGL · '+FLIGHT.vertical.toFixed(1)+' m/s';
  }
  function flightMode(){
    FLIGHT.mode=FLIGHT.mode==='asl'?'agl':'asl';flightCapture();flightRead();
  }
  function flightHover(){
    flightReset();flightCapture();flightRead();
  }
  function flightStep(dt,k){
    if(!Number.isFinite(FLIGHT.target))flightCapture();
    const turn=k('arrowright','arrowleft');
    if(turn)yaw(-turn*dt*1.6);
    cam.pitch=clamp(cam.pitch+k('arrowup','arrowdown')*dt,-1.53,1.45);
    const B=basis(),forward=clamp(k('w','s')+STICK.y+PADIN.forward,-1,1),side=clamp(k('d','a')+STICK.x+PADIN.side,-1,1);
    const brake=keys.has(' ')||PADIN.brake,boost=keys.has('shift')||PADIN.fast;
    if(brake||forward<0)FLIGHT.cruise=false;
    const drive=FLIGHT.cruise?1:forward,scale=Math.max(1,Math.hypot(drive,side));
    const speed=boost?NAV.FLIGHT_BOOST:flightSpeeds[FLIGHT.profile];
    const ease=1-Math.exp(-dt*(brake?15:5));
    FLIGHT.forward+=((brake?0:drive*speed/scale)-FLIGHT.forward)*ease;
    FLIGHT.side+=((brake?0:side*speed/scale)-FLIGHT.side)*ease;
    const velocity=Math.hypot(FLIGHT.forward,FLIGHT.side);
    if(velocity>.04){
      const tangent=unit(mix3(B.h,B.r,FLIGHT.forward,FLIGHT.side));
      slide(tangent,velocity*dt);
    }
    const u=unit(cam.pos),alt=len(cam.pos)-world.R,ground=flightGround(u);
    const datum=FLIGHT.mode==='agl'?ground:0;
    const lift=clamp(k('e','q')+k('rise','dive')+PADIN.lift,-1,1);
    const rate=boost?55:FLIGHT.profile===0?9:24;
    if(lift){
      if(!FLIGHT.lifting)flightTarget(alt-datum);
      flightTarget(FLIGHT.target+lift*rate*dt);
    }else if(FLIGHT.lifting)flightTarget(alt-datum);
    FLIGHT.lifting=!!lift;
    let ahead=ground;
    if(velocity>1){
      const frame=basis(),direction=unit(mix3(frame.h,frame.r,FLIGHT.forward,FLIGHT.side));
      for(const t of [.3,.8]){
        const angle=velocity*t/world.R;
        ahead=Math.max(ahead,flightGround(unit(mix3(u,direction,Math.cos(angle),Math.sin(angle)))));
      }
    }
    const goal=Math.max(datum+FLIGHT.target,ahead+3);
    const climb=clamp((goal-alt)*2.8,-rate,goal>datum+FLIGHT.target?Math.max(rate,60):rate);
    const delta=(FLIGHT.vertical+(climb-FLIGHT.vertical)*(1-Math.exp(-dt*7)))*dt;
    const next=clamp(alt+delta,ground+3,world.R*6);
    FLIGHT.vertical=dt?(next-alt)/dt:0;
    cam.pos=u.map(v=>v*(world.R+next));
  }
  function syncModes() { for (const b of el.querySelectorAll('[data-gvmode]')) { const on = b.dataset.gvmode === cam.mode; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }
    el.dataset.mode = cam.mode;
    $p('gvFlight').hidden=cam.mode!=='fly';
    $p('gvRoadControls').hidden=cam.mode!=='drive';
    $p('gvKeys').textContent=NAV.tips('planet',cam.mode);
    if ($p('gvSpeed')) $p('gvSpeed').hidden = cam.mode !== 'drive'; $p('gvHint').textContent = cam.mode === 'orbit' ? 'Click the globe to mark a spot; otherwise the square is where the view is centred.' : 'The square is where you are, unless a spot is marked (ORBIT, click).'; }

  /* ------------------------------------------------------------------------------------------------------ controls */
  /** Turn the view by angles (rad): to the right and up are positive. The limits are those of a drag. */
  function lookBy(right, up) { if (right) yaw(-right); if (up) cam.pitch = clamp(cam.pitch + up, cam.mode === 'orbit' ? -PI / 2 : -1.45, cam.mode === 'orbit' ? 0.35 : 1.45); }
  /** A gamepad for this frame (gamepad.js, through controls.js): its axes beside the keys' and the stick's, its right stick on the view, its bumpers through the ways of travelling. */
  function padFrame(dt) {
    const GP = window.OzoneGamepad, g = GP && !MAP.open ? GP.read(cam.mode, last) : null; PADIN.forward = g ? g.forward : 0; PADIN.side = g ? g.side : 0; PADIN.lift = g ? g.lift : 0; PADIN.fast = !!(g && g.fast); PADIN.brake = !!(g && g.brake); if (!g) return;
    if (g.turn || g.pitch) lookBy(g.turn * NAV.PAD_LOOK * dt, g.pitch * NAV.PAD_LOOK * NAV.PAD_PITCH * dt);
    if (g.step) setMode(NAV.cycleMode(NAV.modesOf('planet'), cam.mode, g.step));
  }
  function move(dt) {
    padFrame(dt); if (anim) return; // a bumper pressed: the way of travelling is changing
    const B = basis(), fast = keys.has('shift') || PADIN.fast, run = fast ? 4 : 1, k = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0), fw = k('w', 's') + k('arrowup', 'arrowdown') + (keys.has('fwd') ? 1 : 0) + STICK.y + PADIN.forward, sd = k('d', 'a') + STICK.x + PADIN.side, tr = k('arrowright', 'arrowleft'), vt = k('e', 'q') + k(' ', 'c') + k('rise', 'dive') + PADIN.lift;
    if (cam.mode === 'orbit') { const sp = Math.max(agl, 30) * 0.9 * dt * run; if (fw) slide(B.h, fw * sp); if (sd) slide(B.r, sd * sp); if (tr) yaw(-tr * dt * 1.2); if (vt) { const u = unit(cam.pos), rho = len(cam.pos) + vt * Math.max(agl, 20) * dt * 0.9; cam.pos = [u[0] * rho, u[1] * rho, u[2] * rho]; } }
    else if (cam.mode === 'drive') { if (PD) driveStep(dt); }
    else if (cam.mode === 'walk') { const sp = (swim ? NAV.SWIM : NAV.WALK) * (fast ? NAV.RUN_FACTOR : 1) * dt; if (fw) slide(B.h, fw * sp); if (sd) slide(B.r, sd * sp); if (tr) yaw(-tr * dt * 1.6); if (vt && swim) cam.dive = Math.max(0, (cam.dive || 0) - vt * 1.6 * run * dt); }
    else flightStep(dt,k);
  }
  /* ---------------------------------------------------------------- the shared bar, bookmarks, and where a planet was left */
  /* hud.js is the bar every environment shares (the ways of travelling, compass, elevation, speed, where you are, bookmarks,
   * Home, Open in Studio); bookmarks.js keeps poses for this planet — { mode, lat, lon, alt (m over the sea), heading (°),
   * pitch } — and the one it was left at, which a planet opened again comes back to. Neither is needed: without them the
   * planet is as it was. */
  const HUDS = { u: null, t: 0, alt: 0, speed: 0 }; let hud = null, BMK = null; // BMK: bookmarks.js, looked for when the planet is first shown (bind), so the order the scripts load in does not matter
  const placeKey = () => (BMK && world ? BMK.worldKey('planet', { ...world.p, open: 0, dens: 1, cover: 0 }) : ''); // the planet, whatever grows on it
  function headingDeg(u) { const B = basis(), fr = PL.frame(u); return ((Math.atan2(dot(B.h, fr.e), dot(B.h, fr.n)) * 180 / PI) % 360 + 360) % 360; }
  const headingVec = (d, deg) => { const fr = PL.frame(d), a = (Number(deg) || 0) * PI / 180; return unit(mix3(fr.n, fr.e, Math.cos(a), Math.sin(a))); };
  function poseNow() {
    if (anim) { const ll = PL.latLon(anim.to.u); return { mode: cam.mode, lat: ll[0], lon: ll[1], alt: anim.to.alt, heading: anim.heading != null ? anim.heading : headingDeg(unit(cam.pos)), pitch: anim.to.pitch }; } // on the way somewhere: where it is going
    const u = cam.mode === 'drive' && DRV.car ? DRV.car.up : unit(cam.pos), ll = PL.latLon(u); return { mode: cam.mode, lat: ll[0], lon: ll[1], alt: len(cam.pos) - world.R, heading: headingDeg(unit(cam.pos)), pitch: cam.pitch };
  }
  /** Put the eye at a kept pose at once (a planet opened where it was left). A vehicle is not kept: you stand where it was. */
  function poseSet(q) {
    if (!world || !q || !Number.isFinite(q.lat) || !Number.isFinite(q.lon)) return false; const d = PL.dirOf(clamp(q.lat, -89.9, 89.9), q.lon), R = world.R, g = elevAt(d, 0.6), mode = q.mode === 'fly' || q.mode === 'orbit' ? q.mode : 'walk';
    const alt = mode === 'walk' ? g + EYE : clamp(Number.isFinite(q.alt) ? q.alt : g + 400, g + (mode === 'orbit' ? 25 : 2.5), R * 6), pitch = Number.isFinite(q.pitch) ? q.pitch : 0;
    cam.pos = [d[0] * (R + alt), d[1] * (R + alt), d[2] * (R + alt)]; cam.h = headingVec(d, q.heading); cam.pitch = clamp(pitch, mode === 'orbit' ? -PI / 2 : -1.45, mode === 'orbit' ? 0.35 : 1.45); cam.mode = mode; cam.dive = 0; marker = null; return true;
  }
  /** Travel to a kept pose, eased as the map's GO is (flyTo); the heading comes round on the way (stepAnim). */
  function poseGo(q) {
    if (!world || !q || !Number.isFinite(q.lat) || !Number.isFinite(q.lon)) return; const d = PL.dirOf(clamp(q.lat, -89.9, 89.9), q.lon), R = world.R, g = elevAt(d, 0.6), far = Math.acos(clamp(dot(d, unit(cam.pos)), -1, 1)) * R, dur = clamp(1.2 + Math.log10(1 + far / 150) * 0.85, 1.2, 4.6), pitch = Number.isFinite(q.pitch) ? q.pitch : 0;
    resetRoad(); anim = null; marker = null; spotAt = 0; globeUnpin();
    if (q.mode === 'orbit') flyTo(d, clamp(Number.isFinite(q.alt) ? q.alt : R * 0.2, g + 25, R * 6), clamp(pitch, -PI / 2, 0.35), 'orbit', dur);
    else if (q.mode === 'fly') flyTo(d, Math.max(Number.isFinite(q.alt) ? q.alt : 0, g + 2.5), clamp(pitch, -1.45, 1.45), 'fly', dur);
    else if (q.mode === 'drive' && PD) { const nr = nearRoad(d, 30); DRV.car = null; DRV.spawn = nr || { dir: d, f: headingVec(d, q.heading) }; flyTo(DRV.spawn.dir, elevAt(DRV.spawn.dir, 0.6) + 3, -0.16, 'drive', dur); driveModel(DRV.id); }
    else flyTo(d, g + EYE, clamp(pitch, -1.45, 1.45), 'walk', dur);
    if (anim && q.mode !== 'drive' && Number.isFinite(q.heading)) anim.heading = q.heading; syncModes();
  }
  function placeSave() { if (!BMK || !world || !active) return; try { const k = placeKey(); if (k) BMK.setLast(k, poseNow()); } catch (e) { /* nothing kept */ } }
  /** Mouse look with the pointer taken (L, or the bar's button), at Studio's sensitivity (controls.js LOOK_LOCK); Esc gives it back. */
  function lookLock() { if (!cv) return; if (document.pointerLockElement === cv) { if (document.exitPointerLock) document.exitPointerLock(); } else if (cv.requestPointerLock) cv.requestPointerLock(); }
  function hudFeed(ll, id, hr) {
    if (!hud) return; const now = performance.now(), u = unit(cam.pos), alt = len(cam.pos) - world.R;
    if (HUDS.u && now - HUDS.t > 30) HUDS.speed = Math.hypot(Math.acos(clamp(dot(u, HUDS.u), -1, 1)) * (world.R + alt), alt - HUDS.alt) / ((now - HUDS.t) / 1000); HUDS.u = u; HUDS.t = now; HUDS.alt = alt;
    hud.update({ mode: cam.mode, running: cam.mode === 'walk' && !swim && (keys.has('shift') || PADIN.fast), heading: headingDeg(u), elevation: cam.mode === 'fly' || cam.mode === 'orbit' ? alt : ground, agl, speed: HUDS.speed < 0.05 ? 0 : HUDS.speed, lat: ll[0], lon: ll[1], biome: PL.BIOMES[id].name,
      status: [wetEye ? 'under the ' + ['', 'sea', 'lake', 'river'][wetEye.kind] + ', ' + (wetEye.depth < 10 ? wetEye.depth.toFixed(1) : Math.round(wetEye.depth)) + ' m down' : swim ? 'swimming' : '', stats.waiting ? 'drawing…' : ''].filter(Boolean).join(' · '), hour: hr, mapOpen: MAP.open, looking: document.pointerLockElement === cv });
  }
  function bind() {
    const pts = new Map(); let moved = 0, pinch = 0, midY = 0;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); moved = pts.size > 1 ? 99 : 0; cv.focus({ preventScroll: true }); if (pts.size === 1) brushDown(e); else brushUp();
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); midY = (a.y + b.y) / 2; } });
    cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (brushMove(e, p)) return; if (!p || !world || anim) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), my = (a.y + b.y) / 2; if(cam.mode==='fly')flightNudge(Math.log(Math.max(d,1)/pinch)*Math.max(30,agl*.3)); else zoom(Math.log(pinch / Math.max(d, 1)) * 1.6); pinch = d; if (cam.mode === 'orbit') cam.pitch = clamp(cam.pitch + (my - midY) * 0.004, -PI / 2, 0.35); midY = my; return; }
      const turnIt = cam.mode !== 'orbit' || p.b === 2 || p.sh || tool !== 'look';
      if (turnIt) { yaw(dx * NAV.LOOK_DRAG); cam.pitch = clamp(cam.pitch + dy * NAV.LOOK_DRAG, cam.mode === 'orbit' ? -PI / 2 : -1.45, cam.mode === 'orbit' ? 0.35 : 1.45); }
      else { const B = basis(), D = agl / Math.max(0.25, Math.sin(-cam.pitch)), mpp = Math.min(2 * D * Math.tan(FOV / 2) / cv.clientHeight, world.R * 0.004); slide(B.r, -dx * mpp); slide(basis().h, dy * mpp); }
    });
    const up = (e) => { const p = pts.get(e.pointerId); pts.delete(e.pointerId); if (brushUp()) return; if (p && moved < 5 && world && !anim && tool === 'look' && (cam.mode === 'orbit' || cam.mode === 'fly') && p.b === 0) { const r = cv.getBoundingClientRect(), hit = pickAt(e.clientX - r.left, e.clientY - r.top); if (hit) globePin(hit); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); brushUp(); });
    cv.addEventListener('dblclick', (e) => { if (!world || anim) return; const r = cv.getBoundingClientRect(), hit = pickAt(e.clientX - r.left, e.clientY - r.top); if (hit && cam.mode === 'orbit') flyTo(hit, Math.max((len(cam.pos) - world.R) * 0.35, elevAt(hit) + 60), cam.pitch, 'orbit', 1.6); });
    cv.addEventListener('wheel',e=>{
      if(!world||anim||e.ctrlKey||e.metaKey)return;
      e.preventDefault();
      if(cam.mode!=='fly'){zoom(clamp(e.deltaY,-300,300)*.0016);return;}
      if(e.timeStamp-FLIGHT.wheelTime>150)FLIGHT.wheel=0;
      FLIGHT.wheelTime=e.timeStamp;
      FLIGHT.wheel+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?100:1);
      const steps=Math.trunc(FLIGHT.wheel/48);
      if(steps){FLIGHT.wheel-=steps*48;flightNudge(-clamp(steps,-3,3)*(e.shiftKey?50:10));}
    },{passive:false});
    const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox';
    window.addEventListener('keydown', (e) => { if (!active || typing(e) || e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase(); if(k===' '&&e.target.tagName==='BUTTON')return; e.stopPropagation(); if (MAP.open) { if (k === 'escape' || k === 'm') mapClose(); return; } if (k === 'escape' && rbOpen) { ribbon(null); return; } if (k === 'escape') { if (marker) { marker = null; spotAt = 0; } globeUnpin(); return; }
      if (k === 'm') { mapOpen(); return; } if (k === 'p') { panelFold(); return; } if (k === 'l') { if (!e.repeat) lookLock(); return; }
      if(cam.mode==='fly'&&['h','v','c','pageup','pagedown'].includes(k)){
        e.preventDefault();
        if(k==='pageup'||k==='pagedown')flightNudge((k==='pageup'?1:-1)*(e.shiftKey?50:10));
        else if(!e.repeat){
          if(k==='h')flightMode();
          if(k==='c')FLIGHT.cruise=!FLIGHT.cruise;
          if(k==='v')FLIGHT.profile=(FLIGHT.profile+1)%3;
          flightRead();
        }
        return;
      }
      if(cam.mode==='drive'&&k==='n'&&!e.repeat&&PD){
        const ids=Object.keys(PD.SPECS);driveSet(ids[(ids.indexOf(DRV.id)+(e.shiftKey?-1:1)+ids.length)%ids.length]);return;
      }
      { const next = NAV.modeForKey(k); if (next) { if (!e.repeat) setMode(next); return; } } /* 1 Walk · 2 Fly · 3 Orbit · 4 Drive, as in Studio and on an island (controls.js) */ if (k === 'v' && cam.mode === 'drive') { DRV.view = DRV.view === 'cab' ? 'chase' : 'cab'; $p('gvDriveView').value = DRV.view; lsSet('ozone.planetDriveView', DRV.view); } keys.add(k); if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); }, true);
    window.addEventListener('keyup', (e) => { if (!active) return; keys.delete(e.key.toLowerCase()); if (e.key === 'Shift') keys.delete('shift'); e.stopPropagation(); }, true);
    function clearMotion(){
      keys.clear();STICK.x=STICK.y=0;STICK.id=null;$p('gvStick').firstElementChild.style.transform='';
      if(active&&world&&cam.mode==='fly')flightHover();
    }
    window.addEventListener('blur',clearMotion);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)clearMotion();});
    $p('gvKeysToggle').onclick=()=>{
      const show=el.classList.toggle('show-keys');
      $p('gvKeysToggle').setAttribute('aria-pressed',String(show));
    };
    $p('gvProfile').onclick=()=>{FLIGHT.profile=(FLIGHT.profile+1)%3;flightRead();};
    $p('gvCruise').onclick=()=>{FLIGHT.cruise=!FLIGHT.cruise;flightRead();};
    $p('gvAltMode').onclick=flightMode;$p('gvHover').onclick=flightHover;
    $p('gvRoutePreview').onclick=roadPreview;
    $p('gvRouteDrive').onclick=roadStart;
    $p('gvAlt').onchange=()=>{flightTarget($p('gvAlt').valueAsNumber);$p('gvAlt').blur();flightRead();};
    const stick=$p('gvStick');
    function stickMove(e){
      if(e.pointerId!==STICK.id)return;
      const r=stick.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
      const radius=r.width*.32,d=Math.hypot(dx,dy),amount=clamp((d/radius-.12)/.88,0,1);
      STICK.x=d?amount*dx/d:0;STICK.y=d?-amount*dy/d:0;
      stick.firstElementChild.style.transform='translate('+STICK.x*radius+'px,'+(-STICK.y*radius)+'px)';
    }
    stick.onpointerdown=e=>{if(STICK.id!==null)return;STICK.id=e.pointerId;stick.setPointerCapture(e.pointerId);stickMove(e);};
    stick.onpointermove=stickMove;
    stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{
      if(e.pointerId!==STICK.id)return;
      STICK.id=null;STICK.x=STICK.y=0;stick.firstElementChild.style.transform='';
    };
    for (const [id, k] of [['gvRise', 'rise'], ['gvDive', 'dive']]) { const b = $p(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); keys.add(k); b.setPointerCapture(e.pointerId); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(k)); }
    for (const [id, k] of [['gvGas', 'gas'], ['gvBrake', 'brake'], ['gvLeft', 'left'], ['gvRight', 'right']]) { const b = $p(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); keys.add(k); b.setPointerCapture(e.pointerId); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(k)); }
    const fwd = $p('gvFwd'); fwd.addEventListener('pointerdown', (e) => { e.preventDefault(); keys.add('fwd'); fwd.setPointerCapture(e.pointerId); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) fwd.addEventListener(ev, () => keys.delete('fwd'));
    // With no finger left on the screen nothing on it can be held: a release the browser did not report (a long press taken
    // by the system, a button hidden under the thumb) does not leave the throttle or the stick on.
    const allLifted = (e) => { if (!active || (e.touches && e.touches.length)) return; for (const k of ['gas', 'brake', 'left', 'right', 'fwd', 'rise', 'dive']) keys.delete(k); if (STICK.id !== null || STICK.x || STICK.y) { STICK.id = null; STICK.x = STICK.y = 0; stick.firstElementChild.style.transform = ''; } };
    window.addEventListener('touchend', allLifted, true); window.addEventListener('touchcancel', allLifted, true);
    for (const b of el.querySelectorAll('[data-gvmode]')) b.addEventListener('click', () => setMode(b.dataset.gvmode)); bindTools(); bindPanel(); mapBind(); trackBind(); miniBind();
    $p('gvGoBtn').addEventListener('click', globeGo); $p('gvGoX').addEventListener('click', () => { marker = null; spotAt = 0; globeUnpin(); });
    window.addEventListener('pagehide', () => { trackSave(); placeSave(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) trackSave(); });
    $p('gvSun').addEventListener('input', (e) => { sunLon = Number(e.target.value); if (typeof setRangeBackground === 'function') setRangeBackground(e.target); });
    $p('gvSpin').addEventListener('change', (e) => { spin = e.target.checked; });
    { const AT = window.OzoneAtmosphere, list = AT ? AT.SKIES.filter((k) => k.id !== 'underwater') : []; $p('gvAtmos').innerHTML = '<option value="natural">Natural (as the sun stands)</option>' + list.map((k) => `<option value="${k.id}">${k.name}</option>`).join('');
      $p('gvAtmos').value = atmKey; $p('gvAtmos').addEventListener('change', (e) => atmSet(e.target.value, true)); $p('gvNight').value = NIGHT.glow; $p('gvNightValue').textContent = Math.round(NIGHT.glow * 100) + '%'; $p('gvNight').addEventListener('input', (e) => { NIGHT.glow = clamp(Number(e.target.value), 0, 1); $p('gvNightValue').textContent = Math.round(NIGHT.glow * 100) + '%'; lsSet('ozone.planetNightLight', String(NIGHT.glow)); }); $p('gvPost').checked = PO.on; $p('gvPost').addEventListener('change', (e) => { PO.on = e.target.checked; lsSet('ozone.planetPost', PO.on ? '1' : '0'); }); }
    $p('gvWeather').innerHTML = Object.keys(WEATHER).map((k) => `<option value="${k}">${WEATHER[k][0]}</option>`).join(''); $p('gvWeather').value = wxKey; $p('gvWeather').addEventListener('change', (e) => { wxKey = e.target.value; lsSet('ozone.planetWeather', wxKey); }); $p('gvOrbitClouds').checked = orbitCloudsOn; $p('gvOrbitClouds').addEventListener('change', (e) => { orbitCloudsOn = e.target.checked; lsSet('ozone.planetOrbitClouds', orbitCloudsOn ? 'on' : 'off'); });
    $p('gvSize').addEventListener('change', (e) => { landSize = Number(e.target.value); spotAt = 0; footKey = ''; });
    $p('gvLand').addEventListener('click', () => { const s = target(); if (!s) return; const ll = PL.latLon(s), p = world.p, nm = wname, direct = () => land(p, ll[0], ll[1], landSize, nm, null);
      // The extraction dialog (extract.js) asks what to bring; without it, the square is cut at once as before.
      if (window.OzoneExtract && OzoneExtract.fromPlanet) { keys.clear(); const cl = PL.latLon(unit(cam.pos)); OzoneExtract.fromPlanet({ world, lat: ll[0], lon: ll[1], size: landSize, name: nm, sunLon, atmosphere: atmKey, weather: wxKey, ready: !!world.hydro, camera: { lat: cl[0], lon: cl[1], alt: len(cam.pos) - world.R, pitch: cam.pitch, mode: cam.mode }, land: (lat, lon, size, aoi) => land(p, lat, lon, size, nm, aoi || null), direct }); }
      else direct(); });
    BMK = window.OzoneBookmarks || null;
    document.addEventListener('mousemove', (e) => { if (!active || anim || document.pointerLockElement !== cv) return; lookBy((e.movementX || 0) * NAV.LOOK_LOCK, -(e.movementY || 0) * NAV.LOOK_LOCK); });
    // The exploration bar (hud.js), in the bar across the top in place of the mode buttons and HOME (hud.css puts those away); it presses this view's own controls.
    if (window.OzoneHud && OzoneHud.mount) { try { hud = OzoneHud.mount(el.querySelector('.gv-top'), { env: 'planet', modes: NAV.modesOf('planet'), map: true, onMode: (m) => setMode(m), onMap: () => (MAP.open ? mapClose() : mapOpen()), onHome: () => $p('gvStart').click(), onStudio: () => $p('gvLand').click(),
      onLook: lookLock, refocus: () => cv.focus({ preventScroll: true }), bookmarks: BMK ? { key: placeKey, pose: () => (world ? poseNow() : null), go: poseGo } : null }); if (hud) el.classList.add('ozn-hud-on'); } catch (e) { console.warn('[planet] exploration bar', e); hud = null; } }
    $p('gvStart').addEventListener('click', async () => { if (busy) return; hide(); if (window.OzoneShell && OzoneShell.home) return OzoneShell.home(); if (ML().open) await ML().open(); UI().show('planet'); });
    window.addEventListener('resize', () => { if (active) resize(); });
  }
  /** Nearer or farther: in orbit the height changes; flying and walking it is a step forward or back. */
  function zoom(d) {
    const B = basis(), R = world.R;
    if (cam.mode === 'orbit') { const rho = clamp(R + ground + agl * Math.exp(d), R + ground + 25, R * 7); cam.pos = [B.u[0] * rho, B.u[1] * rho, B.u[2] * rho]; }
    else if (cam.mode === 'fly') { const s = -d * Math.max(agl, 8) * 1.2; cam.pos = [cam.pos[0] + B.f[0] * s, cam.pos[1] + B.f[1] * s, cam.pos[2] + B.f[2] * s]; }
    else slide(B.h, -d * 14);
  }
  /* The resolution: the screen's own, 1.75 at most (the ceiling), times what the shared governor (quality.js) allows to hold
   * the frame rate — the policy perf.js applies in the Studio. STRM is the frame's measure for the streaming (stream.js):
   * the camera's motion, the smoothed frame time, and what the benchmark (bench.js) is told. */
  const STRM = { scale: 1, ms: 0, track: window.OzoneStream ? OzoneStream.tracker() : null, on: false, rel: [0, 0, 0], opt: { lookahead: 2, bias: 0.35, minSpeed: 0.5, fullSpeed: 12, maxAhead: Infinity }, budget: { base: 7, min: 2.5 }, tileBytes: 0, info: { scale: 1, width: 0, height: 0, tiles: 0, chunks: 0, queued: 0, cpuMs: 0, gpuMB: 0 } };
  function resize() { const dpr = Math.min(window.devicePixelRatio || 1, 1.75) * STRM.scale, w = Math.max(2, Math.round(cv.clientWidth * dpr)), h = Math.max(2, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }

  /* --------------------------------------------------------------------------------------------------- the square */
  /** Where a square would be landed now: the marked spot, else the middle of the view (orbit) or where you are. */
  function target() { return marker || (cam.mode === 'orbit' && !anim ? pickAt(cv.clientWidth / 2, cv.clientHeight / 2) : null) || unit(cam.pos); }
  const sizesFor = (R) => [250, 500, 1000, 2000, 4000].filter((s) => s <= R * 0.8);
  function describeSpot() {
    const s = target(); if (!s) return; spot = s; const ll = PL.latLon(s), e = world.elev(s[0], s[1], s[2], 2), id = world.biome(s[0], s[1], s[2], e, 0);
    $p('gvSpot').textContent = `${marker ? 'Marked · ' : ''}${where(ll[0], ll[1])} · ${PL.BIOMES[id].name}${e > 0 ? ' · ' + Math.round(e) + ' m' : ''}`; $p('gvLand').disabled = busy;
    // The square's outline on the ground, and a post at its middle.
    const key = ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + ',' + landSize; if (key === footKey) return; footKey = key;
    const P = PL.patch(world, ll[0], ll[1], landSize), pts = [], c = [s[0] * world.R, s[1] * world.R, s[2] * world.R], h = landSize / 2, seg = 28, lift = 0.5 + landSize * 0.004;
    const put = (x, z, up) => { const d = P.dirAt(x, z), r = world.R + elevAt(d, 3) + lift + (up || 0); pts.push(d[0] * r - c[0], d[1] * r - c[1], d[2] * r - c[2]); };
    for (let q = 0; q < 4; q++) for (let i = 0; i < seg; i++) { const t = -h + (i / seg) * landSize; if (q === 0) put(t, -h); else if (q === 1) put(h, t); else if (q === 2) put(-t, h); else put(-h, -t); }
    put(0, 0); put(0, 0, landSize * 0.35);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); foot = { center: c, n: seg * 4 };
  }
  /** Cut the square at (lat, lon) out of the planet of settings p and open it as a project. `aoi`: the listed area it is. */
  async function land(p, lat, lon, size, pname, aoi) {
    if (busy) return; busy = true; box.classList.add('busy'); const note = active ? say : status, btn = $p('gvLand'); if (btn) btn.disabled = true;
    try {
      p = PL.normalize(p); const w = world && active && JSON.stringify(world.p) === JSON.stringify(p) ? world : PL.make(p, loadEdits(p)), source = PL.sourceId(p, lat, lon);
      // The square is cut from the planet with its rivers and lakes, as the globe shows it: worked out here if they are not there yet
      // (a planet opened from the list, or landed on before its water had come).
      if (!w.hydro && w === world && HY.gen > 0 && !HY.none) { // the worker is at it: wait for its answer (the globe's own water), not a second one made here
        note('Waiting for the planet\'s rivers and lakes…', 'busy'); const t0 = performance.now(); while (!w.hydro && performance.now() - t0 < 120000 && world === w) await new Promise((r) => setTimeout(r, 120)); }
      if (!w.hydro) { note('Tracing the planet\'s rivers and lakes…', 'busy'); await new Promise((r) => setTimeout(r, 30)); const r = PL.prepareWater(w, w === world ? w.hydroOptions : PL.hydroOptionsFor(p), PENV); w.setWater(r.D); }
      const P = PL.patch(w, lat, lon, size);
      // Open sea is not a place to work: a square needs some land in it.
      { let dry = 0; for (let j = 0; j < 24 && !dry; j++) for (let i = 0; i < 24 && !dry; i++) if (P.height((i / 23 - 0.5) * size, (j / 23 - 0.5) * size) > 0.3) dry = 1; if (!dry) { note('That square is all sea. Choose a spot with some land in it.', 'error'); return; } }
      const nm = (aoi && aoi.name) || `${pname || PL.nameFor(p)} · ${where(lat, lon)}`, A = ML().areas, same = (x) => x.kind === 'planet' && PL.sourceId(x.planet, x.lat, x.lon) + '|' + x.size === source + '|' + size;
      const known = aoi || A.read().find(same), stored = !!lsGet('ozone.paint.' + `${source}|${lat.toFixed(5)},${lon.toFixed(5)}|${size}x${size}`);
      const made = await UI().build(P, size, { source, origin: [lat, lon], say: (m, k) => note(m, k), name: 'Planet · ' + P.form.name,
        details: `${km(size)} × ${km(size)} cut from a planet of radius ${km(p.radius)} at ${where(lat, lon)} · seed ${p.seed} · generated, NOT surveyed · elevations {min}–{max} m above its sea` + (P.level != null ? ' · sea at 0 m' : ''),
        badge: 'PLANET', location: nm.toUpperCase(), sub: 'GENERATED · NOT A REAL PLACE' }, !(known && known.painted && stored));
      const list = A.read(), now = Date.now(), veg = size > 1200 ? 'communities' : 'forest'; let a = known && list.find((x) => x.id === known.id);
      if (!a) { a = { id: 'aoi' + now.toString(36) + Math.random().toString(36).slice(2, 6), created: now, kind: 'planet', mode: veg === 'communities' ? 'ecological' : 'procedural', veg }; list.unshift(a); }
      Object.assign(a, { name: nm, lat, lon, size, planet: { ...p }, pname: pname || PL.nameFor(p), opened: now, painted: true }); A.active(a.id); A.write(list); A.render();
      if (window.Project) Project.adopt(a); const T = TE(); if (T.setProject) T.setProject(a.name); if (T.setProjectMode) T.setProjectMode(a.mode || 'procedural', a.veg || 'forest'); if (T.wacky) T.wacky.setProject(!!a.wacky, a.id);
      if (ST && ST.fromPlanet) ST.fromPlanet(); // the planet's structures that stand in this square (structures.js)
      note(''); hide(); box.hidden = true; syncButton();
      T.showToast(`${a.name} · ${km(size)} square of a generated planet` + (made.biomes ? ` · ${Object.keys(made.biomes.share).length} biomes` : ''));
    } catch (e) { console.error(e); note('The square could not be made: ' + (e.message || e), 'error'); }
    finally { busy = false; box.classList.remove('busy'); if (btn) btn.disabled = false; }
  }

  /* ----------------------------------------------------------------------------------------------------- drawing */
  function sunDir() { return PL.dirOf(14, sunLon); }
  /** The colour of sunlight at a point (the shader's sunTrans, for the plants, which do not march the air themselves). */
  function sunColAt(p, sd, A) {
    const mu = dot(p, sd), ca = len([p[0] - sd[0] * mu, p[1] - sd[1] * mu, p[2] - sd[2] * mu]), sh = mu < 0 ? clamp((ca - A.R * 0.992) / (A.R * 0.012), 0, 1) : 1; if (sh <= 0) return [0, 0, 0];
    const b = dot(p, sd), c = dot(p, p) - A.Ra * A.Ra, dd = b * b - c, t1 = dd > 0 ? -b + Math.sqrt(dd) : 0, dt = Math.max(t1, 0) / 6; let oR = 0, oM = 0;
    for (let i = 0; i < 6; i++) { const t = (i + 0.5) * dt, h = Math.max(len([p[0] + sd[0] * t, p[1] + sd[1] * t, p[2] + sd[2] * t]) - A.R, 0); oR += Math.exp(-h / A.Hr) * dt; oM += Math.exp(-Math.max(h - A.Mb, 0) / A.Hm) * dt; }
    return [0, 1, 2].map((i) => sh * Math.exp(-(A.Br[i] * oR + A.Bm * 1.1 * (1 - 0.85 * A.Ms) * oM)));
  }
  /* The weather: how much cloud, how much dust and damp in the air (haze, × the clear day's), and how low it lies
   * (fog is haze pressed to the ground). One model serves all of it: the clouds are a shell, the rest is the air's own
   * scattering with other numbers, so the sky, the ground's distance, the sun's colour and the plants all follow. */
  const WEATHER = { // name, cloud, haze ×, how low the haze lies ×, how thick the clear air is ×, how much of the haze's light has been scattered many times, whether it lies on the ground where you are (fog), what falls (1 rain, 2 snow)
    clear: ['Clear', 0, 0.8, 1, 0.45, 0, 0, 0], fair: ['Fair, some cloud', 0.34, 1.1, 1, 0.55, 0, 0, 0], cloudy: ['Cloudy', 0.6, 1.8, 1, 0.7, 0.1, 0, 0], overcast: ['Overcast', 0.93, 3, 1, 0.8, 0.3, 0, 0],
    hazy: ['Hazy', 0.14, 6, 1.2, 1, 0.3, 0, 0], fog: ['Fog', 0.5, 70, 0.8, 1, 0.85, 1, 0], rain: ['Rain', 0.96, 10, 1.6, 0.8, 0.6, 0, 1], snow: ['Snow', 0.95, 18, 1.6, 0.8, 0.8, 0, 2] };
  let wxKey = WEATHER[lsGet('ozone.planetWeather')] ? lsGet('ozone.planetWeather') : 'fair', fogBase = 0;
  const cloudH = (A) => A.Hr * A.K.base, cloudDeep = (A) => A.Hr * (0.38 + 1.04 * A.K.towers), CLOUD_LAYERS = 5;
  /* CLOUDS FROM ORBIT. Looking at the whole planet, the clouds hide the ground one came to see: in orbit they fade out as
   * the eye climbs from twice to four times the cloud layer's height above the ground, unless the panel's "Clouds seen
   * from orbit" is on. Flying, walking and driving keep them. */
  let orbitCloudsOn = lsGet('ozone.planetOrbitClouds') === 'on';
  const orbitClouds = (Hr) => (orbitCloudsOn || cam.mode !== 'orbit' ? 1 : 1 - sstep(Hr * 1.6 * 2, Hr * 1.6 * 4, agl));
  function air() { const R = world.R, W = WEATHER[wxKey], K = atmLook(), Hr = 2.4 * Math.sqrt(R), Hm0 = Hr * 0.16, Hm = Hm0 * W[3], k = 6200 / Hr * W[4]; return { R, Hr, Hm, Ra: R + Hr * 7, Br: [5.8e-6 * k, 13.5e-6 * k, 33.1e-6 * k], Bm: 21e-6 * (1200 / Hm0) * 0.22 * W[2] * K.hazeK, cover: Math.max(W[1], K.cover) * orbitClouds(Hr), Ms: Math.max(W[5], K.Ms), Mb: W[6] || K.fog ? fogBase : 0, fall: W[7], K }; }
  /* The Atmosphere studio's looks (atmosphere.js), here: choosing one sets its hour where you are (the sun is moved), adds
   * its cloud and haze to the weather's, and colours the light: the sun's (sun × its strength), the sky's on the shade
   * (ambient), the haze's, the sky's own at the zenith and the horizon (or its fixed palette, for the imagined worlds), the
   * clouds'; and the exposure. Its special layers (aurora, stars by day, the grid) are the studio's own and not drawn here. */
  let atmKey = lsGet('ozone.planetAtmos') || 'natural', atmMemo = null;
  const ONE = [1, 1, 1], NAT_ZEN = [0.2, 0.35, 0.62], NAT_HOR = [0.62, 0.66, 0.72], hexRGB = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) / 255 || 1);
  function atmLook() {
    const AT = window.OzoneAtmosphere, S = atmKey !== 'natural' && AT ? AT.byId(atmKey) : null; if (atmMemo && atmMemo.key === atmKey) return atmMemo;
    if (!S) return (atmMemo = { key: atmKey, base: 1.6, towers: 0.5, cirrus: 0, shade: ONE, drift: 5, scale: 1, cover: 0, hazeK: 1, Ms: 0, fog: false, sun: ONE, amb: ONE, fogT: ONE, zen: ONE, hor: ONE, cld: ONE, exposure: 1 });
    const P = AT.paramsFor(S.id), L = S.look, fs = (hz) => Math.exp(Math.log(2.4) + (Math.log(0.1) - Math.log(2.4)) * clamp(hz, 0, 1)), tint = hexRGB(P.hazeTint), m3 = (a, b, k) => [a[0] * b[0] * k, a[1] * b[1] * k, a[2] * b[2] * k];
    return (atmMemo = { key: atmKey, hour: S.hour, base: clamp(1.6 * Math.sqrt(P.cloudAlt / 1300), 1.1, 2.5),
      towers: P.towers, cirrus: P.cirrus, shade: L.cloudShade, drift: P.cloudSpeed, windDir: P.windDir, scale: 1100 / L.cloudSize, cover: P.cover * (L.mode === 5 ? 0 : 1), hazeK: fs(0.3) / fs(P.haze), Ms: clamp((P.haze - 0.5) / 0.4, 0, 1) * 0.85, fog: P.haze >= 0.8, sun: m3(L.sun, ONE, L.sunK * (L.disk === 0 && L.mode === 1 ? 0.6 : 1)), amb: m3(L.amb, ONE, L.ambK),
      fogT: m3(L.fog, tint, 1), zen: L.zenFix ? L.zenFix.map((v, i) => v / NAT_ZEN[i]) : L.zen, hor: L.horFix ? L.horFix.map((v, i) => v / NAT_HOR[i]) : L.hor, cld: m3(L.cloudLit, ONE, 1), exposure: P.exposure });
  }
  /** Choose a look; `now`: also turn the sun to its hour over where you are. */
  function atmSet(id, now) {
    const AT = window.OzoneAtmosphere; if (id !== 'natural' && !(AT && AT.byId(id))) id = 'natural'; atmKey = id; atmMemo = null; lsSet('ozone.planetAtmos', id); if ($p('gvAtmos')) $p('gvAtmos').value = id;
    const K = atmLook(); if (now && K.hour != null && world && cam.pos) { const lon = PL.latLon(unit(cam.pos))[1]; sunLon = ((lon - (K.hour - 12) * 15) % 360 + 360) % 360; spin = false; if ($p('gvSpin')) $p('gvSpin').checked = false; if ($p('gvSun')) { $p('gvSun').value = String(Math.round(sunLon)); if (typeof setRangeBackground === 'function') setRangeBackground($p('gvSun')); } }
  }
  /** The air between the eye and what stands on the ground near it, as plants are shaded with: what it takes out of a
   *  metre of the way (ext), the light it gives back (col), and that light as it shows on the screen (tone). The light
   *  is the sun's half way up that air, not at the ground: under fog the ground is dim and the fog over it is not. */
  function hazeFor(A, sd, B, top) {
    const h0 = Math.max(0, ground), h1 = Math.max(h0, Math.min(top == null ? len(cam.pos) - A.R : top, A.Ra - A.R)), mean = (H, b) => { const a0 = Math.max(h0 - b, 0), a1 = Math.max(h1 - b, 0); return a1 - a0 < 1 ? Math.exp(-a0 / H) : H * (Math.exp(-a0 / H) - Math.exp(-a1 / H)) / (a1 - a0); }, dR = mean(A.Hr, 0), dM = mean(A.Hm, A.Mb);
    const hm = A.R + h0 + Math.min((h1 - h0) / 2, A.Hm * 0.4) + 2, sunCol = sunColAt([B.u[0] * hm, B.u[1] * hm, B.u[2] * hm], sd, A);
    const mu = dot(B.f, sd), g = 0.76, pR = 0.0596831 * (1 + mu * mu), pM0 = Math.min(1.2, 0.1193662 * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5))), pM = pM0 + (0.06 - pM0) * A.Ms;
    const ext = [0, 1, 2].map((i) => A.Br[i] * dR + A.Bm * 1.1 * dM), col = [0, 1, 2].map((i) => 16 * sunCol[i] * (A.Br[i] * dR * pR + A.Bm * dM * pM) / ext[i]); return { ext, col, tone: col.map((c) => Math.pow(1 - Math.exp(-c * 1.15), 1 / 2.2)) };
  }
  const tintHaze = (H, t) => { if (t === ONE) return H; const col = H.col.map((c, i) => c * t[i]); return { ext: H.ext, col, tone: col.map((c) => Math.pow(1 - Math.exp(-c * 1.15), 1 / 2.2)) }; };
  /** What every plant's shader is told of the weather. */
  function setWx(u, A, H, now) { gl.uniform3fv(u.uCam, cam.pos); gl.uniform4f(u.uCloud, A.cover, A.R + cloudH(A), now / 1000 * A.K.drift / A.R, 5 * A.K.scale / A.R); if (u.uAirExt) gl.uniform3fv(u.uAirExt, H.ext); if (u.uAirCol) gl.uniform3fv(u.uAirCol, H.col); if (u.uAirTone) gl.uniform3fv(u.uAirTone, H.tone); if (u.uWx) gl.uniform2f(u.uWx, A.fall === 1 ? 1 : 0, A.fall === 2 ? 1 : 0); }
  /** Under the water: what a metre of it takes out of the light (ext) and the light it gives back (col), by its kind (the
   *  sea clearest and bluest, a river the most turbid) and by how deep the eye is (the light fades going down). */
  const W_EXT = { 1: [0.16, 0.05, 0.035], 2: [0.3, 0.17, 0.2], 3: [0.55, 0.42, 0.45] }, W_SCAT = { 1: [0.012, 0.07, 0.1], 2: [0.02, 0.05, 0.04], 3: [0.05, 0.055, 0.035] };
  function waterLook(w, sd, B, A) {
    const hm = A.R + w.surface, sc = sunColAt([B.u[0] * hm, B.u[1] * hm, B.u[2] * hm], sd, A), mu = Math.max(dot(B.u, sd), 0), day = clamp((0.3 * sc[0] + 0.5 * sc[1] + 0.2 * sc[2]) * 1.4, 0, 1), cover = A.cover;
    const ext = W_EXT[w.kind] || W_EXT[1], s0 = W_SCAT[w.kind] || W_SCAT[1], col = [0, 1, 2].map((i) => s0[i] * 1.6 * (sc[i] * mu * 2.6 * (1 - 0.6 * cover) + 0.35 * day + 0.01) * Math.exp(-ext[i] * w.depth * 0.9));
    return { ext, col, tone: col.map((c) => Math.pow(1 - Math.exp(-c * 1.15), 1 / 2.2)) };
  }
  /* The glow round the planet, seen from space: tinted by the atmosphere's horizon, faded in from a few heights of its air
   * to well above them (near the ground it is only the sky). */
  function setHalo(u, A) { if (!u.uHalo) return; const k = A.K.hor, x = clamp((agl - A.Hr * 4) / (A.Hr * 21), 0, 1); gl.uniform4f(u.uHalo, k[0], k[1], k[2], 0.4 * x * x * (3 - 2 * x)); }
  /** The nebula's two colours and the band of the sky it lies along: the planet's own, from its seed. */
  let nebW = null, nebV = null;
  function nebula() {
    if (nebW === world) return nebV; nebW = world; let s = (world.p.seed * 2654435761) | 0; const r = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    const hue = (h) => [0, 1, 2].map((i) => 0.5 + 0.5 * Math.cos(6.2832 * (h + i / 3))), h0 = r(), a = hue(h0), b = hue(h0 + 0.25 + r() * 0.5), z = r() * 2 - 1, t = r() * 6.2832, q = Math.sqrt(1 - z * z);
    return (nebV = { a, b, x: [q * Math.cos(t), z, q * Math.sin(t)] });
  }
  function setAir(u, A, sd) { gl.uniform1f(u.uR, A.R); gl.uniform1f(u.uRa, A.Ra); gl.uniform1f(u.uHr, A.Hr); gl.uniform1f(u.uHm, A.Hm); gl.uniform1f(u.uBm, A.Bm); gl.uniform1f(u.uSunI, 16); gl.uniform1f(u.uMb, A.Mb); gl.uniform1f(u.uMs, A.Ms); gl.uniform3fv(u.uBr, A.Br); gl.uniform3fv(u.uSunDir, sd); }

  /* ----------------------------------------------------------------------------------------------- the walking figure
   * Walking, a figure can stand in your place (the panel's Figure): one of figure.js's rigged characters, read and posed by
   * figure.js and drawn here. The eye then stands behind and above it, and turns about its head; where you are — the
   * ground loaded, the grass, the square — is still where the figure is. It faces the way it moves, and its walk is driven
   * by the ground covered, so the feet keep to the ground at any speed. */
  /* ---------------------------------------------------------------------------------------------------- driving
   * DRIVE mode: a vehicle (planetdrive.js: the vehicle on the sphere, and its model) on the planet's ground and roads. The
   * eye rides behind it, turning to follow it (drag to look round; it swings back as you drive), or sits in the cab. It
   * starts on the nearest road if the planet has roads (else where you are), and stays parked where it was left. */
  const PD = window.OzonePlanetDrive, storedVehicle=lsGet('ozone.planetVehicle');
  const DRV = { car: null, id: PD?.SPECS[storedVehicle]?storedVehicle:'raptor', view: lsGet('ozone.planetDriveView') === 'cab' ? 'cab' : 'chase', spawn: null, models: {}, look: 0, hand: false };
  const ROAD={preview:null,tour:null};
  function roadRead(message=''){
    $p('gvRouteRead').textContent=message;
    $p('gvRouteDrive').disabled=!ROAD.tour&&(!ROAD.preview||!!ROAD.preview.problem);
    $p('gvRouteDrive').textContent=ROAD.tour?'End tour':'Start tour';
  }
  function resetRoad(){
    ROAD.preview=ROAD.tour=null;
    if(el)$p('gvRouteRead')&&roadRead();
  }
  function roadPreview(){
    if(!world?.roads?.data||!PD){roadRead('This planet has no generated roads');return;}
    const p=PD.roadRoute(world.roads.data,world.R,modeFrom(),MAP.pin?.d||marker);
    ROAD.preview=p;ROAD.tour=null;
    if(!p){roadRead('No connected road within 3 km of the start and destination');return;}
    const probe={wq:[0,0,0,0]},wade=PD.SPECS[DRV.id].wade??PD.SPECS[DRV.id].WR*2.6;
    for(let d=0;d<=p.length;d+=8){
      if(PD.under(world,p.at(d),probe).deep>wade){p.problem='Deep water near '+km(d);break;}
    }
    roadRead(km(p.length)+' by road · '+(p.problem||'start '+km(p.startGap)+' away'+(p.endGap?' · ends '+km(p.endGap)+' from pin':'')));
  }
  function roadStart(){
    if(ROAD.tour){ROAD.tour=null;if(DRV.car)DRV.car.v=0;roadRead('Tour stopped');return;}
    if(!ROAD.preview||ROAD.preview.problem)return;
    const p=ROAD.preview,u=p.at(0),ahead=p.at(4);
    DRV.car=PD.car(world,DRV.id,u,unit(mix3(ahead,u,1,-dot(u,ahead))));
    DRV.spawn=null;anim=null;cam.h=DRV.car.fwd;
    ROAD.tour={path:p,distance:0,speed:0};driveModel(DRV.id);
    roadRead(km(p.length)+' remaining');
  }
  function roadStep(c,dt){
    const t=ROAD.tour,p=t.path,remaining=p.length-t.distance;
    const u=p.at(t.distance),a=p.at(t.distance+10),b=p.at(t.distance+28);
    const bend=Math.acos(clamp(dot(unit(mix3(a,u,1,-1)),unit(mix3(b,a,1,-1))),-1,1));
    const goal=Math.min(16*c.spec.top,Math.sqrt(65/Math.max(.01,bend)),Math.sqrt(10*remaining));
    t.speed+=clamp(goal-t.speed,-7*dt,4*dt);
    const move=Math.min(remaining,t.speed*dt),next=p.at(t.distance+move);
    const h=PD.under(world,next,{wq:[0,0,0,0]});
    if(h.deep>(c.spec.wade??c.spec.WR*2.6)){
      ROAD.tour=null;c.v=0;roadRead('Tour stopped at deep water');return;
    }
    t.distance+=move;
    const look=p.at(Math.min(p.length,t.distance+5));
    const direction=t.distance>=p.length-.02?c.fwd:unit(mix3(look,next,1,-dot(look,next)));
    c.place(next,direction);c.v=t.speed;c.spin+=move/c.spec.WR;c.odo+=move;
    if(p.length-t.distance<.02){ROAD.tour=null;c.v=0;roadRead('Route complete');}
    else if(frame%12===0)roadRead(km(p.length-t.distance)+' remaining');
  }
  /** The nearest road point to a direction (within `reach` m): its direction and the way along the road there. */
  function nearRoad(d, reach) {
    const RD = world.roads; if (!RD) return null; const P = RD.data.P, L = RD.data.L, n = P.length / 3; let best = -1, bd = Math.cos(reach / world.R);
    for (let i = 0; i < n; i++) { const c = P[i * 3] * d[0] + P[i * 3 + 1] * d[1] + P[i * 3 + 2] * d[2]; if (c > bd) { bd = c; best = i; } } if (best < 0) return null;
    const l = RD.lineOf(best), j = best + 1 < L[l + 1] ? best + 1 : best - 1, s = j > best ? 1 : -1, a = [P[best * 3], P[best * 3 + 1], P[best * 3 + 2]], b = [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]];
    return { dir: a, f: unit([(b[0] - a[0]) * s, (b[1] - a[1]) * s, (b[2] - a[2]) * s]) };
  }
  function driveModel(id) {
    if (!PD || DRV.models[id]) return DRV.models[id]; DRV.models[id] = { ready: false }; const S = PD.SPECS[id], F = window.OzoneFigure;
    if (S && S.walker) { // a walker (the AT-ST): a skinned model read by figure.js, posed in its own walk; its middle over the vehicle's origin
      if (!F) { DRV.models[id] = { ready: false, failed: true }; return DRV.models[id]; }
      fetch(S.glb).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then((buf) => F.parse({ name: S.name, height: S.walker.height, clips: S.walker.clips }, buf)).then((W) => {
        const lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (let i = 0; i < W.nv; i++) for (const [c, q] of [[0, 0], [2, 1]]) { const x = W.out[i * 8 + c]; lo[q] = Math.min(lo[q], x); hi[q] = Math.max(hi[q], x); }
        W.centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; DRV.models[id] = { ready: true, walker: W, amp: 0 }; })
        .catch((e) => { console.warn('[planet] the vehicle could not be read: ' + (e.message || e)); DRV.models[id] = { ready: false, failed: true }; say('The vehicle\'s model could not be read: ' + (e.message || e), 'error'); });
      return DRV.models[id];
    }
    PD.model(id).then((m) => { const body = solid(m.body, [0, 0, 0]), wheels = m.wheels.map((w) => Object.assign(solid(w.parts, [0, 0, 0]) || { ranges: [] }, { c: w.c })); DRV.models[id] = { ready: !!body, body, wheels }; })
      .catch((e) => { console.warn('[planet] the vehicle could not be read: ' + (e.message || e)); DRV.models[id] = { ready: false, failed: true }; say('The vehicle\'s model could not be read: ' + (e.message || e), 'error'); });
    return DRV.models[id];
  }
  function driveSet(id) { resetRoad(); if (!PD || !PD.SPECS[id]) id = 'raptor'; DRV.id = id; lsSet('ozone.planetVehicle', id); if ($p('gvVehicle')) $p('gvVehicle').value = id; if (DRV.car) { const c = DRV.car; DRV.car = PD.car(world, id, c.up, c.fwd); } if (active) driveModel(id); }
  /** One frame of driving: the controls to the vehicle, the eye to it. */
  function driveStep(dt) {
    if (!DRV.car) { if (!DRV.spawn || anim) return; DRV.car = PD.car(world, DRV.id, DRV.spawn.dir, DRV.spawn.f); DRV.spawn = null; cam.h = DRV.car.fwd; cam.pitch = -0.16; driveModel(DRV.id); }
    const k = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0), c = DRV.car, thr = clamp(k('w', 's') + k('arrowup', 'arrowdown') + k('gas', 'brake') + PADIN.forward, -1, 1), steer = clamp(k('d', 'a') + k('arrowright', 'arrowleft') + k('right', 'left') + PADIN.side, -1, 1);
    if (keys.has('r')) { if(ROAD.tour){ROAD.tour=null;roadRead('Manual driving');} keys.delete('r'); const nr = nearRoad(c.up, 3000); if (nr) c.place(nr.dir, nr.f); else c.place(c.up, c.fwd); }
    const manual=!!(thr||steer||keys.has(' ')||keys.has('r')||PADIN.brake);
    if(ROAD.tour&&manual){ROAD.tour=null;roadRead('Manual driving');}
    if(ROAD.tour)roadStep(c,dt);
    else c.step(dt,{throttle:thr,steer,brake:keys.has(' ')||PADIN.brake?1:0});
    // The eye: on the vehicle, a little over it; behind, it turns after it (faster the faster it goes).
    const u = c.up, rho = world.R + c.alt + 1.2; cam.pos = [u[0] * rho, u[1] * rho, u[2] * rho];
    if (DRV.view === 'cab') { cam.h = c.fwd; }
    else { const a = Math.min(1, dt * (0.6 + Math.abs(c.v) * 0.12)); if (Math.abs(c.v) > 0.8 || thr) cam.h = unit(mix3(cam.h, c.v < -0.5 ? c.fwd.map((x) => -x) : c.fwd, 1 - a, a)); }
    const sp = $p('gvSpeed'); if (sp) { sp.hidden = false; sp.textContent = `${Math.round(Math.abs(c.v) * 3.6)} km/h${c.v < -0.3 ? ' R' : ''}${c.stalled ? ' · stalled in the water (R: back to a road)' : c.deep > 0.05 ? ' · in the water' : c.road ? '' : c.air ? ' · airborne' : ' · off road'}`; }
  }
  /** Where the eye stands from the vehicle (m, the planet's axes; see figEye). */
  function driveEye(B) {
    const c = DRV.car, S = c.spec, base = [c.up[0] * 1.2, c.up[1] * 1.2, c.up[2] * 1.2];
    if (DRV.view === 'cab') { const [r, u, f] = c.axes(), e = S.eye; return [r[0] * e[0] + u[0] * e[1] + f[0] * e[2] - base[0], r[1] * e[0] + u[1] * e[1] + f[1] * e[2] - base[1], r[2] * e[0] + u[2] * e[1] + f[2] * e[2] - base[2]]; }
    const dist = S.cam[1], hgt = S.cam[0], E = [-B.f[0] * dist + B.u[0] * hgt * 0.6, -B.f[1] * dist + B.u[1] * hgt * 0.6, -B.f[2] * dist + B.u[2] * hgt * 0.6], P = [cam.pos[0] + E[0], cam.pos[1] + E[1], cam.pos[2] + E[2]], low = world.R + elevAt(unit(P), 1) + 0.8 - len(P);
    if (low > 0) for (let q = 0; q < 3; q++) E[q] += B.u[q] * low; return E;
  }
  function driveDraw(VP, B, cull, sd, sunCol, now, A, H) {
    const c = DRV.car, M = c && DRV.models[c.id]; if (!M || !M.ready) return; const [r, u, f] = c.axes(), R = world.R + c.alt, base = [c.up[0] * R, c.up[1] * R, c.up[2] * R];
    const mat = (x, y, z) => new Float32Array([x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]]), list = [], rel = (p) => [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
    // A walker: skinned in its walk by the ground covered (the "wheels'" turn × their radius), blended from its standing pose by
    // the speed; drawn mirrored into car space (its file's +x is its left), centred on the vehicle, its soles on the ground.
    if (M.walker) { const W = M.walker, C = W.clips, sp = c.spec.walker, k = W.scale, cyc = c.spin * c.spec.WR / sp.pace;
      M.amp += (clamp(Math.abs(c.v) / 0.8, 0, 1) - M.amp) * 0.15;
      window.OzoneFigure.skin(W, [[C.idle, 0, 1 - M.amp], [C.walk, (cyc - Math.floor(cyc)) * C.walk.dur, M.amp]]);
      const o = [W.centre[0] * k, -W.foot * k, -W.centre[1] * k], p = [base[0] + r[0] * o[0] + u[0] * o[1] + f[0] * o[2], base[1] + r[1] * o[0] + u[1] * o[1] + f[1] * o[2], base[2] + r[2] * o[0] + u[2] * o[1] + f[2] * o[2]];
      skinnedDraw(W, mat(r.map((x) => -x * k), u.map((x) => x * k), f.map((x) => x * k)), rel(p), VP, B, sd, sunCol, now, A, H); return; }
    // The ATV's rider: the walking figure chosen (the Trail rider for none), seated on its saddle as in the explorer (figure.js).
    if (c.spec.rider) driveRider(c, r, u, f, base, mat, rel, VP, B, sd, sunCol, now, A, H);
    M.body.center = base; M.body.m = mat(r, u, f); list.push(M.body);
    M.wheels.forEach((w, i) => { if (!w.vao) return; const st = i < 2 ? c.steer : 0, cs = Math.cos(st), ss = Math.sin(st), sa = Math.cos(c.spin), sb = Math.sin(c.spin);
      // the wheel's axes: steered about the body's up, then turned about its own axle
      const ax = [r[0] * cs - f[0] * ss, r[1] * cs - f[1] * ss, r[2] * cs - f[2] * ss], fw = [r[0] * ss + f[0] * cs, r[1] * ss + f[1] * cs, r[2] * ss + f[2] * cs];
      const wy = [u[0] * sa + fw[0] * sb, u[1] * sa + fw[1] * sb, u[2] * sa + fw[2] * sb], wz = [-u[0] * sb + fw[0] * sa, -u[1] * sb + fw[1] * sa, -u[2] * sb + fw[2] * sa];
      w.center = [base[0] + r[0] * w.c[0] + u[0] * w.c[1] + f[0] * w.c[2], base[1] + r[1] * w.c[0] + u[1] * w.c[1] + f[1] * w.c[2], base[2] + r[2] * w.c[0] + u[2] * w.c[1] + f[2] * w.c[2]]; w.m = mat(ax, wy, wz); list.push(w); });
    solidsDraw(list, VP, B, cull, sd, sunCol, now, A, H);
  }
  /** The ATV's rider (spec.rider: its saddle, footboards and grips, the vehicle file's coordinates, as drive.js's): the figure
   *  chosen under Figure, or the Trail rider for none; read the first time it is wanted, and not drawn until then. */
  function driveRider(c, r, u, f, base, mat, rel, VP, B, sd, sunCol, now, A, H) {
    const F = window.OzoneFigure; if (!F) return; const id = FG.id !== 'none' && F.FIGURES[FG.id] && F.FIGURES[FG.id].glb ? FG.id : 'rider', M = figLoad(id); if (!M) return;
    const rs = c.spec.rider, P = F.ride(M, now / 1000, { hip: rs.hip, feet: rs.feet, grips: rs.grips, lean: rs.lean, turn: [0, 0, 0, 1] }); if (!P) return;
    const k = P.k, o = [-P.off[0], P.off[1], P.off[2]], p = [base[0] + r[0] * o[0] + u[0] * o[1] + f[0] * o[2], base[1] + r[1] * o[0] + u[1] * o[1] + f[1] * o[2], base[2] + r[2] * o[0] + u[2] * o[1] + f[2] * o[2]];
    skinnedDraw(M, mat(r.map((x) => -x * k), u.map((x) => x * k), f.map((x) => x * k)), rel(p), VP, B, sd, sunCol, now, A, H);
  }
  /** Figure id's model, read once (shared with the walking figure); null until it has been read. */
  function figLoad(id) {
    const F = window.OzoneFigure; if (FG.models[id]) return FG.models[id]; if (FG.loading[id] || FG.failed[id] || !F || !F.FIGURES[id]) return null; const spec = F.FIGURES[id];
    FG.loading[id] = fetch(spec.glb).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then((buf) => F.parse(spec, buf)).then((M) => { FG.models[id] = M; })
      .catch((e) => { FG.failed[id] = true; console.warn('[planet] ' + spec.name + ' not loaded: ' + e.message); }).finally(() => { delete FG.loading[id]; }); return null;
  }
  const FG = { id: 'none', models: {}, loading: {}, failed: {}, last: null, face: null, gait: {} };
  function figSet(id) {
    const F = window.OzoneFigure; if (!F || !F.FIGURES[id] || !F.FIGURES[id].glb) id = 'none'; FG.id = id; lsSet('ozone.planetFigure', id); if ($p('gvFigure')) $p('gvFigure').value = id; if (id === 'none' || FG.models[id] || FG.loading[id]) return;
    const spec = F.FIGURES[id]; FG.loading[id] = fetch(spec.glb).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then((buf) => F.parse(spec, buf)).then((M) => { FG.models[id] = M; })
      .catch((e) => { console.warn('[planet] ' + spec.name + ' not loaded: ' + e.message); if (FG.id === id) figSet('none'); }).finally(() => { delete FG.loading[id]; });
  }
  /** The figure to draw this frame, if one walks here: its model, with its buffers made in this view the first time. */
  function figModel() {
    if (cam.mode !== 'walk' || anim || FG.id === 'none' || swim) { FG.last = null; return null; } const M = FG.models[FG.id]; if (!M) return null;
    return figGL(M);
  }
  /** A skinned model's buffers in this view (made the first time): a vertex buffer skin() fills each frame, the triangles once. */
  function figGL(M) {
    if (M.pgl !== gl) { M.pgl = gl; M.pvao = gl.createVertexArray(); gl.bindVertexArray(M.pvao); M.pvb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, M.pvb); gl.bufferData(gl.ARRAY_BUFFER, M.out.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.index, gl.STATIC_DRAW); gl.bindVertexArray(null); }
    return M;
  }
  /** Draw skinned model M (its M.out just skinned) with the figure's shader: model axes m (a 3×3, scale included) at c, relative to the eye. */
  function skinnedDraw(M, m, c, VP, B, sd, sunCol, now, A, H) {
    figGL(M); const g = G.fig.u; gl.bindBuffer(gl.ARRAY_BUFFER, M.pvb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, M.out);
    gl.useProgram(G.fig.p); gl.uniformMatrix4fv(g.uVP, false, VP); gl.uniform3fv(g.uSunDir, sd); gl.uniform3fv(g.uSunCol, sunCol); gl.uniform3fv(g.uUpDir, B.u); setWx(g, A, H, now);
    gl.uniformMatrix3fv(g.uM, false, m); gl.uniform3fv(g.uOff, c);
    gl.bindVertexArray(M.pvao); for (const r of M.ranges) { gl.uniform4fv(g.uColor, r.color); gl.uniform4fv(g.uMat, r.mat); gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_INT, r.start * 4); } gl.bindVertexArray(null);
  }
  /** Where the eye stands from the figure's head (m, the planet's axes): behind it along the view, and not under the ground. */
  function figEye(M, B) {
    const tall = M.tall * M.scale, dist = FG.near ? 1 + tall * 0.6 : 2.4 + tall * 1.1, sh = FG.near ? tall * 0.22 : 0, E = [-B.f[0] * dist + B.r[0] * sh, -B.f[1] * dist + B.r[1] * sh, -B.f[2] * dist + B.r[2] * sh], /* near: over its shoulder, so it does not hide what is ahead */ P = [cam.pos[0] + E[0], cam.pos[1] + E[1], cam.pos[2] + E[2]], low = world.R + elevAt(unit(P), 1) + 0.5 - len(P);
    if (low > 0) for (let q = 0; q < 3; q++) E[q] += B.u[q] * low; return E;
  }
  function figDraw(M, VP, B, sd, sunCol, now, A, H, dt) {
    // How far it has come since the last frame, and which way: it turns to face that, and its walk is paced by it.
    const u = B.u, p = cam.pos, k = M.scale; let moved = 0;
    if (FG.last) { const dl = [p[0] - FG.last[0], p[1] - FG.last[1], p[2] - FG.last[2]], up = dot(dl, u), t = [dl[0] - u[0] * up, dl[1] - u[1] * up, dl[2] - u[2] * up]; moved = len(t); if (moved > 50) moved = 0; if (moved > 1e-4) { const f = FG.face || B.h, a = Math.min(1, dt * 10); FG.face = unit([f[0] + (t[0] / moved - f[0]) * a, f[1] + (t[1] / moved - f[1]) * a, f[2] + (t[2] / moved - f[2]) * a]); } }
    FG.last = [p[0], p[1], p[2]]; let F = FG.face || B.h; { const d = dot(F, u); F = unit([F[0] - u[0] * d, F[1] - u[1] * d, F[2] - u[2] * d]); if (!(len(F) > 0.5)) F = B.h; FG.face = F; }
    NAV.advanceGait(FG.gait, moved, dt, M);
    const sole = window.OzoneFigure.poseGait(M, FG.gait);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.pvb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, M.out);
    // The model's +z is forward and (glTF being right-handed) its +x is its left. Its feet are on the ground under the eye's old place.
    const Rv = cross(F, u), g = G.fig.u, lift = -EYE - sole * k; gl.useProgram(G.fig.p); gl.uniformMatrix4fv(g.uVP, false, VP); gl.uniform3fv(g.uSunDir, sd); gl.uniform3fv(g.uSunCol, sunCol); gl.uniform3fv(g.uUpDir, u); setWx(g, A, H, now);
    const fm = new Float32Array([-Rv[0] * k, -Rv[1] * k, -Rv[2] * k, u[0] * k, u[1] * k, u[2] * k, F[0] * k, F[1] * k, F[2] * k]); gl.uniformMatrix3fv(g.uM, false, fm); gl.uniform3f(g.uOff, u[0] * lift, u[1] * lift, u[2] * lift);
    FG.sh = { m: fm, off: [u[0] * lift, u[1] * lift, u[2] * lift], vao: M.pvao, ranges: M.ranges, frame }; // for the next frame's shadows
    gl.bindVertexArray(M.pvao); for (const r of M.ranges) { gl.uniform4fv(g.uColor, r.color); gl.uniform4fv(g.uMat, r.mat); gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_INT, r.start * 4); } gl.bindVertexArray(null);
  }
  /* ----------------------------------------------------------------------------------------------------- solids
   * Simple solid things, drawn with the figure's shader: each a set of flat-shaded triangles (6 floats a vertex: where,
   * which way it faces) about its own middle, in ranges of one colour. Bridges are made of them. */
  function solid(parts, origin) {
    const all = [], ranges = []; let rad = 1; for (const p of parts) { if (!p.v.length) continue; ranges.push({ first: all.length / 6, count: p.v.length / 6, color: p.color, mat: p.mat || [0.1, 8, 0, 0] }); for (let i = 0; i < p.v.length; i += 6) rad = Math.max(rad, Math.hypot(p.v[i], p.v[i + 1], p.v[i + 2])); for (const x of p.v) all.push(x); }
    if (!all.length) return null; const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(all), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.bindVertexArray(null); return { vao, buf, ranges, center: origin, radius: rad };
  }
  /** A box into v: middle c, unit axes a (along), b (across), n (up), half-sizes ha, hb, hn. */
  function slab(v, c, a, b, n, ha, hb, hn) {
    const P = (sa, sb, sn) => [c[0] + a[0] * ha * sa + b[0] * hb * sb + n[0] * hn * sn, c[1] + a[1] * ha * sa + b[1] * hb * sb + n[1] * hn * sn, c[2] + a[2] * ha * sa + b[2] * hb * sb + n[2] * hn * sn];
    const quad = (p0, p1, p2, p3, nn) => { for (const p of [p0, p1, p2, p0, p2, p3]) v.push(p[0], p[1], p[2], nn[0], nn[1], nn[2]); }, neg = (x) => [-x[0], -x[1], -x[2]];
    quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), n); quad(P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), neg(n));
    quad(P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), b); quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), neg(b));
    quad(P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), a); quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), neg(a));
  }
  /** The bridges of the planet's roads: a deck (paved on top) with a low wall at each side, on piers down to the ground or
   *  the river's bed every 24 m or so. Made again whenever the roads are. */
  let bridges = []; const I3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  function bridgesBuild() {
    for (const b of bridges) { gl.deleteVertexArray(b.vao); gl.deleteBuffer(b.buf); } bridges = []; const RD = world && world.roads; if (!RD) return;
    const D = RD.data, R = world.R, at = (i) => { const r = R + D.H[i]; return [D.P[i * 3] * r, D.P[i * 3 + 1] * r, D.P[i * 3 + 2] * r]; };
    for (const run of RD.bridges()) {
      const o = at(run[Math.floor(run.length / 2)]), top = [], side = [], w = RD.width(D.K[RD.lineOf(run[0])]) / 2 + 0.6; let along = 0, nextPier = 6;
      for (let q = 0; q + 1 < run.length; q++) {
        const A = at(run[q]), B = at(run[q + 1]), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], up = unit(m), dl = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = len(dl); if (L < 0.05) continue;
        const a = unit(dl), bx = unit(cross(up, a)), n = cross(a, bx), c = [m[0] - o[0], m[1] - o[1], m[2] - o[2]], ha = L / 2 + 0.15, at2 = (k, s) => [c[0] + n[0] * k + bx[0] * s, c[1] + n[1] * k + bx[1] * s, c[2] + n[2] * k + bx[2] * s];
        slab(top, at2(-0.03, 0), a, bx, n, ha, w - 0.3, 0.03); slab(side, at2(-0.6, 0), a, bx, n, ha, w, 0.55);
        slab(side, at2(0.45, w - 0.15), a, bx, n, ha, 0.15, 0.45); slab(side, at2(0.45, -w + 0.15), a, bx, n, ha, 0.15, 0.45);
        along += L; while (along >= nextPier) { const t = 1 - (along - nextPier) / L, P = [A[0] + dl[0] * t, A[1] + dl[1] * t, A[2] + dl[2] * t], u = unit(P), g = world.elev(u[0], u[1], u[2], 1) - 1.5, h = len(P) - R - 1.1 - g;
          if (h > 0.5) { const pc = [u[0] * (R + g + h / 2) - o[0], u[1] * (R + g + h / 2) - o[1], u[2] * (R + g + h / 2) - o[2]]; slab(side, pc, a, bx, u, 0.7, w * 0.7, h / 2); } nextPier += 24; } }
      const sd = solid([{ v: top, color: [0.11, 0.11, 0.115, 1], mat: [0.15, 20, 0, 0] }, { v: side, color: [0.56, 0.55, 0.51, 1], mat: [0.05, 8, 0, 0] }], o); if (sd) bridges.push(sd);
    }
  }
  /* ----------------------------------------------------------------------------------------------------- structures
   * Built things that stand on the planet (structures.js; the first is a wind turbine): kept with the planet in this
   * browser as a direction, a bearing and a size, so each stands in any square landed over it, and one placed in a landed
   * square stands here. They are drawn as solids from the same files the explorer draws, at the level of detail for the
   * eye's distance (taken up and given up a little late, so none flickers on the line), the rotor turning about its hub. */
  const ST = window.OzoneStructures, THG = { list: [], meshes: {}, kind: 'wind_turbine' };
  function thingsLoad() { THG.list = ST && world ? ST.load(PL.paramKey(world.p)) : []; }
  function thingsSave() { if (!ST || !world) return; ST.save(PL.paramKey(world.p), THG.list); syncTools(); window.dispatchEvent(new Event('ozone-planet-things')); }
  /** Stand one at the direction d (on land only): the kind in hand, at its own size, facing the way its kind does. */
  function thingPlace(d, id, scale, bearing) {
    const M = ST && ST.modelOf(id || THG.kind); if (!M || !world || world.elev(d[0], d[1], d[2], 1) <= 0) return false; d = unit(d);
    THG.list.push({ id: M.id, d, bearing: bearing != null ? bearing : (M.face || 0) * PI / 180 + (ST.phaseOf(d) - 0.5) * 0.14, scale: scale > 0 ? scale : 1 }); thingsSave(); return true;
  }
  function thingUndo() { if (!THG.list.length) return; THG.list.pop(); thingsSave(); }
  /** A kind's levels as solids, read as they are wanted (the coarsest first). */
  function thingMesh(M) {
    let m = THG.meshes[M.id]; if (m) return m; m = THG.meshes[M.id] = { lods: M.lods.map(() => null), tos: ST.tosOf(M), height: M.height || 1 };
    const want = (k) => { if (k < 0) return; ST.level(M, k).then((L) => { if (!gl) return; m.lods[k] = { fixed: solid(ST.solids(L.fixed, M.colors), [0, 0, 0]), moving: L.moving.length ? solid(ST.solids(L.moving, M.colors, L.pivot), [0, 0, 0]) : null, pivot: L.pivot }; m.height = L.box[1][1]; want(k - 1); })
      .catch((e) => { console.warn('[planet] ' + M.lods[k].file + ' could not be read: ' + (e.message || e)); want(k - 1); }); };
    want(M.lods.length - 1); return m;
  }
  function thingsDraw(VP, B, cull, sd, sunCol, now, A, H) {
    stats.things = THG.list.length; stats.thingLods = []; if (!ST || !THG.list.length) return; const list = [], t = performance.now() / 1000;
    for (const th of THG.list) {
      const M = ST.modelOf(th.id); if (!M) continue; const m = thingMesh(M), s = th.scale, d = th.d;
      if (th.e == null || th.ev !== world.edits.length) { th.e = world.elev(d[0], d[1], d[2], 1) - 0.25; th.ev = world.edits.length; } // it stands on the ground as it is now
      const r = world.R + th.e, base = [d[0] * r, d[1] * r, d[2] * r], dist = ST.reach([base[0] - cam.pos[0], base[1] - cam.pos[1], base[2] - cam.pos[2]], d, m.height * s) / s; if (dist > (M.view || 6000)) continue;
      th.lod = ST.lodIndex(dist, m.tos, th.lod); let k = th.lod; if (!m.lods[k]) { k = -1; for (let j = th.lod + 1; j < m.lods.length && k < 0; j++) if (m.lods[j]) k = j; for (let j = th.lod - 1; j >= 0 && k < 0; j--) if (m.lods[j]) k = j; } if (k < 0) continue;
      const L = m.lods[k], ax = ST.axesOn(PL, d, th.bearing), X = ax.right, Y = ax.up, Z = ax.front; stats.thingLods.push(k);
      if (L.fixed) list.push({ vao: L.fixed.vao, ranges: L.fixed.ranges, center: base, radius: m.height * s * 1.1, m: new Float32Array([X[0] * s, X[1] * s, X[2] * s, Y[0] * s, Y[1] * s, Y[2] * s, Z[0] * s, Z[1] * s, Z[2] * s]) });
      if (L.moving) { const a = ST.spinAngle(M.spin && M.spin.rpm, t, ST.phaseOf(d)), ca = Math.cos(a) * s, sa = Math.sin(a) * s, p = L.pivot;
        list.push({ vao: L.moving.vao, ranges: L.moving.ranges, radius: L.moving.radius * s, center: [base[0] + (X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2]) * s, base[1] + (X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2]) * s, base[2] + (X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]) * s],
          m: new Float32Array([X[0] * ca + Y[0] * sa, X[1] * ca + Y[1] * sa, X[2] * ca + Y[2] * sa, -X[0] * sa + Y[0] * ca, -X[1] * sa + Y[1] * ca, -X[2] * sa + Y[2] * ca, Z[0] * s, Z[1] * s, Z[2] * s]) }); }
    }
    if (list.length) solidsDraw(list, VP, B, cull, sd, sunCol, now, A, H);
  }
  function solidsDraw(list, VP, B, cull, sd, sunCol, now, A, H) {
    const g = G.fig.u; let on = false;
    for (const b of list) { const c = [b.center[0] - cam.pos[0], b.center[1] - cam.pos[1], b.center[2] - cam.pos[2]]; if (cull(c, b.radius) || len(c) > 30000) continue;
      if (!on) { on = true; gl.useProgram(G.fig.p); gl.uniformMatrix4fv(g.uVP, false, VP); gl.uniform3fv(g.uSunDir, sd); gl.uniform3fv(g.uSunCol, sunCol); gl.uniform3fv(g.uUpDir, B.u); setWx(g, A, H, now); }
      gl.uniformMatrix3fv(g.uM, false, b.m || I3);
      gl.uniform3fv(g.uOff, c); gl.bindVertexArray(b.vao); for (const r of b.ranges) { gl.uniform4fv(g.uColor, r.color); gl.uniform4fv(g.uMat, r.mat); gl.drawArrays(gl.TRIANGLES, r.first, r.count); } }
    if (on) gl.bindVertexArray(null);
  }
  let parts = []; const LOD = { k: 1.9, split: null };
  function chooseTiles(B, cull) {
    // The detail asked for goes with the view's size in pixels (a larger view, finer tiles: the same error in pixels), and
    // a tile once split stays split until the eye is a little further off than where it split (no flicker on the edge).
    const priority=cam.mode==='orbit'?1.65:cam.mode==='fly'?1.68+.48*(1-sstep(70,550,agl)):2.15;
    LOD.k = priority * clamp(window.OzoneStream ? OzoneStream.scaleDistance(1, FOV, cv.clientHeight, FOV, 800) : cv.clientHeight / 800, 0.8, 1.3); /* the same error in pixels at any view height (stream.js) */ const split = new Set(), want = PL.lodTiles(world, cam.pos, { n: TILE_N, agl, minLevel: 2, k: LOD.k, prev: LOD.split, split }), ready = [], covers = new Map(), inter = new Map(); LOD.split = split; queue = []; parts = [];
    const out0 = [], finer = (f, L, ix, iy, deep) => { const r = []; for (let q = 0; q < 4; q++) { const cx = ix * 2 + (q & 1), cy = iy * 2 + (q >> 1), t = tiles.get(f + '/' + (L + 1) + '/' + cx + '/' + cy); if (t) r.push(t); else { const g = deep > 1 ? finer(f, L + 1, cx, cy, deep - 1) : null; if (!g) return null; for (const c of g) r.push(c); } } return r; };
    for (const w of want) {
      const key = w[0] + '/' + w[1] + '/' + w[2] + '/' + w[3], t = tiles.get(key); if (t) { ready.push([key, t, w]); if (t.stale) queue.push(w); continue; } // worked on since it was drawn: shown as it was until it is drawn again
      queue.push(w); let L = w[1], ix = w[2], iy = w[3];
      // Not made yet. If finer tiles that fill it are (the eye has moved away and this ground is to be drawn coarser), they go on
      // being drawn until it is: the ground does not change under what is seen. Only otherwise does a coarser tile stand in.
      const fill = finer(w[0], L, ix, iy, 2); if (fill) { out0.push([fill, w]); continue; }
      let cl = -1; while (L > 0) { L--; ix >>= 1; iy >>= 1; const k2 = w[0] + '/' + L + '/' + ix + '/' + iy, a = tiles.get(k2); if (a) { cl = L; const k = w[1] - L, sN = TILE_N >> k;
          // Only the piece of the coarser tile that lies under the missing one is drawn (`parts`): the finished ground round it stays as it
          // is. Where the coarser tile is too coarse to be cut along its cells, it is drawn whole and stands in for all under it.
          if (k <= 4 && sN << k === TILE_N) parts.push([a, (w[2] - (ix << k)) * sN, (w[3] - (iy << k)) * sN, sN]); else covers.set(k2, a); break; } }
      // The stand-in is much coarser than what is wanted (just arrived somewhere): a tile part of the way is made first, so the
      // ground comes in by steps, each close to the last in height, and is not for long far off the ground the plants stand on.
      if (w[1] - cl > 3) { const Li = cl + 3, sh = w[1] - Li, ki = w[0] + '/' + Li + '/' + (w[2] >> sh) + '/' + (w[3] >> sh); if (!inter.has(ki)) inter.set(ki, [w[0], Li, w[2] >> sh, w[3] >> sh, 0, 0]); }
    }
    const out = [...covers.values()], under = (w) => { let hid = false; if (covers.size) { let L = w[1], ix = w[2], iy = w[3]; while (L > 0 && !hid) { L--; ix >>= 1; iy >>= 1; hid = covers.has(w[0] + '/' + L + '/' + ix + '/' + iy); } } return hid; };
    for (const [, t, w] of ready) if (!under(w)) out.push(t); for (const [fill, w] of out0) if (!under(w)) for (const t of fill) out.push(t);
    // What is still to be made: what is in view first, then the nearest.
    for (const w of queue) { const d = [0, 0, 0], s = 2 / (1 << w[1]); PL.faceDir(w[0], -1 + (w[2] + 0.5) * s, -1 + (w[3] + 0.5) * s, d); const rel = [d[0] * world.R - cam.pos[0], d[1] * world.R - cam.pos[1], d[2] * world.R - cam.pos[2]]; w[5] = cull(rel, PL.tileEdge(world.R, w[1])) ? 1 : 0;
      // While the camera moves, "nearest" is nearest to where it will be in two seconds, and what lies along its heading counts as nearer (stream.js). At rest the order is the distance, as it was.
      if (STRM.on) w[4] = OzoneStream.score(rel[0], rel[1], rel[2], STRM.track, STRM.opt); }
    queue.sort((a, b) => a[5] - b[5] || a[4] - b[4]); queue.unshift(...inter.values()); return out;
  }
  /* Two rings of plants: every one of them within VEG_R, and beyond that to FAR_R (and from higher up) about one in
   * seven, drawn larger, in tiles four times the size — a forest seen from the air is its crowns, not its stems. */
  function chooseChunks() {
    vqueue = []; if (agl > (FL.on ? 150 : 3200) || anim && agl > 200) return [];
    const R = world.R, L0 = clamp(Math.round(Math.log2(PI * R / 2 / 48)), 0, 20), u = unit(cam.pos), fr = PL.frame(u), out = [];
    // The camera's motion over the ground (east, north), for the order the missing pieces are made in: those it is heading for first (stream.js).
    let mv = null; if (STRM.on) { const T = STRM.track, ve = T.vx * fr.e[0] + T.vy * fr.e[1] + T.vz * fr.e[2], vn = T.vx * fr.n[0] + T.vy * fr.n[1] + T.vz * fr.n[2], sp = Math.hypot(ve, vn); if (sp >= STRM.opt.minSpeed) mv = { vx: ve, vy: 0, vz: vn, speed: sp, hx: ve / sp, hy: 0, hz: vn / sp }; }
    for (const far of FL.on ? [0] : [0, 1]) { if (!far && agl > 500) continue; const L = Math.max(0, L0 - 2 * far), rad = FL.on ? COVER_R + 20 : far ? FAR_R : VEG_R, edge = PL.tileEdge(R, L), n = Math.ceil(rad / (edge * 0.8)), seen = new Set();
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const x = i * edge * 0.8, z = j * edge * 0.8, dd = Math.hypot(x, z); if (dd > rad + edge || far && agl < 500 && dd < VEG_R * 0.8 - edge) continue; const a = dd / R, ca = Math.cos(a), sa = dd ? Math.sin(a) / dd : 0;
        const d = [u[0] * ca + (fr.e[0] * x + fr.n[0] * z) * sa, u[1] * ca + (fr.e[1] * x + fr.n[1] * z) * sa, u[2] * ca + (fr.e[2] * x + fr.n[2] * z) * sa], fc = PL.dirFace(d[0], d[1], d[2]), m = 1 << L;
        const ix = clamp(Math.floor((fc[1] + 1) / 2 * m), 0, m - 1), iy = clamp(Math.floor((fc[2] + 1) / 2 * m), 0, m - 1), key = (far ? 'F' : FL.on ? 'C' : '') + fc[0] + '/' + ix + '/' + iy; if (seen.has(key)) continue; seen.add(key);
        const c = chunks.get(key); if (c) { c.used = frame; out.push(c); } else vqueue.push([fc[0], L, ix, iy, (mv ? OzoneStream.score(x, 0, z, mv, STRM.opt) : dd) * (far ? 0.5 : 1), key, far, FL.on]);
      } }
    vqueue.sort((a, b) => a[4] - b[4]); return out;
  }
  /* ---------------------------------------------------------------------------------------------------- SHADOWS
   * The sun's shadows near the eye: the ground, the trees and the plants seen from the sun (straight along its light, an
   * orthographic view) into a depth map SH.range metres either side of a point ahead of the eye, on the ground; then each
   * surface drawn asks the map whether anything stands between it and the sun (SHADOW in the shaders). The map moves with
   * the eye in whole texels (so its edges do not crawl), fades out toward its border and with height (above SH.top metres the
   * shadows are too small to see, and the map is not drawn), and at sunrise and sunset. Further off, the ground's own light
   * (its slope to the sun, the trees' shade in its colour) does as before. Drawn only when standing near the ground. */
  const SH = { size: 0, fbo: null, tex: null, range: 140, top: 250, M: new Float32Array(16), P: [0, 0, 0, 0] };
  function shadowMake(n) {
    if (SH.size === n) return; if (SH.tex) { gl.deleteTexture(SH.tex); gl.deleteFramebuffer(SH.fbo); } SH.size = n; SH.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, SH.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    SH.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, SH.tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
  }
  /* The map for this frame (drawn into SH, and SH.M and SH.P set), or none (SH.P[0] = 0). draw, parts: the ground's tiles in
   * view; veg: the chunks of plants; by: the engine's plants gathered for drawing (or null). */
  function shadowPass(B, sd, draw, parts, veg, by, now, A, bare) {
    const el = dot(sd, B.u), k = (1 - sstep(SH.top * 0.6, SH.top, agl)) * sstep(0.02, 0.08, el); SH.P = [0, 0, 0, 0];
    if (k <= 0 || (GD.off & 64) || !G.shT) return; shadowMake(GD.quality ? 2048 : 1536);
    const n = SH.size, rg = SH.range, D = rg * 1.5 + 200, tx = 2 * rg / n;
    // The light's frame: lz toward the sun, lx and ly across it.
    const lz = sd, ax = Math.abs(lz[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let lx = [ax[1] * lz[2] - ax[2] * lz[1], ax[2] * lz[0] - ax[0] * lz[2], ax[0] * lz[1] - ax[1] * lz[0]]; const ll = len(lx); lx = lx.map((v) => v / ll); const ly = [lz[1] * lx[2] - lz[2] * lx[1], lz[2] * lx[0] - lz[0] * lx[2], lz[0] * lx[1] - lz[1] * lx[0]];
    // Its centre: ahead of the eye, on the ground, moved to a whole texel (measured from the planet's centre).
    const fh = [B.f[0] - B.u[0] * dot(B.f, B.u), B.f[1] - B.u[1] * dot(B.f, B.u), B.f[2] - B.u[2] * dot(B.f, B.u)], fl = len(fh) || 1, c = [0, 1, 2].map((i) => fh[i] / fl * rg * 0.45 - B.u[i] * agl);
    const ab = [cam.pos[0] + c[0], cam.pos[1] + c[1], cam.pos[2] + c[2]], ex = dot(ab, lx), ey = dot(ab, ly), sx = Math.round(ex / tx) * tx - ex, sy = Math.round(ey / tx) * tx - ey; for (let i = 0; i < 3; i++) c[i] += lx[i] * sx + ly[i] * sy;
    const M = SH.M; for (let i = 0; i < 3; i++) { M[i * 4] = lx[i] / rg; M[i * 4 + 1] = ly[i] / rg; M[i * 4 + 2] = -lz[i] / D; M[i * 4 + 3] = 0; } M[12] = -dot(c, lx) / rg; M[13] = -dot(c, ly) / rg; M[14] = dot(c, lz) / D; M[15] = 1;
    const near = (o, r) => Math.abs(dot([o[0] - c[0], o[1] - c[1], o[2] - c[2]], lx)) < rg + r && Math.abs(dot([o[0] - c[0], o[1] - c[1], o[2] - c[2]], ly)) < rg + r;
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); // not read while it is drawn into
    gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fbo); gl.viewport(0, 0, n, n); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    let u = G.shT.u; gl.useProgram(G.shT.p); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform3fv(u.uCam, cam.pos); gl.uniform3f(u.uEye, 0, 0, 0);
    const ter = (t, part) => { const o = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]]; if (!near(o, t.radius)) return; gl.uniform3fv(u.uOff, o); const e = PL.tileEdge(world.R, t.L) * LOD.k; gl.uniform2f(u.uMorph, t.L > 2 ? e * 1.3 : 1e9, t.L > 2 ? e * 1.8 : 2e9); gl.bindVertexArray(t.vao);
      if (!part) gl.drawElements(gl.TRIANGLES, G.nIdx, gl.UNSIGNED_SHORT, 0); else for (let j = part[1]; j < part[1] + part[2]; j++) gl.drawElements(gl.TRIANGLES, part[2] * 6, gl.UNSIGNED_SHORT, ((j + 1) * (TILE_N + 2) + part[0] + 1) * 12); };
    for (const t of draw) ter(t); for (const [t, i0, j0, sN] of parts) ter(t, [i0, j0, sN]);
    if (veg.length && !bare) { u = G.tree.u; gl.useProgram(G.tree.p); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uCam, cam.pos); gl.uniform4f(u.uCloud, 0, 0, 0, 0);
      for (const ch of veg) { const o = [ch.center[0] - cam.pos[0], ch.center[1] - cam.pos[1], ch.center[2] - cam.pos[2]]; if (!ch.count || ch.far || !near(o, ch.radius)) continue; gl.uniform3fv(u.uOff, o); gl.uniform1f(u.uVegR, VEG_R); gl.uniform1f(u.uNear, by ? DETAIL : 0); gl.uniformMatrix3fv(u.uB, false, ch.basis);
        for (let i = 0; i < ch.m.length; i++) { const m = ch.m[i]; if (!m) continue; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.mesh[i].n, m.n); } } }
    if (by && !bare) { u = G.shP.u; gl.useProgram(G.shP.p); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uCam, cam.pos); gl.uniform1f(u.uTime, now / 1000 % 1000); gl.uniform4f(u.uCloud, 0, 0, 0, 0); gl.uniform1f(u.uDry, 1);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.atlas); gl.uniform1i(u.uAtlas, 1);
      for (const [key, l] of by) { const P = protoUse(key); if (!P || !P.ready) continue; gl.uniform3fv(u.uWind, P.mat.wind); if (P.cover) gl.uniform2f(u.uFade, COVER_R * 0.78, COVER_R); else gl.uniform2f(u.uFade, DETAIL * 0.86, DETAIL);
        for (let i = 0; i < l.length; i += 4) { const g = l[i], ch = l[i + 1], o = l[i + 2]; if (!near(o, ch.edge || 40)) continue; const mesh = P.lods[Math.min(Math.max(l[i + 3], 1), P.lods.length - 1)]; gl.uniform3fv(u.uOff, o); gl.uniformMatrix3fv(u.uB, false, ch.basis);
          gl.bindVertexArray(mesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.buf); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 28, 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 28, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, g.n); } }
      gl.activeTexture(gl.TEXTURE0); }
    if (STN.on && !(GD.off & 256)) stoneShadow(M, near);
    if (GEO.on) geoShadow(M, near);
    if (FG.sh && frame - FG.sh.frame < 3 && G.figD) { const f = FG.sh; u = G.figD.u; gl.useProgram(G.figD.p); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform3fv(u.uCam, cam.pos); gl.uniform3fv(u.uSunDir, sd); if (u.uCloud) gl.uniform4f(u.uCloud, 0, 0, 0, 0); // the figure casts its shadow too (as it stood last frame)
      gl.uniformMatrix3fv(u.uM, false, f.m); gl.uniform3fv(u.uOff, f.off); gl.bindVertexArray(f.vao); for (const r of f.ranges) gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_INT, r.start * 4); }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, SH.tex); gl.activeTexture(gl.TEXTURE0); SH.P = [k, 1 / n, tx, 0];
  }
  function render(now) {
    raf = requestAnimationFrame(render); if (!active || !world) return; if (MAP.open) { last = now; return; } /* the map covers the globe: it is not drawn */ if (ENV.layer !== 'off' || envFlag('struct')) envInspect(); const c0 = performance.now(), rawDt = now - last, dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; frame++;
    if (spin) { sunLon = (sunLon + 360 - dt * 360 / 480) % 360; $p('gvSun').value = String(Math.round(sunLon)); }
    if (anim) stepAnim(dt); else move(dt); settle();
    STRM.scale = window.OzoneQuality ? OzoneQuality.scaleFor('planet', rawDt, now) : 1; if (rawDt > 0 && rawDt < 500) STRM.ms = STRM.ms ? STRM.ms + (rawDt - STRM.ms) * 0.1 : rawDt;
    if (!STRM.track && window.OzoneStream) STRM.track = OzoneStream.tracker(); /* stream.js may arrive after this file */ if (STRM.track) { STRM.track.update(cam.pos[0], cam.pos[1], cam.pos[2], rawDt / 1000, Math.max(3000, agl * 3)); STRM.on = STRM.track.speed >= STRM.opt.minSpeed; STRM.opt.maxAhead = Math.max(60, agl * 4); }
    resize();
    const B = basis(), w = cv.width, h = cv.height, R = world.R, d = len(cam.pos), ty = Math.tan(FOV / 2), tx = ty * w / h, sd = sunDir(); fogBase += (Math.max(ground, 0) - fogBase) * Math.min(1, dt * 0.6); const A = air(); // fog lies on the ground where you are, and follows you up a hill slowly
    const far = Math.sqrt(Math.max(d * d - R * R, 0)) + Math.sqrt(Math.pow(R + Math.max(world.peak * 1.5, cloudH(A) + 1.65 * cloudDeep(A) + 40), 2) - R * R) + 100, near = clamp(agl * 0.2, 0.2, far / 200);
    // The view: the eye at the origin (positions are handed over relative to it), then the lens.
    const figM = figModel(), driving = cam.mode === 'drive' && !anim && DRV.car, EO = figM ? figEye(figM, B) : driving ? driveEye(B) : [0, 0, 0]; /* with a figure walking, the eye stands off from where you are (EO): everything is still handed over relative to where you are */
    const f = 1 / ty, V = [B.r[0], B.cu[0], -B.f[0], 0, B.r[1], B.cu[1], -B.f[1], 0, B.r[2], B.cu[2], -B.f[2], 0, -dot(B.r, EO), -dot(B.cu, EO), dot(B.f, EO), 1], Pm = [f * h / w, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0], VP = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += Pm[k * 4 + r] * V[c * 4 + k]; VP[c * 4 + r] = s; }
    const sx = Math.hypot(1, tx), sy = Math.hypot(1, ty), cull = (c0, r) => { const c = [c0[0] - EO[0], c0[1] - EO[1], c0[2] - EO[2]], z = dot(c, B.f); if (z < -r) return true; const x = Math.abs(dot(c, B.r)), y = Math.abs(dot(c, B.cu)); return x > z * tx + r * sx || y > z * ty + r * sy; };
    const draw = chooseTiles(B, cull), veg = chooseChunks();
    // Make what is missing: a few milliseconds of it a frame.
    { const t0 = performance.now(); let made = 0; const ms = window.OzoneStream ? OzoneStream.budget(STRM.ms, STRM.budget) : 7; /* 7 ms while frames are on time, less as they run late (stream.js) */ while (queue.length && (made < 1 || performance.now() - t0 < ms)) { const q = queue.shift(); makeTile(q[0], q[1], q[2], q[3]); made++; }
      while (vqueue.length && performance.now() - t0 < ms + 3) { const q = vqueue.shift(), c = makeChunk(q[0], q[1], q[2], q[3], q[6], q[7]); chunks.set(q[5], c); veg.push(c); } }
    const real = plantsOn && grown && veg.length > 0 && syncAtlas(), bare = (GD.off & 128) !== 0; // bare: the developer's view of the ground with nothing growing on it
    // The engine's plants near the eye: gathered by kind (one set of colours each), each quarter-tile at the detail its distance asks.
    let by = null; if (real && !bare) { by = new Map(); let budget = 1; const add = (g, c, o, lod) => { let l = by.get(g.key); if (!l) by.set(g.key, l = []); l.push(g, c, o, lod); };
      for (const c of veg) { const o = [c.center[0] - cam.pos[0], c.center[1] - cam.pos[1], c.center[2] - cam.pos[2]]; if (c.far || len(o) > DETAIL + c.radius + 20) continue;
        for (let qi = 0; qi < 4; qi++) { const sb = c.sub[qi], so = [sb.c[0] - cam.pos[0], sb.c[1] - cam.pos[1], sb.c[2] - cam.pos[2]], dist = len(so); if (dist > DETAIL + c.edge || cull(so, c.edge * 0.75 + 32)) continue;
          const lod = dist < 20 ? 0 : dist < 44 ? 1 : 2; for (const g of sb.g) add(g, c, o, lod);
          if (dist < COVER_R + c.edge * 0.75) { if (!sb.cover && budget-- > 0) makeCover(c, sb, qi); if (sb.cover) for (const g of sb.cover) add(g, c, o, dist < 24 ? 0 : 1); } } } }
    shadowPass(B, sd, draw, parts, veg, by, now, A, bare);
    const post = postBegin(); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    // NIGHT LIGHT (Light and weather): a cool, even light over the ground and everything on it as the sun goes down (none by
    // day), for seeing the land at night without the torch: up to about a bright moonlit night's, read as a soft blue-grey.
    const nk = NIGHT.glow * (1 - sstep(-0.12, 0.08, dot(sd, B.u))) * (1 - sstep(A.Hr * 2, A.Hr * 8, agl));
    const nightA = [0.004 + 0.085 * nk, 0.006 + 0.108 * nk, 0.012 + 0.155 * nk];
    const K = A.K, ambC = [0.16 * K.amb[0], 0.22 * K.amb[1], 0.32 * K.amb[2]]; for (const k in G) { const q = G[k]; if (q && q.u && q.u.uAmbC) { gl.useProgram(q.p); gl.uniform3fv(q.u.uAmbC, ambC); } if (q && q.u && q.u.uNightA) { gl.useProgram(q.p); gl.uniform3fv(q.u.uNightA, nightA); } if (q && q.u && q.u.uShP) { gl.useProgram(q.p); gl.uniform4fv(q.u.uShP, SH.P); gl.uniformMatrix4fv(q.u.uShM, false, SH.M); } }
    const WL = wetEye ? waterLook(wetEye, sd, B, A) : null; let u = G.sky.u;
    if (WL) { gl.clearColor(WL.tone[0], WL.tone[1], WL.tone[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); } // under the water there is no sky: only the water's own light
    else { gl.useProgram(G.sky.p); setAir(u, A, sd); gl.uniform3fv(u.uCam, cam.pos); gl.uniform3fv(u.uF, B.f); gl.uniform3fv(u.uRt, B.r); gl.uniform3fv(u.uUp, B.cu); gl.uniform2f(u.uTan, tx, ty); gl.uniform3fv(u.uZenT, K.zen); gl.uniform3fv(u.uHorT, K.hor); setHalo(u, A); const NB = nebula(); gl.uniform3fv(u.uNebA, NB.a); gl.uniform3fv(u.uNebB, NB.b); gl.uniform3fv(u.uNebX, NB.x); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
    const vegOn = veg.length && agl <= 500 ? VEG_R : 0; u = G.ter.u; gl.useProgram(G.ter.p); setAir(u, A, sd); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, cam.pos); gl.uniform4fv(u.uSea, window.OzoneMarine.state(now * .001, Math.max(K.drift, A.fall === 1 ? 16 : 0), K.windDir));
    gl.uniform1f(u.uVegR, vegOn); gl.uniform1f(u.uDeep, world.peak * 0.05 + 3); gl.uniform1f(u.uTime, now / 1000 % 1000); gl.uniform4f(u.uCloud, A.cover, R + cloudH(A), now / 1000 * K.drift / R, 5 * K.scale / R); gl.uniform2f(u.uWx, A.fall === 1 ? 1 : 0, A.fall === 2 ? 1 : 0);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.gn); gl.uniform1i(u.uGN, 4); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, G.gt); gl.uniform1i(u.uGT, 0); gl.uniform1f(u.uTexOn, G.texOn && agl < 2500 ? 1 : 0); gl.uniform1f(u.uPR, R); gl.uniform1f(u.uTreeR, FL.on ? FL.range : FAR_R); gl.uniform3fv(u.uGeoA, geoAxes()[0]); gl.uniform3fv(u.uGeoB, geoAxes()[1]); gl.uniform4f(u.uDbg, GD.view, GD.off, GD.quality, 0); gl.uniform3fv(u['uGAvg[0]'] || u.uGAvg, G.gavg); gl.uniform4fv(u['uGM[0]'] || u.uGM, G.gm);
    // Tiles with water near the eye are drawn twice: the ground under the water now, the water over it once all that stands
    // in it is drawn. Further off (and dry), once: the water's surface, with what is under it worked out in the same pass.
    gl.uniform3fv(u.uSunT, K.sun); gl.uniform3fv(u.uFogT, K.fogT); setHalo(u, A); const WK = WL; gl.uniform1f(u.uUnder, WK ? 1 : 0); if (WK) { gl.uniform3fv(u.uWExt, WK.ext); gl.uniform3fv(u.uWCol, WK.col); }
    const wetLater = [], tileDraw = (t, part) => { const c = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]]; if (cull(c, t.radius)) return false; gl.uniform3fv(u.uOff, c); gl.uniform3fv(u.uTexOff, t.tex); gl.uniform1f(u.uSink, t.skirt || 0); { const e = PL.tileEdge(world.R, t.L) * LOD.k; gl.uniform2f(u.uMorph, t.L > 2 ? e * 1.3 : 1e9, t.L > 2 ? e * 1.8 : 2e9); } gl.bindVertexArray(t.vao);
      if (GD.view === 4) gl.uniform4f(u.uDbg, GD.view, GD.off, GD.quality, t.L); gl.uniform1i(u.uRdN, t.road ? t.road.length / 8 : 0); if (t.road) gl.uniform4fv(u['uRd[0]'] || u.uRd, t.road);
      if (!part) gl.drawElements(gl.TRIANGLES, G.nIdx, gl.UNSIGNED_SHORT, 0); else for (let j = part[1]; j < part[1] + part[2]; j++) gl.drawElements(gl.TRIANGLES, part[2] * 6, gl.UNSIGNED_SHORT, ((j + 1) * (TILE_N + 2) + part[0] + 1) * 12); return true; }; // a part: a piece of a coarser tile, row by row of its cells
    const twoPass = (t, c) => t.water && (WK || len(c) - t.radius < WATER_NEAR);
    let nt = 0; for (const t of draw) { t.used = frame; const c = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]], two = twoPass(t, c); gl.uniform1f(u.uPass, two ? 1 : 0); if (tileDraw(t)) { nt++; if (two) wetLater.push([t, null]); } }
    for (const [t, i0, j0, sN] of parts) { t.used = frame; const c = [t.center[0] - cam.pos[0], t.center[1] - cam.pos[1], t.center[2] - cam.pos[2]], two = twoPass(t, c); gl.uniform1f(u.uPass, two ? 1 : 0); if (tileDraw(t, [i0, j0, sN])) { nt++; if (two) wetLater.push([t, [i0, j0, sN]]); } }
    const sunCol = sunColAt([B.u[0] * (R + ground + 2), B.u[1] * (R + ground + 2), B.u[2] * (R + ground + 2)], sd, A).map((v, i) => v * K.sun[i]), H = WL || tintHaze(hazeFor(A, sd, B), K.fogT); let np = 0, nr = 0;
    if (veg.length && !bare) {
      u = G.tree.u; gl.useProgram(G.tree.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uSunCol, sunCol); gl.uniform3fv(u.uUpDir, B.u); setWx(u, A, H, now); const nearOn = agl <= 500;
      for (const c of veg) { const o = [c.center[0] - cam.pos[0], c.center[1] - cam.pos[1], c.center[2] - cam.pos[2]]; if (!c.count || cull(o, c.radius)) continue; gl.uniform3fv(u.uOff, o);
        if (c.far) { gl.uniform1f(u.uVegR, FAR_R + agl * 0.6); gl.uniform1f(u.uNear, nearOn ? VEG_R * 0.94 : 0); } else { gl.uniform1f(u.uVegR, VEG_R); gl.uniform1f(u.uNear, real ? DETAIL : 0); } gl.uniformMatrix3fv(u.uB, false, c.basis);
        for (let k = 0; k < c.m.length; k++) { const m = c.m[k]; if (!m) continue; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.mesh[k].n, m.n); np += m.n; } }
    }
    if (by) {
      u = G.plant.u; gl.useProgram(G.plant.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uSunCol, sunCol); gl.uniform3fv(u.uUpDir, B.u); gl.uniform1f(u.uTime, now / 1000 % 1000); setWx(u, A, H, now);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.atlas); gl.uniform1i(u.uAtlas, 1); gl.uniform1f(u.uDry, 1); gl.uniform4f(u.uDbg, 0, 0, 0, 0);
      for (const [key, l] of by) { const P = protoUse(key); if (!P || !P.ready) continue; const M = P.mat;
        gl.uniform3fv(u.uLeafA, M.leafA); gl.uniform3fv(u.uLeafB, M.leafB); gl.uniform3fv(u.uBark, M.bark); gl.uniform3fv(u.uDead, M.dead); gl.uniform3fv(u.uAvg, M.avg); gl.uniform4fv(u.uProj, M.proj); gl.uniform4fv(u.uRecolor, M.recolor); gl.uniform1f(u.uProjScale, M.projScale); barkUse(u, M); gl.uniform3fv(u.uWind, M.wind);
        if (P.cover) gl.uniform2f(u.uFade, COVER_R * 0.78, COVER_R); else gl.uniform2f(u.uFade, DETAIL * 0.86, DETAIL);
        for (let i = 0; i < l.length; i += 4) { const g = l[i], c = l[i + 1], mesh = P.lods[Math.min(l[i + 3], P.lods.length - 1)]; gl.uniform3fv(u.uOff, l[i + 2]); gl.uniformMatrix3fv(u.uB, false, c.basis);
          gl.bindVertexArray(mesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.buf); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 28, 16); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 28, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, g.n); nr += g.n; } }
      gl.activeTexture(gl.TEXTURE0);
    }
    if (figM) figDraw(figM, VP, B, sd, sunCol, now, A, H, dt);
    if (bridges.length) solidsDraw(bridges, VP, B, cull, sd, sunCol, now, A, H);
    thingsDraw(VP, B, cull, sd, sunCol, now, A, H);
    if (DRV.car && !(cam.mode === 'drive' && DRV.view === 'cab' && !anim)) driveDraw(VP, B, cull, sd, sunCol, now, A, H);
    if (STN.on && !(GD.off & 256)) stoneDraw(VP, B, cull, sd, sunCol, now, A, H);
    if (GEO.on) geoDraw(VP, B, cull, sd, sunCol, now, A, H);
    if (!bare) grassDraw(VP, B, cull, sd, sunCol, now, A, H);
    if (FL.on && !bare) forestDraw(VP, B, cull, sd, sunCol, now, A, H);
    // The picture so far (colour and depth), copied out of the many-sampled target it is drawn in: what the water reflects,
    // and what the far trees' shadows are laid on. Once a frame, and only with the picture passes on (Filmic light).
    let copied = 0; const copyScene = () => { if (copied) return copied > 0; if (!(post && PO.active && PO.res && !WL)) { copied = -1; return false; } const pw = PO.w, ph = PO.h; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, PO.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, PO.res.fbo); gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, PO.ms.fbo); copied = 1; return true; };
    if (wetLater.length) { // the water over the ground drawn first, and over what stands in it
      // What the water reflects: the picture so far (colour and depth), copied out of the many-sampled target it is drawn in.
      // Only with the picture passes on (Filmic light); without them the water reflects the sky alone, as before.
      const mirror = copyScene() && !(GD.off & 1024);
      if (0) { const pw = PO.w, ph = PO.h; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, PO.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, PO.res.fbo); gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, PO.ms.fbo); }
      u = G.ter.u; gl.useProgram(G.ter.p); gl.uniform1f(u.uPass, 2); gl.uniform1f(u.uTime, now / 1000 % 1000);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, mirror ? PO.res.tex : G.blank); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mirror ? PO.res.depth : G.blank); gl.activeTexture(gl.TEXTURE0); gl.uniform4f(u.uScnP, Pm[10], Pm[14], mirror ? 1 : 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      for (const [t, part] of wetLater) tileDraw(t, part); gl.disable(gl.BLEND); gl.depthMask(true);
      if (mirror) { gl.uniform4f(u.uScnP, 0, 0, 0, 0); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, G.blank); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, G.blank); gl.activeTexture(gl.TEXTURE0); } }
    // THE FAR TREES' SHADOWS. The sun's shadow map reaches 140 m; beyond it a tree stood on the ground with no shadow. Each
    // simple tree is drawn once more, laid flat on the ground at its foot along the sun (TREE_VS's uShd), darkening what
    // is there: the ground, and the water (it is drawn after the water). Gone at night and under heavy cloud.
    if (veg.length && !bare && !WL && !(GD.off & 2048)) { const shk = sstep(0.03, 0.14, dot(sd, B.u)) * (1 - A.cover * 0.6);
      if (shk > 0.02 && copyScene()) { u = G.treeSh.u; gl.useProgram(G.treeSh.p); const from = SH.P[0] > 0 ? SH.range * 0.72 : 0, nearOn = agl <= 500;
        gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, cam.pos); gl.uniform3fv(u.uSunDir, sd); gl.uniform3fv(u.uUpDir, B.u); gl.uniform3f(u.uShd, 1, from, from + 30); gl.uniform1f(u.uShK, shk);
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, PO.res.depth); gl.uniform1i(u.uScnD, 7); gl.activeTexture(gl.TEXTURE0); gl.uniform4f(u.uScnP, Pm[10], Pm[14], 1, 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); gl.depthFunc(gl.LESS); gl.depthMask(true);
        for (const c of veg) { const o = [c.center[0] - cam.pos[0], c.center[1] - cam.pos[1], c.center[2] - cam.pos[2]]; if (!c.count || len(o) > 1400 + c.radius || cull(o, c.radius + 40)) continue; gl.uniform3fv(u.uOff, o);
          if (c.far) { gl.uniform1f(u.uVegR, FAR_R + agl * 0.6); gl.uniform1f(u.uNear, nearOn ? VEG_R * 0.94 : 0); } else { gl.uniform1f(u.uVegR, VEG_R); gl.uniform1f(u.uNear, real ? DETAIL : 0); } gl.uniformMatrix3fv(u.uB, false, c.basis);
          for (let k = 0; k < c.m.length; k++) { const m = c.m[k]; if (!m) continue; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.mesh[k].n, m.n); } }
        gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, G.blank); gl.activeTexture(gl.TEXTURE0); } }
    if ((A.cover > 0 || K.cirrus * orbitClouds(A.Hr) > 0) && !WL) { // the clouds, over everything solid: seen through where they are thin. The shell furthest from the eye first.
      const alt = len(cam.pos) - R, inside = alt < cloudH(A), Hc = inside ? hazeFor(A, sd, B, cloudH(A)) : { ext: [0, 0, 0], col: [0, 0, 0] }; u = G.cld.u; gl.useProgram(G.cld.p); gl.uniform3fv(u.uCldT, K.cld); gl.uniform3fv(u.uCldShade, K.shade); gl.uniform2f(u.uProfile, K.towers, K.cirrus * orbitClouds(A.Hr)); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uSunDir, sd); gl.uniform1f(u.uInside, inside ? 1 : 0); gl.uniform1f(u.uCldD, cloudDeep(A)); setWx(u, A, Hc, now);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(G.cldVao);
      const lay = K.cirrus > 0 ? [1.6] : []; if (A.cover > 0) for (let i = 0; i < CLOUD_LAYERS; i++) lay.push(i / (CLOUD_LAYERS - 1)); lay.sort((a, b) => Math.abs(cloudH(A) + cloudDeep(A) * b - alt) - Math.abs(cloudH(A) + cloudDeep(A) * a - alt));
      for (const l of lay) { gl.uniform1f(u.uShell, R + cloudH(A) + cloudDeep(A) * l); gl.uniform1f(u.uLay, l); gl.drawElements(gl.TRIANGLES, G.cldN, gl.UNSIGNED_SHORT, 0); }
      gl.disable(gl.BLEND); gl.depthMask(true); }
    if (A.fall && !WL && len(cam.pos) - R < cloudH(A)) { // rain or snow, under the cloud
      const dx = -dot(B.u, B.r), dy = -dot(B.u, B.cu), dl = Math.hypot(dx, dy); u = G.fall.u; gl.useProgram(G.fall.p); gl.uniform4f(u.uFall, dl > 0.05 ? dx / dl : 0, dl > 0.05 ? dy / dl : -1, clamp(dl * 1.6, 0, 1), now / 1000 % 1000); gl.uniform3f(u.uKind, A.fall, A.fall === 1 ? 0.5 : 0.8, w / h);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); }
    if (now - spotAt > 220) { spotAt = now; describeSpot(); readout(sd); if (!marker && !$p('gvGo').hidden) globeUnpin(); }
    if(frame%8===0)flightRead();
    trackLook(now); miniFrame(now); trackGlobe();
    if (foot && spot || hover) { u = G.line.u; gl.useProgram(G.line.p); gl.uniformMatrix4fv(u.uVP, false, VP);
      if (foot && spot) { gl.uniform3f(u.uOff, foot.center[0] - cam.pos[0], foot.center[1] - cam.pos[1], foot.center[2] - cam.pos[2]); gl.bindVertexArray(G.lineVao); gl.uniform4f(u.uCol, 0.79, 0.93, 0.62, 1); gl.drawArrays(gl.LINE_LOOP, 0, foot.n); if (marker) gl.drawArrays(gl.LINES, foot.n, 2); }
      const rc = ring(); if (rc) { gl.uniform3f(u.uOff, rc[0] - cam.pos[0], rc[1] - cam.pos[1], rc[2] - cam.pos[2]); gl.bindVertexArray(G.ringVao); gl.uniform4f(u.uCol, 1, 0.86, 0.45, 1); gl.drawArrays(gl.LINE_LOOP, 0, 64); } }
    gl.bindVertexArray(null); if (post) postEnd(Pm, agl < 400 && !anim, ONE, K.exposure);
    // Forget what has not been looked at for a while.
    if (frame % 90 === 0) { if (tiles.size > 650) for (const [k, t] of tiles) if (t.L > 0 && frame - t.used > 200) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.vbo); tiles.delete(k); } for (const [k, c] of chunks) if (frame - c.used > 240) { dropChunk(c); chunks.delete(k); } }
    if (window.OzoneBench) { const I = STRM.info; I.scale = cv.width / Math.max(1, cv.clientWidth); I.width = cv.width; I.height = cv.height; I.tiles = nt; I.chunks = chunks.size; I.queued = queue.length + vqueue.length; I.cpuMs = performance.now() - c0;
      I.gpuMB = (tiles.size * STRM.tileBytes + (FL.on && FL.s.bytes || 0)) / 1048576 /* the ground's tiles and the forest's instances: what is known */; OzoneBench.frame('planet', rawDt, I); }
    if (bench) { gl.finish(); bench.dt.push(rawDt); bench.cpu.push(performance.now() - c0); const S = FL.s, pk = bench.peak, mx = (k, v) => { if (!(pk[k] >= v)) pk[k] = v; }; mx('tiles', nt); mx('simplePlants', np); if (FL.on && S.inst) { mx('candidates', S.candidates); mx('survivors', S.survivors); mx('full', S.inst[0]); mx('light', S.inst[1]); mx('pictures', S.inst[2]); mx('draws', S.draws); mx('bytes', S.bytes); mx('cells', S.ready); mx('overCells', S.overCells); mx('overTrees', S.overInst); mx('overQueue', S.overQueue); } }
    stats = { shadow: SH.P[0], things: stats.things || 0, thingLods: stats.thingLods || [], stones: stats.stones || 0, geology: stats.geology || 0, geologyMade: GEO.assets.size, geologyWaiting: GEO.q.length, figure: FG.id, figureReady: !!FG.models[FG.id], grass: stats.grass || 0, grassRing: stats.grassRing, grassWait: stats.grassWait, forest: FL.on ? { ...FL.s } : null, tiles: nt, kept: tiles.size, waiting: queue.length, plants: np, real: nr, grown, kinds: protos.size, chunks: chunks.size, agl, mode: cam.mode, tool, edits: world.edits.length, photos: G.texOn };
  }
  function readout(sd) {
    const u = unit(cam.pos), ll = PL.latLon(u), id = world.biome(u[0], u[1], u[2], world.elev(u[0], u[1], u[2], 2), 0), sl = PL.latLon(sd)[1], hr = ((12 + (ll[1] - sl) / 15) % 24 + 24) % 24;
    $p('gvRead').textContent = `${where(ll[0], ll[1])} · ${wetEye ? 'under the ' + ['', 'sea', 'lake', 'river'][wetEye.kind] + ', ' + (wetEye.depth < 10 ? wetEye.depth.toFixed(1) : Math.round(wetEye.depth)) + ' m down' : swim ? 'swimming' : agl < 3 ? 'on the ground' : km(agl) + ' up'} · over ${PL.BIOMES[id].name.toLowerCase()}${ground > 0 ? ' at ' + Math.round(ground) + ' m' : ''} · local time ${String(Math.floor(hr)).padStart(2, '0')}:${String(Math.floor(hr % 1 * 60)).padStart(2, '0')}` + (stats.waiting ? ' · drawing…' : '');
    hudFeed(ll, id, hr);
  }

  /* ------------------------------------------------------------------------------------------------ open and close */
  function ensure() {
    if (el) return; el = document.createElement('div'); el.id = 'planetView'; el.className = 'planet-view'; el.hidden = true; el.innerHTML = HTML; document.body.appendChild(el); initGL(); bind();
  }
  /** Show the planet of settings p. `at`: { lat, lon, size } to arrive over a spot (a landed square gone back to). */
  function open(p, nm, at) {
    ensure(); p = PL.normalize(p); const ground = (q) => JSON.stringify({ ...q, open: 0, dens: 1, cover: 0 }), same = world && ground(world.p) === ground(p); // the land cover alone changed: the planet stays, what grows is drawn again
    if (same && (world.p.open !== p.open || world.p.dens !== p.dens || world.p.cover !== p.cover)) { world.setCover(p); redraw(); forestWorld(); } coverOut(); if (!same) { dropAll(); world = PL.make(p, loadEdits(p)); envWorld(); DRV.car = null; DRV.spawn = null; if (cam.mode === 'drive') cam.mode = 'orbit'; bridgesBuild(); forestRedo(); waterAsk(); }
    thingsLoad(); syncTools(); coverOut(); trackLoad(); MINI.job = null; globeUnpin(); wname = nm || PL.nameFor(p); const R = world.R; $p('gvName').textContent = wname.toUpperCase(); $p('gvSub').textContent = `A GENERATED PLANET · RADIUS ${km(R).toUpperCase()} · SEED ${p.seed}`;
    const sizes = sizesFor(R); if (at && at.size && !sizes.includes(at.size)) sizes.push(at.size); if (!sizes.includes(landSize)) landSize = sizes.includes(1000) ? 1000 : sizes[sizes.length - 1];
    if (at && at.size) landSize = at.size; $p('gvSize').innerHTML = sizes.sort((a, b) => a - b).map((s) => `<option value="${s}">${km(s)} × ${km(s)}</option>`).join(''); $p('gvSize').value = String(landSize);
    flightReset(); resetRoad();
    if (at) { const u = PL.dirOf(at.lat, at.lon), rho = R + elevAt(u) + Math.max(at.size * 2.2, 300); cam.pos = [u[0] * rho, u[1] * rho, u[2] * rho]; cam.h = PL.frame(u).n; cam.pitch = -PI / 2; cam.mode = 'orbit'; marker = u; sunLon = ((at.lon - 30) % 360 + 360) % 360; }
    else if (!same) {
      // Arrive over land, on the day side, with the sun off to one side so the relief shows.
      let best = PL.dirOf(20, 30), bs = -1; for (let i = 0; i < 60; i++) { const y = 0.7 - 1.4 * (i + 0.5) / 60, r = Math.sqrt(1 - y * y), a = i * 2.399963, u = [r * Math.cos(a), y, r * Math.sin(a)], e = world.elev(u[0], u[1], u[2], R / 30), s = e > 0 ? 1 + Math.min(e / world.peak, 0.5) - Math.abs(y) : 0; if (s > bs) { bs = s; best = u; } }
      const rho = R * 3.1; cam.pos = [best[0] * rho, best[1] * rho, best[2] * rho]; cam.h = PL.frame(best).n; cam.pitch = -PI / 2; cam.mode = 'orbit'; marker = null; sunLon = ((PL.latLon(best)[1] - 38) % 360 + 360) % 360;
    }
    if (!at && !same && BMK) { let q = null; try { q = BMK.last(placeKey()); } catch (e) { /* none kept */ } if (q && poseSet(q)) sunLon = ((q.lon - 38) % 360 + 360) % 360; } HUDS.u = null; if (hud) hud.sync(); // a planet opened again: where it was left
    anim = null; keys.clear(); spotAt = 0; footKey = ''; $p('gvSun').value = String(Math.round(sunLon)); if (typeof setRangeBackground === 'function') setRangeBackground($p('gvSun')); say('');
    el.hidden = false; active = true; document.body.classList.add('planet-open'); window.dispatchEvent(new Event('ozone-env')); miniSync(); syncModes(); resize(); settle(); growAll();
    { const b = $p('gvBrush'); brushR = clamp(brushR, 3, brushMax()); b.value = String(brushTo(brushR)); if (typeof setRangeBackground === 'function') setRangeBackground(b); stroke = null; hover = null; syncTools(); }
    // The first picture whole: the tiles it needs are made before it is shown (a fraction of a second).
    { const t0 = performance.now(); for (let f = 0; f < 6; f++) makeTile(f, 0, 0, 0); const want = PL.lodTiles(world, cam.pos, { n: TILE_N, agl, minLevel: 2, k: 1.9 }); for (const w of want) { if (performance.now() - t0 > 700) break; makeTile(w[0], w[1], w[2], w[3]); } }
    last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(render); cv.focus({ preventScroll: true });
  }
  function hide() { if (!el) return; placeSave(); if (document.pointerLockElement === cv && document.exitPointerLock) document.exitPointerLock(); if (hud) hud.close(); if (MAP.open) mapClose(); trackSave(); active = false; flightReset(); resetRoad(); STICK.x=STICK.y=0;STICK.id=null; el.hidden = true; document.body.classList.remove('planet-open'); cancelAnimationFrame(raf); keys.clear(); window.dispatchEvent(new Event('ozone-env')); }

  /* The engine's own button back to the planet, shown while the terrain is a square cut from one. */
  function syncButton() { const b = $p('planetButton'); if (!b) return; let on = false; try { on = typeof S !== 'undefined' && !!(S.proc && S.proc.planet); } catch (e) { /* engine not up */ } b.hidden = !on; }
  if ($p('planetButton')) { $p('planetButton').addEventListener('click', () => { let pl = null; try { pl = S.proc && S.proc.planet; } catch (e) { /* none */ } if (!pl) return; pick = PL.normalize(pl.p); const a = ML().areas.read().find((x) => x.kind === 'planet' && x.id === ML().areas.active()); name = (a && a.pname) || ''; try { open(pick, planetName(), { lat: pl.lat, lon: pl.lon, size: Math.round(S.width) }); } catch (e) { console.error(e); TE().showToast('The planet could not be drawn: ' + (e.message || e)); } }); setInterval(syncButton, 1500); }

  /** An area of the list picked: its planet in the pane; opened (landed again) if asked. */
  async function select(a, openIt) {
    if (box.hidden && ML().open) await ML().open(); UI().show('planet'); pick = PL.normalize(a.planet); name = a.pname || ''; sync();
    status(openIt ? '' : `“${a.name}” — a square of this planet. Open it, or explore the planet to land somewhere else.`); if (openIt) return land(a.planet, a.lat, a.lon, a.size, a.pname, a);
  }
  /** A project whose area is no longer listed: its terrain's source id still says where on which planet it was cut. */
  function openSource(source, size, nm) {
    const q = PL.parseSource(source); if (!q) return false;
    (async () => { if (ML().open) await ML().open(); UI().show('planet'); pick = q.p; name = ''; sync(); ML().areas.active(null); const a = ML().areas.read().find((x) => x.kind === 'planet' && PL.sourceId(x.planet, x.lat, x.lon) === source && x.size === Math.round(size)); await land(q.p, q.lat, q.lon, Math.round(size), a ? a.pname : '', a || (nm ? { name: nm } : null)); })(); return true;
  }
  if (lsGet('ozone.startSource') === 'planet') UI().show('planet');
  window.OzonePlanetUI = { select, openSource, explore, land, set: (o, nm) => { if (nm != null) name = nm; set(o); }, state: () => ({ ...pick }) };
  window.OzonePlanetView = { get active() { return active; }, open, hide, /** Let go of what the globe holds on the graphics card (tiles, plants, grass, stones) while it is not shown; it is made again, as needed, when the planet is opened. */ release: () => { if (el && !active && world) { try { dropAll(); } catch (e) { console.warn('[planet] release', e); } } }, setMode, stats: () => ({ ...stats }), /** Go to (lat, lon), arriving as 'orbit', 'fly', 'walk' or 'drive' (the way you travel now, by default), as the map's GO does. */ travel: (lat, lon, as) => travel(PL.dirOf(lat, lon), as || cam.mode), /** Open (or, with false, close) the map. */ map: (on) => (on === false ? mapClose() : mapOpen()), /** The track log of this planet: its lengths by way of travel (m) and its points, or null. */ track: () => (TRK.T && world ? PT.stats(TRK.T, world.R) : null), /** Mark a spot on the globe as a tap does (the pin and its GO bar). */ pin: (lat, lon) => globePin(PL.dirOf(lat, lon)), /** The stones laid round the eye (STONES): up to n of them, nearest tiles first, as { lat, lon, size (m), kind }. */ stones: (n) => { const out = []; for (const t of STN.tiles.values()) for (let i = 0; i < t.hits.length && out.length < (n || 50); i += 6) { const ll = PL.latLon(unit([t.hits[i], t.hits[i + 1], t.hits[i + 2]])); out.push({ lat: ll[0], lon: ll[1], size: t.hits[i + 4], kind: t.hits[i + 5] }); } return out; }, /** The rock formations made round the eye (planetgeology.js): up to n, as { lat, lon, radius (m), preset, province }. */ geology: (n) => [...GEO.assets.values()].slice(0, n || 50).map((a) => { const ll = PL.latLon(unit(a.center)); return { lat: ll[0], lon: ll[1], radius: a.radius, preset: a.preset, province: a.prov, center: a.center }; }), /** The environment (experimental, planetenv.js): set({ layer, struct, hybrid }), the attributes at (lat, lon), the state and the diagnostic's cost. */ env: { set: (o) => envSet(o), at: (lat, lon) => (world && world.env ? world.env.sample(PL.dirOf(lat, lon)) : null), get state() { return { layer: ENV.layer, struct: envFlag('struct'), hybrid: envFlag('hybrid'), incise: envFlag('incise'), evolve: envFlag('evolve'), biome: envFlag('biome'), evolution: world && world.evolution ? world.evolution.data.ledger : null, lakes: world && world.hydro && world.hydro.lakeLedger ? { inM3: world.hydro.lakeLedger.inM3, heldM3: world.hydro.lakeLedger.heldM3, exportM3: world.hydro.lakeLedger.exportM3 } : null, routing: world && world.hydro ? world.hydro.routing : null, fields: !!(world && world.hydro && world.hydro.field), tintMs: ENV.n ? ENV.ms / ENV.n : 0, tinted: ENV.n, worker: { kept: HY.kept === HY.gen && HY.kept >= 0, asked: ENV.asked, answered: ENV.answered, hits: ENV.hits, ms: ENV.answered ? ENV.wms / ENV.answered : 0, cached: ENV.cache.size } }; } }, cam, flyTo: (lat, lon, alt, pitch, mode) => { const u = PL.dirOf(lat, lon); flyTo(u, alt, pitch == null ? -PI / 2 : pitch, mode || 'orbit', 0.01); },
    /** Finish what is being made, at once (for tests and pictures). */
    finish() { if (!world) return; if (anim) { stepAnim(anim.dur * 2); } settle(); const B = basis(); chooseTiles(B, () => false); for (const q of queue.splice(0)) makeTile(q[0], q[1], q[2], q[3]); chooseChunks(); for (const q of vqueue.splice(0)) chunks.set(q[5], makeChunk(q[0], q[1], q[2], q[3], q[6], q[7])); },
    set sun(v) { sunLon = v; }, /** The ground's quality and developer's views: { view, off, quality } (see GD). */ get ground() { return { ...GD }; }, set ground(o) { Object.assign(GD, o || {}); }, set atmosphere(id) { atmSet(id, true); }, get atmosphere() { return atmKey; }, route, set figure(id) { figSet(id); }, set figureView(v) { FG.near = v === 'near'; if ($p('gvFigView')) $p('gvFigView').value = FG.near ? 'near' : 'far'; }, get figure() { return FG.id; }, set weather(k) { if (WEATHER[k]) { wxKey = k; if ($p('gvWeather')) $p('gvWeather').value = k; } }, get weather() { return wxKey; }, _gl: () => G, forest: { set: forestSet, get on() { return FL.on; }, set debug(v) { FL.debug = v | 0; forestHud(); }, get preset() { return FL.preset; }, set range(v) { FL.range = clamp(Number(v) || FCAP.range, 200, 20000); }, stats: () => ({ ...FL.s, totals: { ...FL.tot }, cells: FL.cells.size, worker: !!FL.worker }), sums: () => { const o = {}; for (const [k, c] of FL.cells) if (!c.wait) o[k] = [c.sum, c.survivors]; return o; } }, setTool, undo() { if (world) undo(); }, get grown() { return grown; }, edits: () => (world ? world.edits.length : 0),
    /** The planet's structures (structures.js): stand one at a place (the turbine, by default), list them, take the last away. */
    things: { place: (lat, lon, id, scale) => thingPlace(PL.dirOf(lat, lon), id, scale), list: () => THG.list.map((t) => { const ll = PL.latLon(t.d); return { id: t.id, lat: ll[0], lon: ll[1], bearing: t.bearing, scale: t.scale, lod: t.lod }; }), undo: thingUndo },
    /** One stroke of the current tool at a place (for tests): brush radius r metres, biome b. */
    stroke(lat, lon, r, b) { if (r) brushR = r; if (b) brushB = b; const d = PL.dirOf(lat, lon); stroke = { g: world.edits.reduce((m, q) => Math.max(m, q.g || 0), 0) + 1, last: d, level: tool === 'level' ? world.elev(d[0], d[1], d[2], 1) : null }; const ok = stamp(d); stroke = null; saveEdits(); return ok; }, mark(lat, lon) { marker = PL.dirOf(lat, lon); spotAt = 0; } };
})();
