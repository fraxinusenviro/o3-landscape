/* OZONE games — the touch stick: one thumb moves you, in every game (games/README.md).
 *
 * A zone over the lower left of the view. Put a thumb down anywhere in it and the stick is under the thumb; slide to move,
 * the further the faster; lift to stop. Pushed to the rim it RUNS (on foot). It writes the engine's own analog input
 * (S.nav.jx / jy, which walking, flying, the orbit view and the vehicles all read), or hands the direction to a game that
 * steers its own way (Acorn Alley). It replaces the four-button pad while a game is played; a drag anywhere else on the
 * view still looks around. Shown only on a touch screen.
 *
 *   OzoneStick.show(true, { onMove(x, y, mag), run: true })   x right, y down, each −1..1; mag 0..1
 *   OzoneStick.show(false)
 */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof S !== 'undefined') (function () {
  'use strict';
  const R = 56, DEAD = 0.14, RUN_AT = 0.93, st = { x: 0, y: 0, mag: 0, on: false, onMove: null, run: true, running: false };
  let zone = null, base = null, knob = null, pid = null, ox = 0, oy = 0;
  const touchy = () => matchMedia('(pointer: coarse)').matches;
  function apply() {
    if (st.onMove) { st.onMove(st.x, st.y, st.mag); return; }
    S.nav.jx = st.x; S.nav.jy = st.y;
    const run = st.run && st.mag >= RUN_AT && S.mode === 'walk'; if (run !== st.running) { st.running = run; if (run) S.keys.add('shift'); else S.keys.delete('shift'); }
    if (base) base.classList.toggle('run', run);
  }
  function rest() { pid = null; st.x = st.y = st.mag = 0; if (knob) knob.style.transform = ''; if (base) { base.classList.remove('held'); base.style.left = base.style.top = ''; } apply(); }
  function build() {
    if (zone) return; const host = (document.getElementById('driveHud') && document.getElementById('driveHud').parentElement) || document.getElementById('app');
    zone = document.createElement('div'); zone.id = 'gameStick'; zone.className = 'gstick'; zone.hidden = true; zone.innerHTML = '<div class="gstick-base"><i class="gstick-knob"></i></div>'; host.append(zone);
    base = zone.firstChild; knob = base.firstChild;
    zone.addEventListener('pointerdown', (e) => { if (pid != null) return; e.preventDefault(); pid = e.pointerId; try { zone.setPointerCapture(pid); } catch (err) { /* still follows while over the zone */ }
      const r = zone.getBoundingClientRect(); ox = e.clientX; oy = e.clientY; base.style.left = (ox - r.left) + 'px'; base.style.top = (oy - r.top) + 'px'; base.classList.add('held'); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId !== pid) return; e.preventDefault(); const dx = e.clientX - ox, dy = e.clientY - oy, l = Math.hypot(dx, dy), m = Math.min(1, l / R), ux = l ? dx / l : 0, uy = l ? dy / l : 0;
      knob.style.transform = `translate(${(ux * m * R).toFixed(1)}px,${(uy * m * R).toFixed(1)}px)`; const k = m < DEAD ? 0 : (m - DEAD) / (1 - DEAD); st.x = ux * k; st.y = uy * k; st.mag = k; apply(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, (e) => { if (e.pointerId === pid) rest(); });
    zone.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  function show(on, opts) {
    on = !!on && touchy(); if (on) build(); if (!zone) return; rest(); if (!(opts && opts.keep)) st.opts = opts || null; st.onMove = (opts && opts.onMove) || null; st.run = !opts || opts.run !== false; st.on = on; zone.hidden = !on;
    if (on) document.body.dataset.stick = '1'; else delete document.body.dataset.stick;
  }
  window.addEventListener('blur', () => { if (pid != null) rest(); });
  window.OzoneStick = { state: st, show, touchy };
})();
