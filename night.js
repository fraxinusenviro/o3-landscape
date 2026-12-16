/* OZONE — night: the torch, the moon, and a mute button.
 *
 * TORCH     A cone of warm light from just below the eye, drawn in the picture's last pass (post.js) from the depth of each
 *           pixel, so it reaches the ground, the trees, the grass, the water and placed models alike. It needs high dynamic
 *           range (Sky ▸ Rendering) and casts no shadows of its own. F switches it; the button on the view is always there on
 *           foot, and in the other modes once it is dark enough to want one (or while it is on).
 * MOON      For the Atmosphere Studio's skies: the moon as the sky has it, tonight's real moon, a phase of your choosing, or
 *           none; and how much light it gives (moonlight is the key light at night, so its phase sets how bright the
 *           ground is).
 * NIGHT LIGHT  A soft, even light added to the sky's at night (none by day), up to about a bright moonlit night's, so
 *           the ground and its plants can be seen without the torch (atmosphere.js compute: x.glow).
 * MUTE      A speaker button on the view silences every sound at once and keeps every sound setting as it was.
 *
 * Kept in this browser (ozone.night; the mute in ozone.audio.muted). The first part is a pure core, tested in
 * test/night.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneNight = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SYNODIC = 29.530588853, NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
  const DEF = { torch: false, torchK: 1, range: 45, moon: 'sky', phase: 0.5, moonGain: 1, glow: 0 };
  const MOONS = ['sky', 'tonight', 'set', 'off'];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  /** Settings read back from storage: anything missing or out of range is the default. */
  function normalize(o) {
    const s = Object.assign({}, DEF); if (!o || typeof o !== 'object') return s;
    if (typeof o.torch === 'boolean') s.torch = o.torch;
    if (Number.isFinite(o.torchK)) s.torchK = clamp(o.torchK, 0.2, 2);
    if (Number.isFinite(o.range)) s.range = clamp(o.range, 15, 90);
    if (MOONS.includes(o.moon)) s.moon = o.moon;
    if (Number.isFinite(o.phase)) s.phase = ((o.phase % 1) + 1) % 1;
    if (Number.isFinite(o.moonGain)) s.moonGain = clamp(o.moonGain, 0.25, 3);
    if (Number.isFinite(o.glow)) s.glow = clamp(o.glow, 0, 1);
    return s;
  }
  const phaseOn = (date) => { const d = ((date instanceof Date ? date.getTime() : +date) - NEW_MOON) / 864e5; return (((d / SYNODIC) % 1) + 1) % 1; };
  const lit = (phase) => (1 - Math.cos(2 * Math.PI * phase)) / 2;
  function phaseName(p) { const n = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent']; return n[Math.round(p * 8) % 8] + ' · ' + Math.round(lit(p) * 100) + '% lit'; }
  /** The moon a sky is given: { off, phase, gain }. skyPhase is the sky's own; date is for "tonight". */
  function moonFor(s, skyPhase, date) {
    if (s.moon === 'off') return { off: true, phase: skyPhase, gain: 0, glow: s.glow };
    const phase = s.moon === 'tonight' ? phaseOn(date || new Date()) : s.moon === 'set' ? s.phase : skyPhase;
    return { off: false, phase, gain: s.moonGain, glow: s.glow };
  }
  /** Is it dark enough that a torch is wanted? From the key light's strength (1 at noon). */
  const dark = (power) => power < 0.3;
  /** The scene's light level in linear light (what a surface's colour was multiplied by), from the key light's strength and
   *  the sky's light relative to noon; the torch divides by it to recover a surface's own colour. Never below 0.02. */
  function sceneLight(power, amb) { const a = 0.43 * (0.3 + 0.7 * clamp(power, 0, 1)) * (amb == null ? 1 : amb) + 0.42 * clamp(power, 0, 2); return Math.max(0.02, Math.pow(a, 2.2)); }
  return { DEF, MOONS, normalize, moonFor, phaseOn, lit, phaseName, dark, sceneLight };
});

