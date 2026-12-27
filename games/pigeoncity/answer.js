/* PIGEON CITY — WHAT THE CITY DOES ABOUT YOU: shows what chase.js (the wardens, and those of the Order who follow) and strange.js (resonance) decide.
 *   const N = PigeonAnswer.create(o): o is what play.js lends it (its state behind getters, its movers, flocks, notes and panels)
 *   N.tick(dt, me) each frame · N.hits(list, by) · N.act() → { label, run } or null · N.marks(put) · N.foes() · N.reset() · N.C, N.X */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonAnswer = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (n, f) => root[n] || (typeof require === 'function' ? require(f) : null), H = need('PigeonChase', './chase.js'), Z = need('PigeonStrange', './strange.js'), T = need('PigeonStory', './story.js'), SH = need('PigeonShapes', './shapes.js'), W = need('PigeonWorld', './world.js');
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k) => k * k * (3 - 2 * k), still = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches);
  function create(o) {
    const { Q, S, L, ways, movers, guards, rnd } = o, pick = (a) => a[Math.floor(rnd() * a.length) % a.length], X = Z.create(rnd), run = [], shades = []; let C = null, clock = 0, cited = 0, trap = 60, told = 0, wait = 20, hung = null;
    const drop = (m) => { const i = movers.indexOf(m); if (i >= 0) movers.splice(i, 1); }, add = (m) => { movers.push(m); return m; }, lazy = (f) => { let v = null; return () => v || (v = f()); };
    const MAN = lazy(() => [SH.warden(0), SH.warden(1), SH.warden(-1), SH.warden(0, 'down'), SH.warden(0, 'reach'), SH.warden(1, 'reach'), SH.warden(-1, 'reach')]), DOOR = lazy(() => SH.door()), TOWN = lazy(() => SH.town()), SIG = {}, sig = (id) => SIG[id] || (SIG[id] = SH.sigil(id)), IDS = Object.keys(SH.SIGNS);
    const tone = (k) => root.OzoneAudio && root.OzoneAudio.chime && root.OzoneAudio.chime(k);

    /* ---- the wardens */
    function emit(type, e) {
      if (type === 'hunt' || type === 'level') { o.note(T.WARDENS.hunt[e]); tone(0); }
      else if (type === 'lost') { o.pay(60 * e, 'Slipped the wardens', 'mayhem'); o.note(pick(T.WARDENS.lost)); }
      else if (type === 'wreck') o.pay(120, 'A warden’s car', 'mayhem'); else if (type === 'out') { if (e.car.men === undefined) { e.car.men = 1; o.bubble(e, pick(T.WARDENS.say)); } }
      else if (type === 'caught') {
        const s = o.s, took = S.fine(250 * e), a = rnd() * TAU, r = W.kerb(L.G, s.x + Math.cos(a) * 150, s.z + Math.sin(a) * 150), f = T.CITED[Math.min(cited++, T.CITED.length - 1)], n = o.near(r.x, r.z); o.walk(); o.move(r.x, r.z);
        o.sheet([{ small: 'Civic Wardens', title: f[0], text: f[1] + (n ? ' You are let out on ' + n.name + '.' : '') + (took ? ' The fine comes to ' + took.toLocaleString('en-US') + ' points of mayhem.' : '') }]);
      }
    }
    function wardens(dt, me) {
      if (!C) { const life = o.render && o.render.life; if (!life || !life.sent) return; C = N.C = H.create({ path: ways.from, nodes: ways.nodes, blocked: (x, z, r) => o.surface.blocked(x, z, r), rnd, emit, cars: o.cars || life.sent }); C.on = o.keep.get('wardens', true); }
      if (o.racing) C.grace = Math.max(C.grace, 2); // not on the raceway
      const v = Q.state.vars; v.mayhem = C.tick(dt, me, v.mayhem); const M = MAN();
      for (const m of C.men) { if (!m.m) m.m = add({ mesh: M[0], x: m.x, y: 0, z: m.z, yaw: m.yaw, scale: .97 + .07 * rnd() }); if (o.bump(m)) { v.mayhem = Math.min(100, v.mayhem + 5); o.pay(75, 'A warden', 'mayhem'); } if (m.moving && rnd() < dt * .06) o.bubble(m, pick(T.WARDENS.say)); m.gy = !(m.gt > clock) ? (m.gt = clock + .1, o.y(m.x, m.z)) : m.gy; const q = m.m, k = Math.sin(m.gait * 3); const at = m.d < 4 ? 4 : 0; q.mesh = m.state === 'down' ? M[3] : !m.moving || Math.abs(k) < .35 ? M[at] : M[at + (k > 0 ? 1 : 2)]; q.x = m.x; q.z = m.z; q.y = m.gy + (m.up || 0) + (m.moving ? .04 * Math.abs(Math.cos(m.gait * 3)) : 0); q.yaw = m.yaw; q.tip = m.state === 'down' ? m.tip : m.moving ? .1 : 0; m.on = clock; }
      for (let i = men.length - 1; i >= 0; i--) if (men[i].on !== clock) { drop(men[i].m); men.splice(i, 1); } for (const m of C.men) if (!men.includes(m)) men.push(m);
      const U = o.UI && o.UI.hunt; if (U) { const on = C.state === 'hunt'; if (U.hidden === on) U.hidden = !on; if (on) { const t = C.held > .05 ? 'They have you' : !C.met ? 'Wardens en route' : C.lost > .02 ? 'Stay out of sight' : 'Get out of sight', k = C.held > .05 ? C.held : C.lost; if (U.t !== t + C.level) { U.t = t + C.level; U.children[0].textContent = '●'.repeat(C.level) + '○'.repeat(4 - C.level); U.children[0].setAttribute('aria-label', 'Level ' + C.level + ' of 4'); U.children[1].textContent = t; U.classList.toggle('held', C.held > .05); } U.children[2].style.transform = 'scaleX(' + k.toFixed(3) + ')'; } }
    }
    const men = [], NEST = L.sites.find((q) => q.id === 'nest');

    /* ---- those of the Order who follow; and, when they have had enough, wait */
    function order(dt, me, busy) {
      const sus = Q.state.vars.suspicion, want = me.mode === 'walk' && !busy && !(C && C.state === 'hunt') ? H.followers(sus) : 0; wait -= dt; trap -= dt;
      if (shades.length < want && wait <= 0) { wait = 14 + rnd() * 16; const a = me.yaw + Math.PI + (rnd() - .5) * 1.9, d = 26 + rnd() * 14, x = me.x + Math.sin(a) * d, z = me.z - Math.cos(a) * d; if (o.free(x, z, .5)) { const f = { x, z, yaw: 0, keep: 24 + rnd() * 12 }; f.m = add({ mesh: o.robe(sus >= 50 ? 'keeper' : 'initiate'), x, y: 0, z, yaw: 0, scale: 1 }); shades.push(f); if (clock > told) { told = clock + 120; o.note(pick(T.FOLLOWED)); } } }
      for (let i = shades.length - 1; i >= 0; i--) { const f = shades[i]; if (!want) f.t = 1e3; H.follow(f, dt, me, { blocked: (x, z) => !o.free(x, z, .4), gone(q, near) { drop(q.m); if (near) { o.land(q.x, q.z, 7, true); const F = o.flocks[o.flocks.length - 1]; if (F) { F.t = 3; F.off = 3.2; } } } }); if (f.away) { shades.splice(i, 1); continue; } f.gy = !(f.gt > clock) ? (f.gt = clock + .1, o.y(f.x, f.z)) : f.gy; Object.assign(f.m, { x: f.x, y: f.gy, z: f.z, yaw: f.yaw, roll: Math.sin(f.gait || 0) * .045 }); }
      if (sus >= 70 && trap <= 0 && want && !guards.has('ambush') && ![...guards.values()].some((G) => G.hot > 0)) {
        const list = []; for (let i = 0; i < 4; i++) { const a = me.yaw + (i + .5) / 4 * TAU, d = 13 + rnd() * 5, x = me.x + Math.sin(a) * d, z = me.z - Math.cos(a) * d; if (!o.free(x, z, .5)) continue; const rank = i % 2 ? 'sentinel' : 'keeper'; list.push({ x, z, home: [x, z], rank, state: 'rite', yaw: Math.atan2(me.x - x, -(me.z - z)), post: 0, a: rnd() * 6, up: 0, tip: 0, gait: 0, round: 0 }); }
        if (list.length > 1) { trap = 170; for (const z of list) z.m = add({ mesh: o.robe(z.rank), x: z.x, y: o.y(z.x, z.z), z: z.z, yaw: z.yaw, scale: 1 }); guards.set('ambush', { site: { id: 'ambush', x: me.x, z: me.z, r: 34, tier: 4, guards: list.length }, list, stay: -99, hot: 34, calm: 0, shoves: 0, warned: true }); o.note(pick(T.AMBUSH)); tone(3); } else trap = 8;
      }
      const G = guards.get('ambush'); if (G) { G.stay = -99; if (G.hot <= 0) G.end = (G.end || 0) + dt; else { G.end = 0; if (Math.hypot(me.x - G.site.x, me.z - G.site.z) > 75) G.hot = 0; } if (G.end > 2.5 && !(G.calm > 60)) { for (const z of G.list) drop(z.m); guards.delete('ambush'); Q.vary('suspicion', -8); } }
    }

    /* ---- how strange it gets */
    /** An open place to put something, some way ahead: level enough, and nothing standing there. */
    function spot(me, a, b, r) { for (let i = 0; i < 26; i++) { const w = me.yaw + (rnd() - .5) * 1.3, d = a + rnd() * (b - a), x = me.x + Math.sin(w) * d, z = me.z - Math.cos(w) * d; if (!o.free(x, z, r)) continue; const h = [[r, 0], [-r, 0], [0, r], [0, -r], [0, 0]].map(([u, v]) => o.y(x + u, z + v)); if (Math.max(...h) - Math.min(...h) < .22) return { x, z, y: Math.max(...h) }; } return null; }
    const base = () => { const A = root.OzoneAtmosphere, k = A && A.byId(o.sky); return k && Number.isFinite(k.hour) ? k.hour : null; }, dark = (h) => h == null || h > 20.4 || h < 5;
    /** A line of a sign as n places along it. */
    function along(id, R, n) { const P = SH.SIGNS[id](R), len = P.map((q) => q.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - q[i][0], p[1] - q[i][1]), 0)), all = len.reduce((a, b) => a + b, 0), out = []; for (let k = 0; k < n; k++) { let t = (k + .5) / n * all, j = 0; while (j < P.length - 1 && t > len[j]) t -= len[j++]; const q = P[j]; let i = 1; for (; i < q.length - 1; i++) { const l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); if (t <= l) break; t -= l; } const l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) || 1, u = clamp(t / l, 0, 1); out.push([q[i - 1][0] + (q[i][0] - q[i - 1][0]) * u, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * u]); } return out; }
    const has = (id) => run.some((e) => e.id === id);
    const MAKE = {
      gaze(me) { const p = spot(me, 9, 16, 1.6); if (!p) return null; o.land(p.x, p.z, X.stage > 1 ? 14 : 9, X.stage < 2); return {}; },
      dusk() { if (has('night')) return null; const h = base(), n = dark(h), calm = still(); return { tick(e) { if (!n) o.s.skyAt(Z.hour(e.u, h, 20.3)); o.lamps(calm || e.u < .12 || e.u > .92 ? 1 : Z.lamps(e.t)); }, end() { if (!n) o.s.skyAt(null); o.lamps(1); } }; },
      night() { if (has('dusk')) return null; const h = base(); if (h == null) return null; const to = dark(h) ? 12 : 22.5; tone(3); return { tick(e) { o.s.skyAt(Z.hour(e.u, h, to)); }, end() { o.s.skyAt(null); } }; },
      ring(me) {
        const id = pick(IDS), n = 24, P = along(id, 10, n), x = me.x + Math.sin(me.yaw) * 34, z = me.z - Math.cos(me.yaw) * 34, h = o.y(x, z) + 27, face = me.yaw, sets = o.birds, list = P.map((p, i) => ({ p, a: rnd() * TAU, set: sets[i % sets.length], m: add({ mesh: sets[0][1], x, y: -99, z, yaw: 0, scale: 1.9, hidden: true }) }));
        // It stands up in the air, a little tilted, to be read by whoever it is for.
        return { tick(e) { const inn = ease(clamp(e.t / 4.5, 0, 1)), out = ease(clamp((e.t - e.s + 4) / 4, 0, 1)), far = 1 + (1 - inn) * 7 + out * 9; for (const [i, q] of list.entries()) { const u = q.p[0] * far + Math.cos(q.a) * (1 - inn) * 30, v = -q.p[1] * (inn < 1 ? inn : 1) + out * 34 + Math.sin(e.t * 1.7 + q.a) * .3, m = q.m, x2 = x + Math.cos(face) * u + Math.sin(face) * v * .25, z2 = z + Math.sin(face) * u - Math.cos(face) * v * .25; m.yaw = inn < 1 || out > 0 ? Math.atan2(x2 - m.x, -(z2 - m.z)) : face + Math.PI; m.x = x2; m.z = z2; m.y = h + v; m.hidden = e.t < .05 || out >= 1; m.mesh = q.set[Math.sin(e.t * 26 + i * 2.1) > 0 ? 1 : 2]; } }, end() { for (const q of list) drop(q.m); } };
      },
      sigil(me) {
        const p = spot(me, 11, 20, 2.6); if (!p) return null; const id = pick(IDS), m = add({ mesh: sig(id), x: p.x, y: p.y, z: p.z, yaw: me.yaw + Math.PI, scale: .01 }); let off = 0;
        return { x: p.x, z: p.z, tick(e, me2) { if (!off && Math.hypot(me2.x - p.x, me2.z - p.z) < 1.8 && me2.up < 3) { off = e.t; o.pay(40, 'The sign of ' + (T.SIGNS[id] || 'something').replace(/^The /, 'the '), 'intel'); Q.vary('resonance', .2); tone(0); } if (off && e.t - off > .8) { e.over = true; return; } m.scale = Math.max(.01, off ? 1 - (e.t - off) / .8 : ease(clamp(e.t / 2.5, 0, 1)) * ease(clamp((e.s - e.t) / 2, 0, 1))); m.yaw += .0015; }, end() { drop(m); } };
      },
      door(me) {
        const p = spot(me, 12, 22, 1.1); if (!p) return null; const m = add({ mesh: DOOR(), x: p.x, y: p.y, z: p.z, yaw: Math.atan2(me.x - p.x, -(me.z - p.z)), scale: 1 }); m.y -= 2.5;
        return { x: p.x, z: p.z, door: true, tick(e) { m.y = p.y - 2.5 * (1 - ease(clamp(e.t / 2, 0, 1))) - 2.5 * ease(clamp((e.t - e.s + 2) / 2, 0, 1)); }, end() { drop(m); }, open(e) { e.over = true; const far = L.sites.filter((q) => Math.hypot(q.x - o.s.x, q.z - o.s.z) > 420 && q.id !== 'nest'), q = pick(far.length ? far : L.sites), r = W.kerb(L.G, q.x + (rnd() - .5) * 90, q.z + (rnd() - .5) * 90), n = o.near(r.x, r.z); o.move(r.x, r.z); Q.vary('resonance', .3); tone(3); o.sheet([{ small: 'A door', title: n ? n.name : 'Somewhere else', text: pick(T.DOORS) }]); } };
      },
      hang(me) {
        const a = me.yaw + (rnd() - .5) * .5, x = me.x + Math.sin(a) * 210, z = me.z - Math.cos(a) * 210, y0 = o.y(me.x, me.z) + 165, m = add({ mesh: TOWN(), x, y: 900, z, yaw: a + .5, roll: Math.PI, scale: 1 }); tone(3);
        return { tick(e) { m.y = y0 + 520 * (1 - ease(clamp(e.t / 9, 0, 1))) + 520 * ease(clamp((e.t - e.s + 9) / 9, 0, 1)); m.yaw += .00025; }, end() { drop(m); } };
      },
    };
    function begin(id, me) { const e = MAKE[id](me); if (!e) return null; Object.assign(e, { id, t: 0, u: 0, s: Z.EVENTS[id].s }); run.push(e); return e; }
    function strange(dt, me, busy) {
      const v = Q.state.vars, was = Q.state.known['strange'] || 0, id = X.tick(dt, v.resonance, { busy, mode: me.mode, up: me.up }); if (X.stage > was && !busy) { Q.state.known['strange'] = X.stage; o.note(Z.SAID[X.stage], true); tone(3); }
      if (id) begin(id, me); for (let i = run.length - 1; i >= 0; i--) { const e = run[i]; e.t += dt; e.u = clamp(e.t / e.s, 0, 1); if (e.tick) e.tick(e, me); if (e.t >= e.s || e.over) { if (e.end) e.end(); run.splice(i, 1); } }
      // From the fourth stage on it hangs over the island, for good.
      const n = NEST; if (o.story && n && X.stage >= 4) { if (!hung) { hung = add({ mesh: TOWN(), x: n.x, y: o.y(n.x, n.z) + 190, z: n.z, yaw: .4, roll: Math.PI, scale: 1.25 }); } hung.hidden = Math.hypot(n.x - me.x, n.z - me.z) > 1500; hung.yaw += dt * .006; }
    }

    function reset() { if (C) C.stop(); for (const m of men) drop(m.m); men.length = 0; for (const f of shades) drop(f.m); shades.length = 0; for (const e of run) if (e.end) e.end(); run.length = 0; const G = guards.get('ambush'); if (G) for (const z of G.list) drop(z.m); guards.delete('ambush'); if (hung) { drop(hung); hung = null; } if (o.UI && o.UI.hunt) o.UI.hunt.hidden = true; }
    const N = {
      X, C: null, begin, reset, run, shades,
      tick(dt, me) { clock += dt; const busy = o.busy; if (!o.quiet) { wardens(dt, me); order(dt, me, busy); } strange(dt, me, busy || o.quiet || !!(C && C.state === 'hunt')); },
      hits(list, by) { if (o.racing || C && !C.on || C && C.grace > 8) return; Q.vary('mayhem', H.heat(list, by)); },
      act() { const e = run.find((q) => q.door && q.t > 2 && q.t < q.s - 2 && Math.hypot(q.x - o.s.x, q.z - o.s.z) < 2.6); return e && o.s.mode === 'walk' ? { label: 'Open the door', run: () => e.open(e) } : null; },
      marks(put) { if (C) for (const m of C.men) if (m.state === 'run') put(m.x, m.gy + 2.2, m.z, 'foe', ''); },
      foes: () => (C ? [...C.cars.map((c) => ({ x: c.x, z: c.z, car: true })), ...C.men] : []),
      get on() { return !C || C.on; }, set on(v) { o.keep.set('wardens', v); if (C) { C.on = v; if (!v) Q.state.vars.mayhem = Math.min(20, Q.state.vars.mayhem); } },
      echo: () => (X.stage >= 3 && rnd() < .4 ? pick(Z.ECHO) : ''), old: (name) => (X.stage >= 3 && W.OLD[name]) || name,
      standing: () => ['mayhem', 'suspicion', 'resonance'].map((k) => { const q = T.STANDING[k]; return [q[0], q[1 + Math.min(3, Math.floor(Q.state.vars[k] / 25))]]; }),
    };
    return N;
  }
  return { create };
});
