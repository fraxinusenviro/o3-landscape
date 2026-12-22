/* OZONE — performance: the balance between how the picture looks and how fast it is drawn (classic script after post.js;
 * shares the explorer's globals: gl, canvas, S, POST, $).
 *
 * Where the time goes, roughly in order: the number of pixels drawn (the canvas at the screen's own pixel ratio, up to 2, each
 * drawn four times over for antialiasing into a half-float target), the plants within detail distance (every tree and fern near
 * you is drawn at its finest model), the shadow maps that follow you, and ambient occlusion. Each is a control here:
 *
 *   QUALITY        presets that set all of the below at once — Battery saver, Balanced, Quality (the earlier behaviour), Ultra
 *   RESOLUTION     the share of the screen's pixels the scene is drawn at (the browser scales it up). The largest saving
 *   ADAPTIVE       holds a frame rate by lowering the resolution when frames take too long and raising it again when they do
 *                  not, in steps, no more than one every second and a half (a change makes the render targets again)
 *   FRAME CAP      the display's rate, 60 or 30 frames a second: a cap saves power and heat and steadies the motion
 *   POWER SAVING   when nothing has moved for 2.5 s the scene is drawn at 30 frames a second; any input brings it back at once
 *   DETAIL         how far out plants keep their finer models (50–150 % of the engine's distances)
 *   ANTIALIASING   2 or 4 samples a pixel (alpha-to-coverage foliage needs at least 2)
 * Ambient occlusion and the following shadow maps are the Rendering and Shadows switches themselves; a preset sets them too.
 *
 * Also: uniform locations are looked up once per program and kept (the renderer asks for them by name every frame).
 * Settings are kept in this browser (ozone.perf). */