/* ---------------------------------------------------------------------------------------------------- in the explorer */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneNight && typeof S !== 'undefined') (function () {
  'use strict';
  const NT = window.OzoneNight, $n = (id) => document.getElementById(id), KEY = 'ozone.night';
  let st = NT.normalize({ glow: 0.55 });
  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) st = NT.normalize(saved); } catch (e) { /* use the new-view default */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* not kept */ } };
  const power = () => (typeof sunPower === 'function' ? sunPower() : 1);
  const ambLevel = () => { const A = window.AtmosphereStudio && AtmosphereStudio.state && AtmosphereStudio.state.cur; return A && A.amb ? 0.2126 * A.amb[0] + 0.7152 * A.amb[1] + 0.0722 * A.amb[2] : null; };

  /* ---- the hooks: post.js asks for the torch each frame, atmosphere-studio.js for the moon */
  window.nightTorch = () => (st.torch && typeof POST !== 'undefined' && POST.ok ? { k: st.torchK, light: NT.sceneLight(power(), ambLevel()), range: st.range } : null);
  window.nightMoon = (skyPhase) => NT.moonFor(st, skyPhase, new Date());

  /* ---- the buttons on the view: torch (when it is dark, or on) and mute */
  const IC = {
    torch: '<path d="M8 3h8l-1.5 6h-5z"/><path d="M9.5 9h5v11a1 1 0 01-1 1h-3a1 1 0 01-1-1z"/><path d="M12 13v2"/>',
    on: '<path d="M4 10h3l5-4v12l-5-4H4z"/><path d="M16 9.5a3.5 3.5 0 010 5M18.5 7a7 7 0 010 10"/>',
    off: '<path d="M4 10h3l5-4v12l-5-4H4z"/><path d="M16 10l5 5M21 10l-5 5"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
  const box = document.createElement('div'); box.id = 'viewQuick'; box.className = 'view-quick';
  box.innerHTML = `<button type="button" id="vqTorch" class="vq-btn" hidden>${svg('torch')}</button><button type="button" id="vqMute" class="vq-btn"></button>`;
  const host = () => (document.getElementById('stuView') || document.getElementById('app'));
  function mount() { const h = host(); if (h && box.parentElement !== h) h.append(box); }
  function syncButtons() {
    const t = $n('vqTorch'), m = $n('vqMute'), A = window.OzoneAudio, muted = !!(A && A.state && A.state.muted);
    t.hidden = !(st.torch || S.mode === 'walk' || NT.dark(power())); t.classList.toggle('on', st.torch); t.setAttribute('aria-pressed', st.torch ? 'true' : 'false');
    t.title = st.torch ? 'Torch on (F) — tap to switch off' : 'Torch (F): light the ground in front of you'; t.setAttribute('aria-label', st.torch ? 'Switch the torch off' : 'Switch the torch on');
    m.hidden = !!(A && A.state && A.state.disabled); // sound is switched off for now (audio.js)
    if (m.dataset.state !== String(muted)) { m.dataset.state = String(muted); m.innerHTML = svg(muted ? 'off' : 'on'); } m.classList.toggle('on', muted); m.setAttribute('aria-pressed', muted ? 'true' : 'false');
    m.title = muted ? 'Sound muted — tap to hear it again' : 'Mute all sound'; m.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    if ($n('nightTorch')) $n('nightTorch').checked = st.torch;
  }
  function setTorch(on) {
    st.torch = !!on; keep(); syncButtons();
    if (st.torch && (typeof POST === 'undefined' || !POST.ok || !POST.cfg.on) && typeof showToast === 'function') showToast('The torch needs high dynamic range: switch it on in Sky ▸ Rendering');
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'vqTorch') setTorch(!st.torch);
    else if (b.id === 'vqMute' && window.OzoneAudio && OzoneAudio.mute) { const m = OzoneAudio.mute(!OzoneAudio.state.muted); if (typeof showToast === 'function') showToast(m ? 'Sound muted' : 'Sound on'); }
  });
  for (const ev of ['pointerdown', 'touchstart']) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  window.addEventListener('ozone-audio', syncButtons);
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'f') return; const tag = (document.activeElement?.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (window.PlanView && PlanView.state && PlanView.state.open) return; setTorch(!st.torch);
  });

  /* ---- the Sky tab's Night block */
  function wire() {
    const t = $n('nightTorch'); if (!t) return;
    const out = (id, v) => { const o = $n(id); if (o) o.textContent = v; };
    const paint = () => {
      t.checked = st.torch; $n('nightTorchK').value = Math.round(st.torchK * 100); out('nightTorchKValue', Math.round(st.torchK * 100) + '%');
      $n('nightRange').value = st.range; out('nightRangeValue', st.range + ' m');
      $n('nightMoon').value = st.moon; $n('nightPhaseRow').hidden = st.moon !== 'set'; $n('nightPhase').value = Math.round(st.phase * 100); out('nightPhaseValue', NT.phaseName(st.phase));
      $n('nightGlow').value = Math.round(st.glow * 100); out('nightGlowValue', Math.round(st.glow * 100) + '%');
      $n('nightMoonGain').value = Math.round(st.moonGain * 100); out('nightMoonGainValue', Math.round(st.moonGain * 100) + '%'); $n('nightGainRow').hidden = st.moon === 'off';
      out('nightNote', st.moon === 'tonight' ? 'Tonight: ' + NT.phaseName(NT.phaseOn(new Date())) + '. The moon lights the sky at twilight and night.' : 'The moon lights the sky at twilight and night. The torch needs high dynamic range.');
      for (const id of ['nightTorchK', 'nightRange', 'nightPhase', 'nightMoonGain', 'nightGlow']) if (typeof setRangeBackground === 'function') setRangeBackground($n(id));
      syncButtons();
    };
    t.addEventListener('change', () => { setTorch(t.checked); paint(); });
    $n('nightTorchK').addEventListener('input', (e) => { st.torchK = Number(e.target.value) / 100; keep(); paint(); });
    $n('nightRange').addEventListener('input', (e) => { st.range = Number(e.target.value); keep(); paint(); });
    $n('nightMoon').addEventListener('change', (e) => { st.moon = e.target.value; keep(); paint(); });
    $n('nightPhase').addEventListener('input', (e) => { st.phase = Number(e.target.value) / 100; keep(); paint(); });
    $n('nightMoonGain').addEventListener('input', (e) => { st.moonGain = Number(e.target.value) / 100; keep(); paint(); });
    $n('nightGlow').addEventListener('input', (e) => { st.glow = Number(e.target.value) / 100; keep(); paint(); });
    paint();
  }
  // On a touch screen the pad's own hint is hidden in the phone layout: say once how to keep walking.
  if (matchMedia('(pointer:coarse)').matches) { let told = false; try { told = localStorage.getItem('ozone.tip.cruise') === '1'; } catch (e) { /* none */ }
    if (!told) { const pad = document.getElementById('mobilePad'); if (pad) pad.addEventListener('pointerdown', (e) => { if (told || S.mode !== 'walk' || !e.target.closest('[data-move="w"]')) return; told = true; try { localStorage.setItem('ozone.tip.cruise', '1'); } catch (er) { /* none */ } setTimeout(() => { if (!S.cruise && typeof showToast === 'function') showToast('Tip: double-tap ▲ to keep walking; ▼ stops'); }, 900); }); } }
  mount(); wire(); syncButtons();
  // the Studio moves the viewport after start-up; the button follows it, and shows itself as the light falls
  setInterval(() => { mount(); syncButtons(); }, 1000);
  window.OzoneNightUI = { state: st, setTorch, sync: syncButtons };
})();
