/* OZONE games — pause, and the way out (games/README.md).
 *
 * Every game, while it is being played, gets a pause button in the top bar beside Levels; P pauses too, and so does Esc
 * Paused, the game's clock stops, the dead, raccoons and
 * plants wait, the view does not move, and a small panel offers Resume · Restart · Levels (this game's) · All games (the
 * game browser, games/). A game takes part by calling, when a round starts,
 *
 *   OzonePause.attach({ pause(), resume(seconds paused), restart() })      and   OzonePause.detach()   when it ends.
 */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof S !== 'undefined') (function () {
  'use strict';
  const P = { hooks: null, paused: false, at: 0, stick: false };
  const $p = (id) => document.getElementById(id), now = () => performance.now() / 1000;
  function build() {
    if ($p('gamePause')) return;
    const a = document.querySelector('.top-actions');
    if (a) { const b = document.createElement('button'); b.type = 'button'; b.id = 'gamePauseBtn'; b.className = 'play-leave game-pause-btn oz-due'; b.hidden = true; b.title = 'Pause (P)'; b.setAttribute('aria-label', 'Pause'); b.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>'; b.addEventListener('click', () => pause()); a.prepend(b); }
    const host = ($p('driveHud') && $p('driveHud').parentElement) || $p('app'), d = document.createElement('div');
    d.id = 'gamePause'; d.className = 'game-pause'; d.hidden = true; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Paused');
    d.innerHTML = '<div class="game-pause-card"><div class="game-pause-title">Paused</div><div class="game-pause-btns"><button type="button" data-gp="resume" class="go">Resume</button><button type="button" class="oz-update og" title="A newer version has been published: load it. This round ends.">Update available</button><button type="button" data-gp="restart">Restart</button><button type="button" data-gp="levels">Levels</button><button type="button" data-gp="games">All games</button></div><div class="game-pause-note">P or Esc to resume</div></div>';
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-gp]'); if (!b) return; const k = b.dataset.gp;
      if (k === 'resume') resume(); else if (k === 'restart') { const h = P.hooks; close(); if (h && h.restart) h.restart(); }
      else if (k === 'levels') { close(); detach(); if (window.OzoneLaunchUI) OzoneLaunchUI.leave(); }
      else if (k === 'games') { close(); detach(); if (window.OzoneLaunchUI && OzoneLaunchUI.kiosk) location.href = 'games/'; else if (window.OzoneLaunchUI) { OzoneLaunchUI.leave(); if (OzoneLaunchUI.games) OzoneLaunchUI.games(); } } });
    host.append(d);
  }
  function attach(hooks) { build(); P.hooks = hooks || {}; P.paused = false; $p('gamePause').hidden = true; if ($p('gamePauseBtn')) $p('gamePauseBtn').hidden = false; }
  function detach() { if (P.paused) close(); P.hooks = null; if ($p('gamePauseBtn')) $p('gamePauseBtn').hidden = true; }
  function pause() {
    if (!P.hooks || P.paused) return; P.paused = true; P.at = now(); S.keys.clear(); if (S.nav) { S.nav.jx = S.nav.jy = 0; S.nav.hold = null; }
    P.stick = !!(window.OzoneStick && OzoneStick.state.on); if (P.stick) OzoneStick.show(false, { keep: true });
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    if (P.hooks.pause) P.hooks.pause(); $p('gamePause').hidden = false; const r = $p('gamePause').querySelector('.go'); if (r) r.focus({ preventScroll: true });
  }
  function close() { if (!P.paused) return; P.paused = false; $p('gamePause').hidden = true; if (P.stick && window.OzoneStick) OzoneStick.show(true, OzoneStick.state.opts); P.stick = false; return now() - P.at; }
  function resume() { const h = P.hooks, d = close(); if (h && h.resume && d != null) h.resume(d); }
  window.addEventListener('keydown', (e) => {
    if (!P.hooks || e.ctrlKey || e.metaKey || e.altKey) return; const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase();
    if (k === 'p' || k === 'escape') { e.preventDefault(); e.stopImmediatePropagation(); if (P.paused) resume(); else pause(); return; }
    if (P.paused) { e.stopImmediatePropagation(); if (k !== 'tab' && k !== 'enter' && k !== ' ') e.preventDefault(); }       // nothing moves while paused
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });        // a phone put down, or another tab
  window.OzonePause = { state: P, attach, detach, pause, resume, get paused() { return P.paused; } };
})();