const PERF = (() => {
  const KEY = 'ozone.perf', coarse = matchMedia('(pointer:coarse)').matches;
  const PRESETS = {
    battery: { label: 'Battery saver', scale: 0.65, adaptive: true, target: 30, cap: 30, idle: true, lod: 0.6, msaa: 2, ao: false, cascades: false, pxCap: 1.5 },
    tablet: { label: 'Tablet', scale: 0.87, adaptive: true, target: 45, cap: 0, idle: true, lod: 0.75, msaa: 4, ao: false, cascades: true, pxCap: 1.5 }, // the City Explorer's resolution on the same screen, its close shadows, and no 30-frame cap
    balanced: { label: 'Balanced', scale: 1, adaptive: true, target: 50, cap: 0, idle: true, lod: 0.85, msaa: 4, ao: true, cascades: true, pxCap: 2 },
    quality: { label: 'Quality', scale: 1, adaptive: false, target: 60, cap: 0, idle: false, lod: 1, msaa: 4, ao: true, cascades: true, pxCap: 2 },
    ultra: { label: 'Ultra', scale: 1, adaptive: false, target: 60, cap: 0, idle: false, lod: 1.35, msaa: 8, ao: true, cascades: true, pxCap: 3 },
  };
  // A touch screen the size of a tablet starts on Tablet, a phone on Battery saver. (Until 2.3 both started on Battery saver, which
  // drew the Studio at 65 % with no close shadows: a tablet that has only ever had that is moved over, once.)
  const big = coarse && typeof screen !== 'undefined' && Math.min(screen.width, screen.height) >= 700, FIRST = big ? 'tablet' : coarse ? 'battery' : 'balanced';
  const cfg = Object.assign({ preset: FIRST }, PRESETS[FIRST]);
  let fresh = true; try { const k = JSON.parse(localStorage.getItem(KEY) || 'null'); if (k && typeof k === 'object') { fresh = false; for (const n in cfg) if (typeof k[n] === typeof cfg[n]) cfg[n] = k[n]; } } catch (e) { /* no storage */ }
  if (big && cfg.preset === 'battery') try { if (!localStorage.getItem(KEY + '.tablet')) { Object.assign(cfg, PRESETS.tablet, { preset: 'tablet' }); localStorage.setItem(KEY + '.tablet', '1'); delete cfg.label; localStorage.setItem(KEY, JSON.stringify(cfg)); } } catch (e) { /* no storage */ }
  delete cfg.label;
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* no storage */ } };
  const P = { cfg, PRESETS, adapt: 1, lodBias: cfg.lod, lastDraw: 0, lastInput: performance.now(), frames: [], cpu: [], fps: 0, ms: 0, lastChange: 0, ceiling: 1, ceilingUntil: 0, probe: null, idleNow: false };

  /* ------------------------------------------------------------------ uniform locations, looked up once */
  { const cache = new WeakMap(), get = gl.getUniformLocation.bind(gl), link = gl.linkProgram.bind(gl);
    gl.getUniformLocation = (p, name) => { if (!p) return get(p, name); let m = cache.get(p); if (!m) { m = new Map(); cache.set(p, m); } if (m.has(name)) return m.get(name); const l = get(p, name); m.set(name, l); return l; };
    gl.linkProgram = (p) => { cache.delete(p); return link(p); }; }

  /* ------------------------------------------------------------------ the pixels */
  const MIN_ADAPT = 0.5;
  P.pixelRatio = () => Math.max(0.35, Math.min(window.devicePixelRatio || 1, cfg.pxCap) * cfg.scale * (cfg.adaptive ? P.adapt : 1));

  /* ------------------------------------------------------------------ frame pacing */
  const moved = (() => { let last = ''; return () => { const c = S.camera, k = [c.x, c.y, c.z, c.yaw, c.pitch].map((v) => (+v || 0).toFixed(3)).join() + (S.mode === 'drive' && typeof DRIVE !== 'undefined' ? '|' + (+DRIVE.vf || 0).toFixed(2) : '') + '|' + S.keys.size + '|' + (S.tour && S.tour.playing ? 1 : 0); const m = k !== last; last = k; return m; }; })();
  P.skip = (t) => {
    let interval = cfg.cap > 0 ? 1000 / cfg.cap : 0;
    if (cfg.idle) { if (moved()) P.lastInput = performance.now(); P.idleNow = performance.now() - P.lastInput > 2500; if (P.idleNow) interval = Math.max(interval, 1000 / 30); } else P.idleNow = false;
    if (interval && P.lastDraw && t - P.lastDraw < interval - 2.5) return true;
    return false;
  };
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) window.addEventListener(ev, () => { P.lastInput = performance.now(); }, { passive: true, capture: true });

  /* ------------------------------------------------------------------ measuring, and the adaptive resolution */
  // The governor is the shared one (quality.js: the same policy governs Island Travel and Planet); without that file, adapt() below.
  let GOV = null; const gov = () => GOV || (window.OzoneQuality ? (GOV = OzoneQuality.adopt('studio', OzoneQuality.governor({ min: MIN_ADAPT, target: cfg.target }))) : null);
  P.frame = (t, cpuMs) => {
    const interval = P.lastDraw ? t - P.lastDraw : 0;
    if (P.lastDraw) P.frames.push(t - P.lastDraw); P.cpu.push(cpuMs); P.lastDraw = t;
    if (P.frames.length > 90) P.frames.shift(); if (P.cpu.length > 90) P.cpu.shift();
    const now = performance.now();
    if (now - (P._stat || 0) > 500) { P._stat = now; const f = recent(1000); P.fps = f.length ? 1000 / median(f) : 0; P.ms = P.cpu.length ? P.cpu.reduce((a, b) => a + b, 0) / P.cpu.length : 0; readout(); }
    if (cfg.adaptive && !P.idleNow && !document.hidden) {
      const G = gov(); if (!G) adapt(now);
      else { if (G.scale !== P.adapt) G.force(P.adapt); /* a preset or a setting put it back */ G.target = Math.min(cfg.target, cfg.cap > 0 ? cfg.cap : Infinity); const a = G.sample(interval, now); if (a !== P.adapt) { P.adapt = a; P.lastChange = now; P.frames.length = 0; } }
    }
    if (window.OzoneBench) { BI.scale = P.pixelRatio(); BI.width = canvas.width; BI.height = canvas.height; BI.cpuMs = cpuMs; if (typeof TLOD !== 'undefined' && TLOD.stats) BI.chunks = TLOD.stats.chunks; OzoneBench.frame('studio', interval, BI); } // bench.js
  };
  const BI = { scale: 1, width: 0, height: 0, cpuMs: 0, chunks: 0 };
  const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const recent = (ms) => { const out = []; let acc = 0; for (let i = P.frames.length - 1; i >= 0 && acc < ms; i--) { out.push(P.frames[i]); acc += P.frames[i]; } return out; };
  function adapt(now) {
    if (now - P.lastChange < 1500) return; const f = recent(1200); if (f.length < 8) return;
    const fps = 1000 / median(f), target = Math.min(cfg.target, cfg.cap > 0 ? cfg.cap : Infinity) * 0.97;
    // A raise that took the rate below the target is undone, and the resolution is held under it for 20 s.
    if (P.probe && now - P.probe.t < 3500 && fps < target * 0.93) { P.ceiling = P.probe.from; P.ceilingUntil = now + 20000; set(P.probe.from, now); P.probe = null; return; }
    if (fps < target * 0.9 && P.adapt > MIN_ADAPT) { set(Math.max(MIN_ADAPT, P.adapt - (fps < target * 0.7 ? 0.15 : 0.07)), now); P.probe = null; }
    else if (fps >= target && P.adapt < 1 && now - P.lastChange > 3000) { const lim = now < P.ceilingUntil ? P.ceiling - 0.01 : 1, to = Math.min(lim, P.adapt + 0.05); if (to > P.adapt + 0.005) { P.probe = { t: now, from: P.adapt }; set(to, now); } }
  }
  function set(a, now) { P.adapt = Math.round(a * 100) / 100; P.lastChange = now; P.frames.length = 0; }

  /* ------------------------------------------------------------------ applying a preset or a setting */
  function setInput(id, on) { const e = $(id); if (!e || e.disabled || e.checked === on) return; e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }
  function apply(fromPreset) {
    P.lodBias = cfg.lod; if (typeof updateLOD === 'function') updateLOD(true);
    if (typeof POST !== 'undefined' && POST.setSamples) POST.setSamples(cfg.msaa);
    if (!cfg.adaptive) P.adapt = 1;
    if (fromPreset) { setInput('aoToggle', cfg.ao); setInput('cascadeToggle', cfg.cascades); }
    keep(); sync();
  }
  P.preset = (name) => { const p = PRESETS[name]; if (!p) return; Object.assign(cfg, p, { preset: name }); delete cfg.label; P.adapt = 1; P.ceilingUntil = 0; apply(true); };
  P.set = (k, v) => { cfg[k] = v; cfg.preset = 'custom'; if (k === 'adaptive' || k === 'scale') { P.adapt = 1; P.ceilingUntil = 0; } apply(false); };

  /* ------------------------------------------------------------------ the panel (Atmosphere ▸ Performance) */
  const g = (id) => document.getElementById(id);
  function readout() {
    const el = g('perfReadout'), w = canvas.width, h = canvas.height;
    if (el) el.textContent = `${Math.round(P.fps)} fps · ${P.ms.toFixed(1)} ms of script a frame · drawn at ${w} × ${h} (${Math.round(cfg.scale * (cfg.adaptive ? P.adapt : 1) * 100)}%${cfg.adaptive && P.adapt < 1 ? ', lowered to hold ' + Math.min(cfg.target, cfg.cap || 999) + ' fps' : ''})` + (P.idleNow ? ' · still: 30 fps' : '');
    const f = $('fpsValue'); if (f) f.title = `Frames a second. Drawn at ${w} × ${h}; ${PRESETS[cfg.preset] ? PRESETS[cfg.preset].label : 'Custom'} quality (Atmosphere ▸ Performance)`;
  }
  function sync() {
    const set2 = (id, v) => { const e = g(id); if (!e) return; if (e.type === 'checkbox') e.checked = !!v; else e.value = String(v); };
    set2('perfPreset', PRESETS[cfg.preset] ? cfg.preset : 'custom'); set2('perfScale', Math.round(cfg.scale * 100)); set2('perfAdaptive', cfg.adaptive); set2('perfTarget', cfg.target); set2('perfCap', cfg.cap); set2('perfIdle', cfg.idle); set2('perfLod', Math.round(cfg.lod * 100)); set2('perfMsaa', cfg.msaa);
    if (g('perfScaleValue')) g('perfScaleValue').textContent = Math.round(cfg.scale * 100) + '%'; if (g('perfLodValue')) g('perfLodValue').textContent = Math.round(cfg.lod * 100) + '%';
    if (g('perfTarget')) g('perfTarget').disabled = !cfg.adaptive;
    if (g('perfMsaa') && typeof POST !== 'undefined' && POST.maxSamples) for (const o of g('perfMsaa').options) o.disabled = +o.value > POST.maxSamples;
  }
  function wire() {
    g('perfPreset')?.addEventListener('change', (e) => { if (e.target.value !== 'custom') P.preset(e.target.value); });
    g('perfScale')?.addEventListener('input', (e) => { g('perfScaleValue').textContent = e.target.value + '%'; });
    g('perfScale')?.addEventListener('change', (e) => P.set('scale', +e.target.value / 100));
    g('perfAdaptive')?.addEventListener('change', (e) => P.set('adaptive', e.target.checked));
    g('perfTarget')?.addEventListener('change', (e) => P.set('target', +e.target.value));
    g('perfCap')?.addEventListener('change', (e) => P.set('cap', +e.target.value));
    g('perfIdle')?.addEventListener('change', (e) => P.set('idle', e.target.checked));
    g('perfLod')?.addEventListener('input', (e) => { g('perfLodValue').textContent = e.target.value + '%'; });
    g('perfLod')?.addEventListener('change', (e) => P.set('lod', +e.target.value / 100));
    g('perfMsaa')?.addEventListener('change', (e) => P.set('msaa', +e.target.value));
    apply(fresh); // the first visit: the preset's own shadows and occlusion
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  return P;
})();
window.PERF = PERF;
