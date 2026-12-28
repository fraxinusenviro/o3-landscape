/* PIGEON CITY — PETS (3.0): an animal that has been asked nicely comes along. Three at most walk with one, the others wait at home; each kind is good
 * for something. They keep out of walls, catch up when they are left behind, and ride on the roof.
 *   const P = PigeonPets.create(o)     o: what play.js lends it (see there); o.saved: the list out of a saved game
 *   P.can(beast) → may it be asked · P.asked(key) they said yes · P.parted(key) the talk is over: it comes · P.tick(dt, me) · P.marks(put)
 *   P.list [{ kind, u, name, out, x, z }] · P.pack() · P.panel(close) → the page of them · P.reset()
 *   PigeonPets.GOOD: what each is good for; slot(i, me) → where the i-th walks; step(p, to, dt, c): one of them for a moment: pure, tested */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('../../cityworks.js') : root.OzoneCityWorks, node ? require('../../beastmodels.js') : root.OzoneBeastModels, node ? require('./shapes.js') : root.PigeonShapes, node ? require('../../buildings.js') : root.OzoneBuildings); if (node) module.exports = api; else root.PigeonPets = api; })(typeof self === 'object' ? self : this, function (root, WK, BM, SH, BK) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)), MOST = 3, HOME = 12;
  /** What each is good for: in a word, and in full; cool: how long until it does it again (s); v: how fast it can run; gait: steps a metre. */
  const GOOD = {
    goat: { word: 'Headbutts', say: 'Headbutts whoever is after you.', cool: 4.5, v: 13, gait: 1.15 }, dog: { word: 'Fetches', say: 'Fetches what is lying about, from up to 45 metres away.', cool: 2.5, v: 14, gait: 1.7 },
    cat: { word: 'Shakes them off', say: 'Wardens lose sight of you almost twice as fast.', cool: 0, v: 13, gait: 2.2 }, goose: { word: 'Honks', say: 'Honks, and everybody after you is thrown back.', cool: 8, v: 10, gait: 2.6 },
    capybara: { word: 'Calms', say: 'Mayhem and suspicion wear off while it is near.', cool: 0, v: 11, gait: 1.5 }, moose: { word: 'Clears the way', say: 'Runs ahead when you run, and what is in the way no longer is.', cool: 0, v: 15, gait: .75 },
    llama: { word: 'Spits', say: 'Spits, with range. Fourteen metres of it.', cool: 3.2, v: 13, gait: 1 }, skunk: { word: 'Clears a crowd', say: 'When they come close, they wish they had not.', cool: 22, v: 10, gait: 2.2 },
    raccoon: { word: 'Rummages', say: 'Goes through the bins for bread and other valuables.', cool: 16, v: 11, gait: 2 }, axolotl: { word: 'Recharges', say: 'Your powers come back twice as fast.', cool: 0, v: 8, gait: 3.2 },
    platypus: { word: 'Investigates', say: 'Knows where things lie and which signs you have missed.', cool: 45, v: 8, gait: 3 }, penguin: { word: 'Does the books', say: 'Fifteen per cent on every point you make.', cool: 0, v: 9, gait: 2.6 },
    tortoise: { word: 'Stands by you', say: 'Anybody who grabs you takes more than twice as long about it.', cool: 0, v: 9, gait: 2.6 },
  };
  const SLOT = [[-.95, -1.5], [1.05, -1.9], [.05, -3.2]];
  /** Where the i-th of them walks: behind, to either side. */
  const slot = (i, me) => { const [r, f] = SLOT[i % SLOT.length], s = Math.sin(me.yaw), c = Math.cos(me.yaw); return { x: me.x + s * f + c * r, z: me.z - c * f + s * r }; };
  /** One of them for dt, on its way to a place: p { x, z, yaw, v, gait }; c { free(x, z, r), v: its best, gait }. → how far it still is. */
  function step(p, to, dt, c) {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), near = to.near ?? .35, want = d < near ? 0 : Math.min(c.v, to.v ?? Math.max(1.3, (d - near) * 2.4)); p.v = (p.v || 0) + clamp(want - (p.v || 0), -22 * dt, 14 * dt); if (d < near) { p.v = Math.max(0, p.v - 20 * dt); return d; }
    let a = Math.atan2(dx, -dz), v = p.v * dt; if (v > d) v = d; let went = false;
    for (const o of p.round ? [p.round * .9, p.round * 1.5, p.round * 2, p.round * 2.6, -p.round * .9] : [0, .6, -.6, 1.2, -1.2, 1.9, -1.9]) { const x = p.x + Math.sin(a + o) * v, z = p.z - Math.cos(a + o) * v; if (!c.free(x, z, .22)) continue; p.x = x; p.z = z; a += o; went = true; if (o && (p.round || Math.abs(o) > .5) && !(p.round && o === p.round * .9)) { p.round = Math.sign(o); p.rt = .9; } break; }
    if (p.round && (p.rt -= dt) <= 0) p.round = 0; // it goes on round the same way for a while
    p.stuck = went ? 0 : (p.stuck || 0) + dt; p.yaw += angle(a - p.yaw) * Math.min(1, dt * 9); p.gait = (p.gait || 0) + p.v * dt * c.gait; return d;
  }

  const ball = (() => { let m = null; return () => { if (m) return m; const M = WK.maker(); M.at(0, 0, 0, 0); M.turned(0, 0, [[.01, -.09], [.075, -.05], [.09, 0], [.07, .06], [.01, .09]], 7, [.75, .86, .68], BK.SKIN.paint, [0, .8, 1]); return (m = M.mesh()); }; })();
  const puff = (() => { let m = null; return () => { if (m) return m; const M = WK.maker(), S = BM.sculpt([[0, .3, 0, .42], [.4, .35, .1, .3], [-.36, .3, .16, .33], [.05, .62, -.1, .3], [-.1, .3, -.4, .28]].map(([x, y, z, r]) => ({ a: [x, y, z], b: [x, y, z], ra: r, rb: r, k: .12 })), .13); M.at(0, 0, 0, 0); for (let i = 0; i < S.P.length; i += 3) M.V.push(S.P[i], S.P[i + 1], S.P[i + 2], S.N[i], S.N[i + 1], S.N[i + 2], .5, .62, .2, 10 + BK.SKIN.paint, 0, 0, 1); for (const i of S.I) M.I.push(i); return (m = M.mesh()); }; })();

  function create(o) {
    const { movers, rnd } = o, list = [], drop = (m) => { const i = movers.indexOf(m); if (i >= 0) movers.splice(i, 1); }, add = (m) => { movers.push(m); return m; }, sound = (n, of) => { const A = root.OzoneAudio; if (A && A.effect) A.effect(n, of); }, bits = []; let clock = 0, told = 0, met = 0, wanted = null, hello = null, sorted = null;
    const out = () => list.filter((p) => p.out), P = { list, GOOD, can, asked, parted, tick, marks, pack, panel, reset, release, call, get out() { return out(); }, has: (k) => list.some((p) => p.out && p.kind === k) };
    /** May this one be asked? There is only so much room at home. */
    function can() { return list.length < HOME; }
    function asked(key) { if (key && key.beast && can()) wanted = key; }
    function parted(key) {
      if (!wanted || key !== wanted) return; const k = wanted; wanted = null; const q = k.prop, who = k.who || {}, p = { kind: k.beast, u: k.u || 0, name: who.name || 'Somebody', home: [+q.x.toFixed(1), +q.z.toFixed(1)], x: q.x, z: q.z, yaw: q.yaw || 0, out: false }; if (o.render.take) o.render.take({ prop: q, i: 0 });
      list.push(p); const room = out().length < MOST; if (room) p.out = true; settle(); sound('pet', p.kind); const G = GOOD[p.kind]; o.adopted({ ...p, title: p.name + ' comes along', say: (room ? '' : 'Three are walking with you already, so ' + p.name + ' waits at home. ') + G.say }); o.save();
    }
    /** It walks with one, or it waits at home. → whether it could be done. */
    function call(p, on) { if (on === !!p.out) return true; if (on && out().length >= MOST) return false; p.out = on; if (on && o.s) { p.x = NaN; } settle(); o.save(); return true; }
    function release(p) { const i = list.indexOf(p); if (i < 0) return; list.splice(i, 1); hide(p); settle(); o.save(); }
    function hide(p) { if (p.m) drop(p.m); p.m = null; if (p.bit) { drop(p.bit.m); p.bit = null; } p.job = null; }
    /** What they change as long as they are along. */
    function settle() { for (const p of list) if (!p.out) hide(p); const has = P.has; if (o.mayhem) o.mayhem.rate = has('axolotl') ? 2.2 : 1; if (o.S) o.S.more = has('penguin') ? 1.15 : 1; const C = o.chase; if (C) { C.ease = has('cat') ? 1.8 : 1; C.grip = has('tortoise') ? .42 : 1; } sorted = C || null; }
    /** Those that came along in an earlier game are no longer standing where they stood. */
    function gone() { if (!o.render || !o.render.take) return false; for (const p of list) { const h = p.home; if (!h) continue; for (const q of WK.near(o.g, h[0], h[1], 1.2, () => 0)) if (q.name === p.kind) { o.render.take(q.ref); break; } } return true; } let cleared = !list.length;

    /* ---- what they do. Each: when it can, and there is a reason to */
    const by = (F, x, z, r) => { let b = null, l = r; for (const f of F) { const d = Math.hypot(f.z.x - x, f.z.z - z); if (d < l && f.z.state !== 'down') { l = d; b = f; } } return b; };
    const hit = (f, p, v, up) => { const dx = f.z.x - p.x, dz = f.z.z - p.z, l = Math.hypot(dx, dz) || 1; o.fell(f.z, dx / l * v, dz / l * v, up); f.hurt('pet'); };
    const DO = {
      goat(p, me, F) { const f = by(F, me.x, me.z, 13); if (!f) return null; return { s: 3, v: 13, near: .9, at: () => f.z, done() { p.nod = .35; hit(f, p, 11, 5); sound('blow'); say(p, 'Meh.'); }, over: () => f.z.state === 'down' }; },
      goose(p, me, F) { const L = F.filter((f) => f.z.state !== 'down' && Math.hypot(f.z.x - me.x, f.z.z - me.z) < 6.5); if (!L.length) return null; sound('honk'); say(p, 'HONK.'); p.nod = .5; for (const f of L) hit(f, me, 8, 3.4); return true; },
      llama(p, me, F) { const f = by(F, p.x, p.z, 14); if (!f) return null; p.yaw = Math.atan2(f.z.x - p.x, -(f.z.z - p.z)); p.nod = .25; sound('spit'); const m = add({ mesh: ball(), x: p.x, y: p.gy + 1.45, z: p.z, yaw: 0, scale: 1 }), y0 = m.y, x0 = p.x, z0 = p.z, T = Math.hypot(f.z.x - p.x, f.z.z - p.z) / 17; bits.push({ m, t: 0, s: T, tick(b) { const k = b.t / T; m.x = x0 + (f.z.x - x0) * k; m.z = z0 + (f.z.z - z0) * k; m.y = y0 + ((f.z.gy ?? p.gy) + 1.4 - y0) * k + Math.sin(k * Math.PI) * .7; }, end() { hit(f, p, 4.5, 2.2); sound('blow'); } }); return true; },
      skunk(p, me, F) { const L = F.filter((f) => Math.hypot(f.z.x - me.x, f.z.z - me.z) < 9); if (!L.length) return null; sound('hiss'); say(p, 'I did warn you.'); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + rnd(), d = 1.5 + rnd() * 5, m = add({ mesh: puff(), x: me.x, y: p.gy, z: me.z, yaw: a, scale: .1 }); bits.push({ m, t: 0, s: 5 + rnd() * 2, tick(b) { const k = Math.min(1, b.t / 1.2), e = 1 - (1 - k) ** 2, f = clamp((b.s - b.t) / 1.5, 0, 1); m.x = me.x + Math.sin(a) * d * e; m.z = me.z - Math.cos(a) * d * e; m.y = p.gy + .25 * b.t; m.scale = Math.max(.02, (.3 + 1.1 * e) * f); m.yaw += .006; } }); } o.repel(me, 15); return true; },
      dog(p, me) { if (me.mode !== 'walk' || F0()) return null; const q = o.lying(me, 45); if (!q) return null; return { s: 12, v: 14, near: .5, at: () => q, done() { const m = o.item(q); if (o.taken(q)) return; p.bit = { m: add({ mesh: m, x: p.x, y: 0, z: p.z, yaw: 0, scale: .7 }) }; p.job = { t: 0, s: 14, v: 12, near: 1.3, at: () => me, done() { drop(p.bit.m); p.bit = null; o.fetch(q); say(p, 'I GOT IT. IS IT GOOD?'); } }; return true; }, over: () => o.taken(q) }; },
      raccoon(p, me) { if (me.mode !== 'walk' || F0()) return null; const q = WK.near(o.g, me.x, me.z, 16, () => 0).find((v) => /bin$|dumpster|garbage bag|heap of junk/.test(v.name) && !p.been?.has(v.ref.prop)); if (!q) return null; return { s: 9, v: 6, near: Math.max(...q.he.filter((v, i) => i !== 1)) + .55, at: () => q, done() { (p.been = p.been || new Set()).add(q.ref.prop); p.nod = 1.2; if (rnd() < .5) { o.give('crumb', 1 + Math.floor(rnd() * 3)); say(p, 'Bread. Barely used.'); } else { o.pay(40, 'Out of a ' + q.name, 'intel'); say(p, 'Look what they threw OUT.'); } } }; },
      platypus(p, me) { if (me.mode === 'fly') return null; o.pay(30, 'Platypus work', 'intel'); say(p, 'I noticed something. You didn’t.'); return true; },
    };
    let F1 = []; const F0 = () => F1.length > 0;
    const say = (p, text) => { if ((p.said || 0) > clock) return; p.said = clock + 6; o.bubble(p, text); };

    function tick(dt, me) {
      clock += dt; if (!cleared) cleared = gone(); if (o.chase && sorted !== o.chase) settle();
      const L = out(); if (P.has('capybara')) { const v = o.vars; v.mayhem = Math.max(0, v.mayhem - .45 * dt); v.suspicion = Math.max(0, v.suspicion - .12 * dt); }
      F1 = L.length ? o.foes().filter((f) => f.hot) : F1; const run = me.mode === 'walk' && Math.abs(me.speed) > 5.5, busy = o.busy;
      L.forEach((p, i) => {
        const G = GOOD[p.kind], F = p.F || (p.F = BM.frames(p.kind, p.u)); if (!p.m) { p.m = add({ mesh: F.stand, x: 0, y: -99, z: 0, yaw: 0, scale: 1 }); p.cool = 2 + rnd() * 2; } const m = p.m, to = slot(i, me);
        if (me.mode === 'fly' && me.up > 3) { m.hidden = true; p.away = true; p.job = null; if (p.bit) p.bit.m.hidden = true; return; }
        if (me.mode === 'drive') { // on the roof, with the wind in whatever it has
          const R = o.roof, a = [[0, .1], [.02, -.75], [-.02, .85]][i], s = Math.sin(me.yaw), c = Math.cos(me.yaw), k = L.length === 1 ? 0 : a[1]; p.job = null; p.away = true; m.hidden = me.up > 3; m.x = me.x + s * (R[1] + k) + c * a[0]; m.z = me.z - c * (R[1] + k) + s * a[0]; m.y = o.y0() + R[0] + .02 * Math.sin(clock * 9 + i * 2) * clamp(Math.abs(me.speed) / 10, 0, 1); m.yaw = me.yaw + (i ? .12 * Math.sin(clock * .7 + i) : 0); m.tip = 0; m.mesh = F.stand; m.scale = p.kind === 'moose' ? .62 : p.kind === 'llama' ? .8 : 1; p.x = m.x; p.z = m.z; p.gy = m.y; return;
        }
        m.hidden = false; m.scale = 1; const far = Math.hypot(p.x - me.x, p.z - me.z); if (!(far < 55) || p.away || p.stuck > 2.5 || far > 16 && (p.lost = (p.lost || 0) + dt) > 9) { // left behind: it is simply there again
          p.away = false; p.lost = p.stuck = 0; p.job = null; if (p.bit) { drop(p.bit.m); p.bit = null; } let q = { x: me.x, z: me.z }; for (const l of [1, .6, 1.6, 2.4]) { const x = me.x + (to.x - me.x) * l, z = me.z + (to.z - me.z) * l; if (o.free(x, z, .3)) { q = { x, z }; break; } } p.x = q.x; p.z = q.z; p.yaw = me.yaw; p.v = 0; } if (far < 14) p.lost = 0;
        p.cool = (p.cool ?? 2) - dt; p.nod = Math.max(0, (p.nod || 0) - dt); const c = { free: o.free, v: G.v, gait: G.gait };
        if (!p.job && p.cool <= 0 && DO[p.kind] && !busy) { const j = DO[p.kind](p, me, F1); p.cool = j ? G.cool * (.8 + .4 * rnd()) : .5; if (j && j.at) p.job = { t: 0, ...j }; }
        if (p.job) { const j = p.job, q = j.at(); j.t += dt; const d = step(p, { x: q.x, z: q.z, near: j.near, v: j.v }, dt, c); if (j.over && j.over() || j.t > j.s) p.job = null; else if (d < j.near + .25) { p.job = null; j.done(); } }
        else if (p.kind === 'moose' && run) { const s = Math.sin(me.yaw), cc = Math.cos(me.yaw); step(p, { x: me.x + s * 4.6, z: me.z - cc * 4.6, near: .4 }, dt, c); if ((p.hit = (p.hit || 0) - dt) <= 0) { p.hit = .2; o.strike({ x: p.x + s * .9, z: p.z - cc * .9, r: 1.15, v: 9, up: 3.2, m: 420, aim: me.yaw, by: 'pet', quiet: true }); } }
        else { const d = step(p, to, dt, c); if (d < 1 && p.v < .2) { const w = p.kind === 'cat' ? me.yaw + 1.2 : p.nod ? p.yaw : Math.atan2(me.x - p.x, -(me.z - p.z)); p.yaw += angle(w - p.yaw) * Math.min(1, dt * 1.6); } }
        p.gy = p.gt > clock ? p.gy : (p.gt = clock + .1, o.y(p.x, p.z)); m.x = p.x; m.z = p.z; const h = p.gy + (p.v > 5 ? .05 * Math.abs(Math.sin(p.gait * .785)) : 0); m.y = Math.abs(h - m.y) > 3 ? h : m.y + (h - m.y) * Math.min(1, dt * 12); m.yaw = p.yaw; m.tip = 0; m.roll = p.kind === 'penguin' && p.v > .2 ? .13 * Math.sin(p.gait * .785) : 0; m.mesh = p.nod > 0 ? F.strike : p.v > .25 ? F.walk(Math.floor(p.gait)) : F.stand;
        if (p.bit) { const b = p.bit.m; b.hidden = false; b.x = p.x + Math.sin(p.yaw) * .5; b.z = p.z - Math.cos(p.yaw) * .5; b.y = m.y + .42; b.yaw = p.yaw; }
      });
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t >= b.s) { drop(b.m); bits.splice(i, 1); if (b.end) b.end(); } else b.tick(b); }
    }
    /** What the platypus has noticed. */
    function marks(put) { if (!P.has('platypus') || !o.s || o.busy) return; for (const q of o.secrets()) put(q.x, (q.sy ?? (q.sy = o.y(q.x, q.z))) + 1.5, q.z, 'look', q.d > 20 ? q.d + ' m' : ''); }
    function pack() { return list.map((p) => ({ kind: p.kind, u: p.u, name: p.name, home: p.home, out: !!p.out })); }
    function reset() { for (const p of list) hide(p); for (const b of bits) drop(b.m); bits.length = 0; }
    for (const q of Array.isArray(o.saved) ? o.saved.slice(0, HOME) : []) if (q && GOOD[q.kind]) list.push({ kind: q.kind, u: +q.u || 0, name: String(q.name || q.kind), home: Array.isArray(q.home) && q.home.every(Number.isFinite) ? q.home : null, out: !!q.out && out().length < MOST, x: NaN, z: NaN, yaw: 0 }); cleared = !list.length;

    /** All of them on a page: with one, or at home. */
    function panel(close) {
      const el = o.el, n = el('article', 'pc-case pc-pets'), body = el('div', 'pc-case-body'), head = el('header', 'pc-pets-head'), x = el('button', 'pc-x'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Pets'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'; x.onclick = close; head.append(el('h2', '', 'Pets')); n.append(head, x, body);
      const paint = () => {
        body.replaceChildren(el('p', 'pc-pets-say', list.length ? out().length + ' of ' + MOST + ' places at your heels taken.' : 'Nobody has come along yet. Talk to an animal in the street, and ask.'));
        for (const p of list) { const c = el('section', 'pc-m pc-pet' + (p.out ? ' on' : '')), v = el('canvas'), t = el('div'), row = el('div', 'pc-row'), G = GOOD[p.kind]; v.width = v.height = 176; v.setAttribute('aria-hidden', 'true'); try { SH.paint(v, BM.frames(p.kind, p.u, 0, true).stand, { yaw: -.7, pitch: .16 }); } catch (e) { /* no likeness */ }
          const b = el('button', '', p.out ? 'Wait at home' : 'Come along'), z = el('button', '', 'Say goodbye'); b.type = z.type = 'button'; b.onclick = () => { if (!call(p, !p.out)) { b.textContent = 'Three is enough'; return; } paint(); }; z.onclick = () => { if (z.dataset.sure) { release(p); paint(); } else { z.dataset.sure = 1; z.textContent = 'Really, for good?'; } }; row.append(b, z);
          t.append(el('b', '', p.name), el('small', '', p.kind), el('p', '', G.say), row); c.append(v, t); body.append(c); }
        body.append(el('h3', '', 'What they are good for')); const dl = el('dl', 'pc-pets-all'); for (const k of BM.KIN) dl.append(el('dt', '', k), el('dd', '', GOOD[k].word)); body.append(dl);
      }; paint(); return n;
    }
    return P;
  }
  return { create, GOOD, MOST, HOME, slot, step };
});
