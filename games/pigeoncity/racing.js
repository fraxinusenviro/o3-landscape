/* PIGEON CITY — RACE MODE: what the raceway (track.js) does to the screen and to the rest of the game while one is on it. Everything
 * else waits: missions and their clocks, the wardens, those who follow. There is a clock, a line, and a pigeon to beat.
 *   const N = PigeonRacing.create({ T, state, ride, movers, … play.js's own: el, svg, note, banner, pay, y, project, at, … })
 *   N.tick(dt, me), N.on, N.attach(dialog), N.marks(put), N.again() (back to the line), N.pack() */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonRacing = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (n, f) => root[n] || (typeof require === 'function' ? require(f) : null), TR = need('PigeonTrack', './track.js'), SH = need('PigeonShapes', './shapes.js'), W = need('PigeonWorld', './world.js');
  const WORDS = { N: 'north', E: 'east', S: 'south', W: 'west' }, PLUMAGE = { biscuit: [.72, .5, .32], pemberton: [.5, .52, .62], concorde: [.97, .97, .95] }, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function create(o) {
    const { T, el, note, banner, pay, movers } = o, state = o.state || {}; let R = null, clock = 0, box = null, ui = null, told = false, shut = 0, first = true, flash = 0, was = '', gold = null; const set = {}, bird = { mesh: null, x: 0, y: -99, z: 0, yaw: 0, tip: 0, roll: 0, scale: 2.3, hidden: true }, lie = [];
    movers.push(bird); const wings = (id) => set[id] || (set[id] = [0, 1, -1].map((p) => SH.pigeon(p, PLUMAGE[id])));
    const say = (text, s = 2.6) => { if (ui) { ui.split.textContent = text; flash = clock + s; } };
    function emit(type, e) {
      if (type === 'found') { pay(500, T.name + ', found'); banner('Off the map', T.name, 'Nobody in town will admit that this is here.'); o.found(); }
      else if (type === 'on') { o.mode(true); const f = e.rival; if (first) { first = false; setTimeout(() => R && R.on && note('Race mode. Missions, wardens and followers wait outside. Cross the line under the arch: ' + f.name + ' is waiting on it.', true), state.laps ? 0 : 3800); } else note('Race mode. Cross the line to start the clock.'); }
      else if (type === 'off') { o.mode(false); if (o.s) o.s.boost = 1; if (e.why === 'left') note('Race mode off. The rest of the city goes on where it was.'); }
      else if (type === 'go') { say(state.laps ? 'Go!' : 'Go! ' + e.rival.say, 3.4); o.chime(0); }
      else if (type === 'gate') say((e.delta < 0 ? '−' : '+') + Math.abs(e.delta).toFixed(1) + (e.delta < 0 ? ' ahead of ' : ' behind ') + R.foe().name);
      else if (type === 'feather') { say('Tailwind', 1.5); o.chime(0); }
      else if (type === 'void') { say(e.cut ? 'Across the grass: this lap will not count' : 'Not a whole lap. The clock starts again', 4); }
      else if (type === 'lap') {
        const t = TR.clock(e.time); if (e.first) { pay(e.rival.pays, 'Beat ' + e.rival.name); const n = R.foe(); banner('You beat ' + e.rival.name, t, e.all ? 'There is nobody left to beat but yourself.' : n.name + ' has come down to the line. ' + n.say); o.chime(2); }
        else if (e.best) { pay(e.was == null ? 100 : 150, e.was == null ? 'A whole lap' : 'Best lap'); banner(e.was == null ? 'First lap' : 'Your best lap', t, e.beat ? '' : e.rival.name + ' was home ' + (e.time - e.par).toFixed(1) + ' s before you.'); o.chime(1); }
        else { pay(40, 'Lap'); say('Lap ' + t + (e.beat ? ', ahead of ' : ', behind ') + e.rival.name, 4); } o.save();
      }
    }
    const make = (s) => { R = TR.race(T, { top: 26 * ((s && s.vehicle && s.vehicle.top) || 1.08) / 1.08, state, ride: o.ride, emit }); R.top = s && s.vehicle && s.vehicle.top; };
    function plumes() {
      const on = !!(R && R.on); if (on && !lie.length) { gold = gold || [SH.item('feather', 'gold'), SH.ring(1.3, [1, .72, .2])]; for (const f of T.feathers) { const y = o.y(f.x, f.z), a = { mesh: gold[0], x: f.x, y: y + 1.5, z: f.z, yaw: f.yaw, face: f.yaw + Math.PI, scale: 5 }, b = { mesh: gold[1], x: f.x, y: y + .06, z: f.z, yaw: 0 }; lie.push([a, b]); movers.push(a, b); } }
      else if (!on && lie.length) { for (const m of lie.flat()) movers.splice(movers.indexOf(m), 1); lie.length = 0; } lie.forEach(([a, b], i) => { a.hidden = b.hidden = R.taken.has(i); a.yaw = a.face + Math.sin(clock * 1.8 + i) * .6; });
    }
    function tick(dt, me) {
      clock += dt; const s = o.s; if (!R || !R.on && s.vehicle && R.top !== s.vehicle.top) make(s); const far = Math.hypot(me.x - T.x, me.z - T.z); if (!state.found && !told && far < T.reach + 330 && me.up < 40) { told = true; const b = W.bearing(me.x, me.z, T.x, T.z), n = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(b.deg / 45) % 8]; note('Engines, faintly, to the ' + [...n].map((c) => WORDS[c]).join('-') + '. And applause, of a kind: wings.', true); }
      R.tick(dt, me); if (me.hunted && R.d < T.half && me.mode === 'drive' && clock > shut) { shut = clock + 30; note('Nobody races with the wardens behind them. Lose them first.'); }
      const near = far < T.reach + 160; if (near) { const q = R.rival(), f = R.foe().id, set2 = wings(f); bird.hidden = !(R.on || state.found); bird.mesh = q.fly ? set2[Math.sin(clock * 30) > -.2 ? 1 : 2] : set2[0]; bird.x = q.x; bird.z = q.z; bird.y = (Math.abs(clock - (bird.at || -1)) > .05 || q.fly ? (bird.at = clock, bird.gy = o.y(q.x, q.z)) : bird.gy) + q.up; bird.yaw = q.yaw + (q.fly ? 0 : Math.PI); bird.roll = q.fly ? clamp((q.bend || 0) * 14, -.7, .7) : 0; } else bird.hidden = true;
      plumes(); if (R.on) { s.boost = R.boost > 0 ? 1.26 : 1; paint(); }
    }
    function paint() {
      if (!ui) return; const t = R.running && !R.spoiled ? TR.clock(R.t) : R.spoiled ? 'No time' : TR.clock(null); if (ui.time.textContent !== t) ui.time.textContent = t; const f = R.foe(), k = f.name + R.par().toFixed(1) + R.best(); if (was !== k) { was = k; ui.foe.textContent = f.name + ' ' + TR.clock(R.par()); ui.best.textContent = 'Your best ' + TR.clock(R.best()); }
      if (R.wrong > .8) { ui.split.textContent = 'Wrong way'; flash = clock + .3; } else if (clock > flash) { const q = R.running ? (R.spoiled ? 'This lap will not count' : '') : 'Cross the line to start'; if (ui.split.textContent !== q) ui.split.textContent = q; } box.classList.toggle('wrong', R.wrong > .8); box.classList.toggle('boost', R.boost > 0);
      const q = R.rival(), me = R.running ? R.s / T.len : 0; ui.me.style.left = (me * 100).toFixed(1) + '%'; ui.it.style.left = ((q.home ? 1 : q.fly ? q.s / T.len : 0) * 100).toFixed(1) + '%';
    }
    function again() { if (!R || !R.on) return; const s = o.s, p = T.at(-42), j = W.ground ? o.y(p.x, p.z) : 0; Object.assign(s, { x: p.x, z: p.z, y: j + 1.7, yaw: p.yaw, orbit: 0, speed: 0, slip: 0, yawRate: 0, corner: 0, boost: 1 }); R.stop(); R.boost = 0; say('Cross the line to start'); }
    function attach(d) {
      box = el('section', 'pc-race'); box.setAttribute('aria-label', 'Race'); ui = { time: el('b', 'pc-race-time', '–'), foe: el('span'), best: el('span'), split: el('p', 'pc-race-split'), me: el('i', 'me'), it: el('i', 'it') }; const bar = el('div', 'pc-race-bar'), b = el('button', 'pc-race-again', 'Back to the line'); bar.append(ui.it, ui.me); bar.setAttribute('aria-hidden', 'true'); ui.split.setAttribute('role', 'status'); b.type = 'button'; b.title = 'Back to the line (R)'; b.onclick = () => { again(); d.querySelector('.scene')?.focus({ preventScroll: true }); }; box.append(el('small', '', T.name), ui.time, ui.foe, ui.best, bar, ui.split, b); box.hidden = true; (d.querySelector('.pc-left') || d).prepend(box); return box;
    }
    return { T, state, tick, attach, again, plumes, get R() { return R; }, get on() { return !!(R && R.on); }, show(v) { if (box) box.hidden = !v; }, pack: () => (state.found ? { found: 1, beat: state.beat || 0, laps: state.laps || 0, best: { ...state.best } } : null),
      marks(put) { if (!R || !R.on) return; if (!R.running) { const p = T.at(0), l = Math.hypot(p.x - o.s.x, p.z - o.s.z); if (l > 14) put(p.x, o.y(p.x, p.z) + 8, p.z, 'way', 'Start line · ' + Math.round(l) + ' m', true); } else if (!bird.hidden && R.rival().fly) put(bird.x, bird.y + 1.6, bird.z, 'feather', R.foe().name); },
      stop() { if (R && R.on) R.leave('end'); } };
  }
  return { create };
});
