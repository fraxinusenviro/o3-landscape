/* PIGEON CITY — THOSE WHO HIT BACK (3.1). A blow no longer only throws people. Some go flying, as ever; some stagger, turn round and say what they think
 * of it; some swing back; and some want to settle it properly, which one may accept: a fight, seen from the side, with health, wind, a guard and a way
 * to lose. All of them are the city's own people on the city's own skeleton (citizens.js), posed as the player's figure is (mayhem.js HOLD).
 *   PigeonBrawl.temper(r, o) → 'thrown' | 'taunt' | 'swing' | 'challenge'    how one takes a blow; r 0–1, o { wild 0–1, hard, odd }: pure, tested
 *   PigeonBrawl.bout(o) → B     two people and the ground between them, no picture: B.step(dt, want) → what happened; B.me, B.foe: pure, tested
 *   PigeonBrawl.create(o) → N   in the city: N.spare(t, q) (cityphysics.js burst), N.tick(dt), N.key(e) → taken, N.attach(d), N.fell(z, …),
 *                               N.struck(e), N.marks(put), N.foes(), N.reset(), N.on (a fight is), N.pack() */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('./mayhem.js') : root.PigeonMayhem, node ? require('../../citizens.js') : root.OzoneCitizens); if (node) module.exports = api; else root.PigeonBrawl = api; })(typeof self === 'object' ? self : this, function (root, MH, CZ) {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k) => k * k * (3 - 2 * k), turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  /* ------------------------------------------------------------------------------------------------ how one takes it */
  /** A hard blow leaves fewer standing; the wilder the city, the more of them swing. */
  function temper(r, { wild = .5, hard = false, odd = false } = {}) {
    const stay = (hard ? .22 : .58) + .14 * wild + (odd ? .12 : 0); if (r >= stay) return 'thrown'; const k = r / stay, taunt = .38 - .2 * wild, swing = .3 + .14 * wild; return k < taunt ? 'taunt' : k < taunt + swing ? 'swing' : 'challenge';
  }

  /* ------------------------------------------------------------------------------------------------ the fight itself */
  /* t: how long it takes, at: when it lands, s · reach, m · hurt, of 100 · push, m/s given to who is struck · cost, of one's wind · stun, s · poise: how much of
   * their footing it takes (none left: they go down) · breaks: a guard does not hold it for long */
  const BLOWS = {
    jab: { t: .36, at: .13, reach: 1.22, hurt: 6, push: 1.6, cost: .07, stun: .24, poise: .15, pose: ['guard', 'jab'] },
    cross: { t: .44, at: .17, reach: 1.26, hurt: 9, push: 2.2, cost: .1, stun: .3, poise: .23, pose: ['guard', 'cross'] },
    swing: { t: .88, at: .47, reach: 1.32, hurt: 19, push: 5.4, cost: .26, stun: .55, poise: .62, breaks: true, pose: ['wind', 'swing'] },
    kick: { t: .82, at: .38, reach: 1.62, hurt: 14, push: 7, cost: .22, stun: .42, poise: .48, pose: ['chamber', 'front'] },
  };
  const NEAR = .82, WALK = 2.1, BACK = 1.7, ROUND = 1.6, PARRY = .17, SLIP = .42, SAFE = .26, DOWN = 1.9;
  const fighter = (q) => ({ x: q.x, z: q.z, vx: 0, vz: 0, hp: q.hp || 100, max: q.hp || 100, wind: 1, poise: 1, power: q.power || 1, act: null, guard: false, raised: -9, stun: 0, hurtAt: '', slip: 0, safe: 0, down: 0, body: null, out: false, gait: 0, go: 0 });
  /** o: { me, foe: { x, z, hp, power }, skill 0–1, free(x, z) → can one stand there, rnd }. want: { along (toward the other), round, guard, slip, act }. */
  function bout(o) {
    const rnd = o.rnd || Math.random, free = o.free || (() => true), me = fighter(o.me), foe = fighter(o.foe), skill = clamp(o.skill ?? .5, 0, 1), B = { me, foe, clock: 0, over: null, step, gap: 0, nx: 0, nz: 1 }, mind = { t: .5, want: {}, see: 0, row: 0 };
    const place = () => { const dx = foe.x - me.x, dz = foe.z - me.z; B.gap = Math.hypot(dx, dz) || 1e-4; B.nx = dx / B.gap; B.nz = dz / B.gap; }; place();
    const able = (f) => !f.out && f.down <= 0 && f.stun <= 0;
    function begin(f, k, said) { const m = BLOWS[k]; if (!m || !able(f) || f.slip > 0 || f.act && f.act.t < f.act.m.t * .72 || f.wind < m.cost * .6) return false; f.act = { k, m, t: 0, done: false }; f.wind = Math.max(0, f.wind - m.cost); f.guard = false; said.push({ type: 'swing', by: f === me ? 'me' : 'foe', k }); return true; }
    function land(a, b, said) {
      const m = a.act.m, which = a.act.k, by = a === me ? 'me' : 'foe', s = a === me ? 1 : -1, say = (how, hurt = 0, more = {}) => said.push({ type: 'blow', by, k: which, how, hurt, ...more }); a.act.done = true;
      if (b.down > 0 || b.out || B.gap > m.reach + .14) return say('missed'); if (b.safe > 0) return say('slipped');
      const closing = Math.max(0, (a.vx - b.vx) * B.nx * s + (a.vz - b.vz) * B.nz * s), force = a.power * (.62 + .38 * a.wind) * (1 + .1 * closing), shove = (k) => { b.vx += B.nx * s * m.push * k; b.vz += B.nz * s * m.push * k; };
      if (b.guard && able(b)) {
        if (B.clock - b.raised < PARRY) { a.stun = .62; a.hurtAt = 'open'; a.act = null; b.wind = Math.min(1, b.wind + .15); return say('parried'); }
        b.wind = Math.max(0, b.wind - m.cost * (m.breaks ? 1.7 : 1.1)); const hurt = m.hurt * force * .16; b.hp = Math.max(1, b.hp - hurt); shove(.55); if (b.wind <= .02) { b.guard = false; b.stun = .75; b.hurtAt = 'open'; return say('broken', hurt); } return say('blocked', hurt);
      }
      const counter = b.act && !b.act.done ? 1.35 : 1, hurt = m.hurt * force * counter; b.hp -= hurt; b.act = null; b.guard = false; b.slip = 0; b.stun = m.stun; b.hurtAt = which === 'kick' ? 'gut' : 'hurt'; b.poise -= m.poise * counter * (.7 + .3 * a.power); shove(1);
      if (b.hp <= 0) { b.hp = 0; b.out = true; B.over = by; return say('hit', hurt, { counter: counter > 1, out: true }); }
      if (b.poise <= 0) { b.poise = 1; b.down = DOWN; b.stun = 0; return say('hit', hurt, { counter: counter > 1, down: true }); } say('hit', hurt, { counter: counter > 1 });
    }
    /** What the other one does: it looks at the gap, at its wind and at what is coming, now and then; the more skill, the more often and the better. */
    function brain(dt) {
      const w = mind.want; w.act = null; w.slip = false; mind.t -= dt; const coming = me.act && !me.act.done && B.gap < me.act.m.reach + .3;
      if (coming && mind.see !== me.act) { mind.see = me.act; const r = rnd(); if (r < .14 + .5 * skill) { w.guard = true; mind.t = me.act.m.at + .18 + .2 * rnd(); } else if (r < .2 + .62 * skill && me.act.m.at > .3) w.slip = true; }
      if (mind.t > 0) return w; mind.t = .16 + (.42 - .28 * skill) * rnd(); w.guard = false; w.round = rnd() < .3 ? (rnd() < .5 ? -.7 : .7) : 0;
      if (me.down > 0 || me.out) { w.along = B.gap < 2 ? -.6 : 0; return w; }
      const tired = foe.wind < .24, open = me.stun > .12 || me.hurtAt === 'open' && me.stun > 0; if (tired && !open) { w.along = B.gap < 2.3 ? -.8 : 0; w.guard = B.gap < 1.7; mind.t += .25; mind.row = 0; return w; }
      if (B.gap > 1.7) { w.along = 1; if (B.gap < 1.85 && rnd() < .1 + .16 * skill) w.act = 'kick'; return w; } w.along = B.gap > 1.14 ? .8 : B.gap < .95 ? -.3 : 0;
      const eager = open ? .95 : me.guard ? .4 : .4 + .34 * skill; if (rnd() < eager) { const r = rnd(); w.act = mind.row === 1 ? 'cross' : mind.row === 2 && r < .6 ? 'swing' : r < .56 || !open && r < .7 ? 'jab' : r < .84 ? 'swing' : 'kick'; mind.row = w.act === 'swing' || w.act === 'kick' ? 0 : (mind.row + 1) % 3; if (mind.row) mind.t = .3 + .1 * rnd(); } else { mind.row = 0; if (rnd() < .3 + .3 * skill) { w.guard = true; mind.t += .3; } } return w;
    }
    function move(f, w, s, dt) {
      const go = able(f) && !(f.act && f.act.t < f.act.m.at) ? 1 : 0, slow = f.guard ? .45 : f.act ? .35 : 1, a = clamp(w.along || 0, -1, 1), r = clamp(w.round || 0, -1, 1); let vx = 0, vz = 0;
      if (f.slip > 0) { const v = -5.2 * ease(clamp(f.slip / SLIP, 0, 1)); vx = B.nx * s * v; vz = B.nz * s * v; } else if (go) { const v = a * (a > 0 ? WALK : BACK) * slow, u = r * ROUND * slow; vx = B.nx * s * v - B.nz * s * u; vz = B.nz * s * v + B.nx * s * u; }
      f.go = Math.hypot(vx, vz); f.gait += f.go * dt * 4.4; vx += f.vx; vz += f.vz; const drag = Math.exp(-6.5 * dt); f.vx *= drag; f.vz *= drag;
      const x = f.x + vx * dt, z = f.z + vz * dt; if (free(x, z)) { f.x = x; f.z = z; } else if (free(x, f.z)) { f.x = x; f.vz *= -.3; } else if (free(f.x, z)) { f.z = z; f.vx *= -.3; } else { f.vx *= -.3; f.vz *= -.3; }
    }
    function step(dt, want = {}) {
      const said = []; if (B.over) return said; B.clock += dt; const W = { me: want, foe: brain(dt) };
      for (const [k, f] of [['me', me], ['foe', foe]]) {
        const w = W[k]; f.safe = Math.max(0, f.safe - dt); f.slip = Math.max(0, f.slip - dt); if (f.stun > 0 && (f.stun -= dt) <= 0) f.hurtAt = ''; if (f.down > 0) { if (!f.body) f.down = Math.max(0, f.down - dt); if (f.down <= 0) f.safe = .5; continue; }
        f.wind = Math.min(1, f.wind + dt * (f.act ? 0 : f.guard ? .13 : .3)); f.poise = Math.min(1, f.poise + dt * .11);
        if (w.slip && able(f) && f.slip <= 0 && f.wind > .12) { f.slip = SLIP; f.safe = SAFE; f.wind -= .12; f.act = null; f.guard = false; said.push({ type: 'slip', by: k }); }
        const up = !!w.guard && able(f) && !f.act && f.slip <= 0 && f.wind > .03; if (up && !f.guard) f.raised = B.clock; f.guard = up; if (w.act) begin(f, w.act, said);
      }
      for (const [f, b] of [[me, foe], [foe, me]]) if (f.act) { f.act.t += dt; if (!f.act.done && f.act.t >= f.act.m.at) land(f, b, said); if (f.act && f.act.t >= f.act.m.t) f.act = null; }
      move(me, W.me, 1, dt); move(foe, W.foe, -1, dt); place(); if (B.gap < NEAR && !(me.down > 0 || foe.down > 0)) { const q = (NEAR - B.gap) / 2, put = (f, s) => { const x = f.x + B.nx * q * s, z = f.z + B.nz * q * s; if (free(x, z)) { f.x = x; f.z = z; } }; put(me, -1); put(foe, 1); place(); }
      return said;
    }
    return B;
  }
  /** How a fighter is held just now (mayhem.js hold): out, 28 numbers. */
  function stance(f, out, clock) {
    const H = MH.hold; if (f.rise > 0) return H(out, 'kneel', 'guard', ease(1 - f.rise), true);
    if (f.act) { const m = f.act.m, t = f.act.t, [w, h] = m.pose, a = m.at; if (t < a * .55) H(out, 'guard', w, ease(t / (a * .55)), true); else if (t < a) H(out, w, h, ease((t - a * .55) / (a * .45)), true); else if (t < a + .09) H(out, h, h, 0, true); else H(out, h, 'guard', ease(clamp((t - a - .09) / (m.t - a - .09), 0, 1)), true); return out; }
    if (f.stun > 0) { const k = clamp(f.stun / .3, 0, 1); return H(out, 'guard', f.hurtAt === 'gut' ? 'gut' : f.hurtAt === 'open' ? 'open' : 'hurt', ease(k), true); }
    if (f.slip > 0) return H(out, 'guard', 'slip', Math.sin(Math.PI * clamp(f.slip / SLIP, 0, 1)), true);
    f.up = clamp((f.up || 0) + (f.guard ? .16 : -.12), 0, 1); H(out, 'guard', 'block', ease(f.up), true); const b = Math.sin(clock * 5.4), g = Math.sin(f.gait), k = clamp(f.go / 1.4, 0, 1); out[24] += .014 * b; out[0] += .05 * b; out[4] += .05 * Math.sin(clock * 5.4 + 1); out[16] += .15 * g * k; out[17] += .05 * Math.max(0, g) * k; out[20] -= .15 * g * k; out[21] += .05 * Math.max(0, -g) * k; return out;
  }

  /* ------------------------------------------------------------------------------------------------ what they say */
  const SAY = {
    taunt: ['Is that all? I’ve had worse from a turnstile.', 'My nan hits harder. She’s a lamp post.', 'Ow! That was my THINKING side!', 'Go on, tell the pigeons what you did.', 'You punch like a parking ticket.', 'I felt a draught. Was that you?', 'Everybody saw that. EVERYBODY.', 'Weak wrist. Weak shoes. Weak horoscope.', 'Do it again, I dare you. No, don’t.', 'I’m going to describe you to a sketch artist. Unkindly.'],
    swing: ['Right. RIGHT.', 'You want some of this?', 'I was having a NICE day!', 'Hold my umbrella!', 'That’s it. That’s the last one.'],
    dare: ['You and me. Right here. Properly.', 'Put them up. I’ve been to two classes.', 'I challenge you, in front of that bin.', 'Square up, then. I’ve cancelled my afternoon.', 'No running. A fight. With a beginning and an end.'],
    again: ['Oh, we are doing this!', 'Good. GOOD.', 'I accept your rudeness!'], jeer: ['Thought so.', 'Walk away! Like the bus did!', 'Coward! Nice coat, though.', 'I’ll tell them I won.'], off: ['I’m writing to the council.', 'I know people. Tall people.', 'Worst Tuesday yet.', 'I’m fine. I’m FINE.'],
    won: ['And tell your friends!', 'Best out of one!', 'I’d like to thank the bin.', 'Next!'], gloat: ['Stay down, it’s nice down there.', 'Up you get. I’m not done.'],
  };
  const NICK = { m: ['Big Tomasz', 'Lorne from Billing', 'Dockside Phil', 'Merv the Lid', 'Quiet Anton', 'Uncle Gus', 'Two-Hats Barry', 'Desmond Oh'], f: ['Iron Bernadette', 'Mrs. Pawlak', 'Dot from Nights', 'Elbows McGraw', 'Aunt Carol', 'Slippery Joan', 'Trish “No” Tran', 'Marguerite'], '': ['Somebody', 'The Other One'] };

  /* ------------------------------------------------------------------------------------------------ in the city */
  /** o: movers’ neighbours as play.js lends them: rnd, el, y(x, z), free(x, z, r), pay, note, banner, bubble(z, text), push(x, z, t), chime, wild (0–1), me, saved,
   *  and s, render, busy as they are now. */
  function create(o) {
    const rnd = o.rnd, el = o.el, pick = (L) => L[Math.floor(rnd() * L.length) % L.length], sound = (n) => { const A = root.OzoneAudio; if (A && A.effect) A.effect(n); }, men = [], st = { won: 0, lost: 0, ...(o.saved || {}) };
    let clock = 0, F = null, U = null, dare = null, health = 100, last = -9, lull = 0, blockHeld = false, slipAsked = false, actAsked = null, combo = 0, comboAt = -9;
    const N = { men, spare, tick, key, attach, fell, struck, marks, foes, reset, decline: () => decline(dare), pack: () => ({ won: st.won, lost: st.lost }), get on() { return !!F; }, get fight() { return F; }, get dare() { return dare; }, accept, start: accept };
    const PH = () => o.physics || root.OzoneCityPhysics, life = () => o.render && o.render.life, spot = (x, z) => o.free(x, z, .42), dist = (m) => Math.hypot(m.x - o.s.x, m.z - o.s.z), toMe = (m) => Math.atan2(o.s.x - m.x, -(o.s.z - m.z));
    const list = () => { o.render.fighters = men.length ? men : null; };
    /** Somebody the street has just let go of, as one of ours. */
    function join(t, q, mood) {
      const k = CZ.of(t.variant || 0), who = CZ.CAST[k] || {}, odd = who.odd, m = { man: true, k: k < 0 ? Math.floor(rnd() * 60) : k, variant: t.variant, x: t.x, z: t.z, y: o.y(t.x, t.z), yaw: t.h + Math.PI / 2, up: 0, tall: 2.25, gy: 0, hold: new Float32Array(28), phase: -1, gait: 0, state: 'reel', mood, t: 0, said: 0, blows: 0, grit: 2 + Math.floor(rnd() * 2), vx: q.nx * Math.min(5, q.v * .5), vz: q.nz * Math.min(5, q.v * .5), hot: true, odd: !!odd, name: t.ref && t.ref.o && t.ref.o.who && t.ref.o.who.name || (odd ? pick(odd.names) : pick(NICK[who.sex || ''] || NICK[''])), swing: null };
      m.gy = m.y; men.push(m); list(); return m;
    }
    /** Whether somebody struck stays on their feet: then they are ours, and the street no longer has them. */
    function spare(t, q) {
      if (F || men.length > 3 || !o.s || o.s.mode !== 'walk' || t.sit || !t.ref || !t.ref.o || t.ref.o.script || !life()) return false; /* one of the game's own (play.js settle) is not for this; that somebody has a name, from having been looked at (islandflight.js), says nothing */ const k = CZ.of(t.variant || 0), mood = temper(rnd(), { wild: o.wild, hard: q.v > 11.5, odd: !!(CZ.CAST[k] && CZ.CAST[k].odd) }); if (mood === 'thrown') return false;
      life().remove(t.ref); const m = join(t, q, mood); o.bubble(m, pick(mood === 'taunt' ? SAY.taunt : mood === 'swing' ? SAY.swing : SAY.dare)); m.said = clock; return true;
    }
    const drop = (m) => { const i = men.indexOf(m); if (i >= 0) men.splice(i, 1); if (dare === m) dare = null; list(); };
    /** Off their feet, and one of the loose bodies from now on (cityphysics.js): nobody's, unless `keep`. */
    function hurl(m, vx, vy, vz, keep) { const L = o.render.loose; if (!L || !PH()) { if (!keep) drop(m); return null; } const b = PH().rigid('person', m.x, m.y, m.z, m.yaw - Math.PI / 2, { variant: m.variant, phase: -1.45 }); b.v = [vx, vy, vz]; const k = Math.hypot(vx, vy, vz); b.w = [vz * .5 + (rnd() - .5) * k * .5, (rnd() - .5) * k * .4, -vx * .5 + (rnd() - .5) * k * .5]; L.add([b]); if (!keep) drop(m); return b; }
    /** Struck again, by a fist, a pet or something larger (play.js fell). */
    function fell(m, vx, vz, vy) {
      if (F && F.m === m) return; const v = Math.hypot(vx, vz); if (v < 12 && m.state === 'dare') { accept(m); return; } if (v < 12 && v > 0 && --m.grit > 0) { m.state = 'reel'; m.t = 0; m.vx = vx * .5; m.vz = vz * .5; if (m.mood === 'taunt') m.mood = rnd() < .5 ? 'swing' : 'challenge'; o.bubble(m, pick(SAY.again)); return; }
      hurl(m, vx * 1.1, Math.max(2.4, vy), vz * 1.1);
    }
    function foes() { return men.filter((m) => !(F && F.m === m) && m.state !== 'gone').map((m) => ({ z: m, hot: m.mood === 'swing', hurt() { o.pay(m.state === 'gone' ? 20 : 35, 'One who hit back', 'mayhem'); } })); }

    /* ---- on the street */
    function go(m, a, v, dt) { let best = a, top = -9; for (const d of [0, .5, -.5, 1.1, -1.1, 2, -2]) { const s = (spot(m.x + Math.sin(a + d) * .8, m.z - Math.cos(a + d) * .8) ? 2 : 0) - Math.abs(d) * .4; if (s > top) { top = s; best = a + d; } } const x = m.x + Math.sin(best) * v * dt, z = m.z - Math.cos(best) * v * dt; if (spot(x, z)) { m.x = x; m.z = z; m.gait = (m.gait + v * dt * TAU / (1.46 + (v > 2.4 ? 1 : 0))) % TAU; m.phase = m.gait; return best; } m.phase = -1; return a; }
    const face = (m, a, dt, k = 8) => { m.yaw = turnTo(m.yaw, a, Math.min(1, dt * k)); };
    function shown(m, a, b, k, feet = true) { MH.hold(m.hold, a, b, k, feet); }
    function street(m, dt) {
      m.t += dt; const d = dist(m), walk = o.s.mode === 'walk' && !o.s.down; m.phase = -1; if (!(m.look > clock)) { m.look = clock + .1; m.gy = m.y = o.y(m.x, m.z); const c = o.render.hitBy && o.render.hitBy(m.x, m.z, m.y); if (c && c.closing > 2.6) { hurl(m, c.vx * .9, 1 + c.closing * .22, c.vz * .9); return; } if (c && c.depth > 0 && spot(m.x + c.nx * c.depth, m.z + c.nz * c.depth)) { m.x += c.nx * c.depth; m.z += c.nz * c.depth; } }
      const speak = (L, every) => { if (clock - m.said > every) { m.said = clock + rnd(); o.bubble(m, pick(L)); } };
      if (m.state === 'reel') { const k = Math.exp(-5 * dt), x = m.x + m.vx * dt, z = m.z + m.vz * dt; if (spot(x, z)) { m.x = x; m.z = z; } m.vx *= k; m.vz *= k; face(m, toMe(m), dt, 5); shown(m, 'hurt', m.mood === 'taunt' ? 'wide' : 'guard', ease(clamp((m.t - .25) / .5, 0, 1))); if (m.t > .8) { m.state = m.mood === 'taunt' ? 'taunt' : m.mood === 'swing' ? 'swing' : 'dare'; m.t = 0; } return; }
      if (m.state === 'leave' || !walk && m.state !== 'leave') {
        if (m.state !== 'leave') { if (o.s.mode === 'walk') { shown(m, 'wide', 'beckon', .5 + .5 * Math.sin(clock * 3)); face(m, toMe(m), dt); if (!m.gloat) { m.gloat = true; o.bubble(m, pick(SAY.gloat)); } return; } m.state = 'leave'; m.t = 0; }
        if (dare === m) dare = null; const a = m.away ?? (m.away = toMe(m) + Math.PI); m.away = turnTo(a, go(m, a, 1.45, dt), Math.min(1, dt * 3)); face(m, m.away, dt); m.hold = null; if (d > 55 || m.t > 50 || m.t > 12 && d > 24 && !seen(m)) drop(m); return;
      }
      if (!m.hold) m.hold = new Float32Array(28); face(m, toMe(m), dt);
      if (m.state === 'taunt') { if (d > 5.5) { go(m, toMe(m), 2.6, dt); } const c = (m.t * .55) % 3, [a, b] = c < 1 ? ['wide', 'wide2'] : c < 2 ? ['beckon', 'beckon2'] : ['shake', 'shake2']; shown(m, a, b, .5 + .5 * Math.sin(clock * (c < 2 ? 5 : 11)), m.phase < 0); speak(SAY.taunt, 3.6); if (m.t > 15 || d > 30) { m.state = 'leave'; m.t = 0; o.bubble(m, pick(SAY.off)); } return; }
      if (m.state === 'swing') {
        if (m.swing) { const w = m.swing; w.t += dt; stance({ act: w }, m.hold, clock); if (!w.done && w.t >= w.m.at) { w.done = true; m.blows++; if (d < w.m.reach + .35 && walk) { const a = toMe(m); o.push(Math.sin(a), -Math.cos(a), w.k === 'swing' ? .26 : .13); hurtMe(w.m.hurt, m); } } if (w.t >= w.m.t) { m.swing = null; m.wait = .25 + .7 * rnd(); } return; }
        m.wait = (m.wait || 0) - dt; if (d > 1.12) go(m, toMe(m), d > 4 ? 4.6 : 3, dt); shown(m, 'guard', 'guard', 0, m.phase < 0); m.hold[24] += .014 * Math.sin(clock * 5.4); if (d < 1.3 && m.wait <= 0) { const k = m.blows % 3 === 2 ? 'swing' : m.blows % 3 ? 'cross' : 'jab'; m.swing = { k, m: BLOWS[k], t: 0, done: false }; sound('swing'); }
        if (m.blows > 4 || m.t > 14 || d > 26) { m.t = 0; m.blows = 0; if (d < 12 && rnd() < .55) { m.state = 'dare'; m.said = clock; o.bubble(m, pick(SAY.dare)); } else { m.state = 'leave'; o.bubble(m, pick(SAY.off)); } } return;
      }
      if (m.state === 'dare') { dare = dare || m; if (d > 3) go(m, toMe(m), d > 6 ? 3.6 : 1.8, dt); else if (d < 1.9) go(m, toMe(m) + Math.PI, 1.2, dt); const c = (m.t * .4) % 2 < 1; shown(m, c ? 'guard' : 'beckon', c ? 'guard' : 'beckon2', .5 + .5 * Math.sin(clock * 5), m.phase < 0); if (c) m.hold[24] += .02 * Math.sin(clock * 6); speak(SAY.dare, 5); if (m.t > 24 || d > 22) decline(m); }
    }
    const seen = (m) => { const v = o.render.view; return !v || (m.x - v.x) * Math.sin(v.yaw) - (m.z - v.z) * Math.cos(v.yaw) > 0; };
    function hurtMe(n, m) { health -= n; lull = 6; sound('blow'); o.quake && o.quake(.35); if (health <= 0) { health = 60; const a = m.yaw; o.render.throw && o.render.throw([Math.sin(a) * 4.5, 3, -Math.cos(a) * 4.5], { kind: 'fist', speed: 5 }); o.note(m.name + ' puts you on your back.'); } }
    function decline(m) { if (!m || m.state !== 'dare') return; m.state = 'leave'; m.t = 0; dare = null; o.bubble(m, pick(SAY.jeer)); }

    /* ---- the fight */
    function accept(m = dare) {
      if (!m || F || !o.s || o.s.mode !== 'walk' || o.s.down || o.busy) return false; const s = o.s, odd = m.odd; dare = null; m.state = 'fight'; m.swing = null; if (!m.hold) m.hold = new Float32Array(28); m.phase = -1;
      const B = bout({ rnd, skill: clamp(.22 + .3 * rnd() + .22 * o.wild + st.won * .035, .15, .92), free: (x, z) => o.free(x, z, .4), me: { x: s.x, z: s.z, hp: 100, power: 1 }, foe: { x: m.x, z: m.z, hp: Math.round(72 + 38 * rnd() + (odd ? 40 : 0)), power: .8 + .3 * rnd() + (odd ? .2 : 0) } });
      F = { m, B, t: 0, side: 0, was: { see: s.seeWalker }, hold: new Float32Array(28), done: 0, shake: 0, cam: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, k: 0 }, set: false }; actAsked = null; slipAsked = blockHeld = false; combo = 0; s.still = true; s.seeWalker = true; s.speed = 0; for (const q of men.slice()) if (q !== m && q.state !== 'leave') { q.state = 'leave'; q.t = 0; }
      if (U) { U.box.hidden = false; U.you.textContent = o.me && o.me.name || 'You'; U.them.textContent = m.name; U.say.textContent = 'Fight!'; } o.d && o.d.classList.add('fighting'); o.chime && o.chime(1); return true;
    }
    function done(how) { const s = o.s, f = F; if (!f) return; F = null; s.seeWalker = f.was.see; if (!s.down) s.still = false; s.fist = null; s.orbit = 0; o.render.keepOff = null; if (U) U.box.hidden = true; o.d && o.d.classList.remove('fighting'); f.cam.out = true; s.cam = f.cam; last = clock; health = 100; if (how === 'left' && men.includes(f.m)) { f.m.state = 'leave'; f.m.t = 0; f.m.away = null; delete f.m.away; o.bubble(f.m, pick(SAY.jeer)); } }
    /** The player has been knocked off their feet by something: in a fight that counts. → whether it was told here. */
    function struck(e) {
      if (!F) return false; if (e.kind === 'up') { F.B.me.body = null; F.B.me.down = 0; F.B.me.safe = .6; F.B.me.x = o.s.x; F.B.me.z = o.s.z; if (F.over) return true; o.s.still = true; o.s.seeWalker = true; return true; }
      if (e.kind === 'fist') return true; const me = F.B.me; me.body = true; me.down = 9; me.act = null; me.hp = Math.max(1, me.hp - 30); if (U) U.say.textContent = 'The traffic has joined in'; return true;
    }
    /** Where it is seen from: square to the two of them, on the side with the room, and no nearer than it must be. */
    function look(dt) {
      const { B, cam } = F, mx = (B.me.x + B.foe.x) / 2, mz = (B.me.z + B.foe.z) / 2, v = o.render.view, wide = clamp(1.55 / (v && v.asp || 1.6), .92, 2), want = (2.9 + B.gap * .62) * wide, room = (e) => { let d = .8; for (; d < want; d += .35) if (!o.free2(mx - B.nz * e * d, mz + B.nx * e * d, .25)) break; return Math.min(want, d - .3); };
      if (!F.side) F.side = room(1) + (v && ((v.x - mx) * -B.nz + (v.z - mz) * B.nx) > 0 ? .8 : 0) > room(-1) ? 1 : -1; if (!(F.see > clock)) { F.see = clock + .15; F.room = room(F.side); if (F.room < 1.7 && room(-F.side) > F.room + .8) { F.side = -F.side; F.room = room(F.side); } }
      const e = F.side, d = Math.max(1.4, F.room), x = mx - B.nz * e * d, z = mz + B.nx * e * d, gy = o.y(mx, mz), y = Math.max(gy + 1.28 + .05 * d, o.y(x, z) + .5), yaw = Math.atan2(mx - x, -(mz - z)), pitch = Math.atan2(gy + 1.02 - y, d), k = F.set ? 1 - Math.exp(-4.5 * dt) : 1; F.set = true;
      cam.x += (x - cam.x) * k; cam.y += (y - cam.y) * k; cam.z += (z - cam.z) * k; cam.yaw = turnTo(cam.yaw, yaw, k); cam.pitch += (pitch - cam.pitch) * k; cam.k = Math.min(1, cam.k + dt * 1.8); F.shake = Math.max(0, F.shake - dt * 3); if (F.shake > 0 && !F.calm) { cam.y += Math.sin(clock * 71) * F.shake * .03; cam.x += Math.sin(clock * 57) * F.shake * .03; }
      o.s.cam = cam;
    }
    /** What the hands ask for, turned into toward, away and round by where it is seen from. */
    function wants() {
      const a = o.s.ask || {}, c = F.cam, B = F.B, x = Math.cos(c.yaw) * (a.side || 0) + Math.sin(c.yaw) * (a.forward || 0), z = Math.sin(c.yaw) * (a.side || 0) - Math.cos(c.yaw) * (a.forward || 0), w = { along: x * B.nx + z * B.nz, round: -x * B.nz + z * B.nx, guard: blockHeld || !!a.fast || (a.lift || 0) < 0, slip: slipAsked, act: actAsked }; slipAsked = false; actAsked = null; return w;
    }
    const WORDS = { blocked: 'Blocked', parried: 'Turned aside!', broken: 'Guard broken!', slipped: 'Missed', missed: '' };
    function fight(dt) {
      const f = F, { B, m } = f, s = o.s; f.t += dt; if (s.mode !== 'walk') { done('left'); return; }
      const said = f.t < .7 || f.over ? [] : B.step(dt, B.me.down > 0 ? {} : wants());
      for (const e of said) {
        if (e.type === 'swing') sound('swing'); if (e.type !== 'blow') continue; const mine = e.by === 'me', to = mine ? B.foe : B.me, sg = mine ? 1 : -1; if (e.how === 'hit') { sound('blow'); f.shake = Math.max(f.shake, e.k === 'swing' || e.k === 'kick' ? 1 : .4); } else if (e.how === 'blocked' || e.how === 'broken' || e.how === 'parried') sound('swing');
        if (U && (e.down || e.out || e.counter || WORDS[e.how])) { U.say.textContent = e.out ? (mine ? 'Down and out!' : 'You are out') : e.down ? (mine ? m.name + ' goes down' : 'You go down') : e.counter ? (mine ? 'Caught mid-swing!' : 'Caught you mid-swing') : WORDS[e.how]; f.words = clock; }
        if (e.down || e.out) { const k = e.out ? 6.5 : 3.6, up = e.out ? 4.2 : 2.4, vx = B.nx * sg * k, vz = B.nz * sg * k; if (mine) { m.x = to.x; m.z = to.z; to.body = hurl(m, vx, up, vz, !e.out); to.t = 0; if (!e.out && to.body) m.hidden = true; } else { s.x = to.x; s.z = to.z; s.still = false; to.body = o.render.throw && o.render.throw([vx, up, vz], { kind: 'fist', speed: k }) ? true : null; } }
        if (e.out) finish(mine);
      }
      // The other one, up off the ground again: where they lie, once they lie still.
      const q = B.foe; if (q.body && !q.out) { const b = q.body; q.t += dt; q.x = b.c[0]; q.z = b.c[2]; b.age = 0; if (q.t > 1.2 && (b.asleep || Math.hypot(...b.v) < .6) || q.t > 5) { const L = o.render.loose.bodies, i = L.indexOf(b); if (i >= 0) L.splice(i, 1); let x = q.x, z = q.z; for (let r = 0, ok = false; r < 9 && !ok; r += .5) for (let a = 0; a < 12; a++) { const X = q.x + Math.cos(a * TAU / 12) * r, Z = q.z + Math.sin(a * TAU / 12) * r; if (o.free(X, Z, .42)) { x = X; z = Z; ok = true; break; } } q.x = x; q.z = z; q.body = null; q.down = .75; q.rise = 1; m.hidden = false; } }
      if (q.rise > 0) q.rise = Math.max(0, q.rise - dt / .75);
      if (!f.over || B.over === 'foe') { if (!q.out) { m.x = q.x; m.z = q.z; m.gy = m.y = o.y(m.x, m.z); const a = Math.atan2(B.me.x - m.x, -(B.me.z - m.z)); m.yaw = turnTo(m.yaw, a, Math.min(1, dt * 12)); if (f.over) shown(m, 'cheer', 'cheer2', .5 + .5 * Math.sin(clock * 7)); else stance(q, m.hold, clock); } }
      if (!s.down) { if (!f.over || B.over === 'me') { const X = B.me.x, Z = B.me.z; s.x = X; s.z = Z; s.y = o.y(X, Z) + 1.7; s.yaw = turnTo(s.yaw, Math.atan2(q.x - X, -(q.z - Z)), Math.min(1, dt * 12)); s.speed = 0; } if (f.over && B.over === 'me') MH.hold(f.hold, 'cheer', 'cheer2', .5 + .5 * Math.sin(clock * 7), true); else stance(B.me, f.hold, clock); s.fist = f.hold; } else if (B.me.body) { B.me.x = s.x; B.me.z = s.z; }
      look(dt); s.pitch += (-.09 - s.pitch) * Math.min(1, dt * 3); o.render.keepOff = [[(B.me.x + q.x) / 2, (B.me.z + q.z) / 2, 2.4]];
      if (U) { const left = Math.cos(f.cam.yaw) * B.nx + Math.sin(f.cam.yaw) * B.nz > 0; if (U.top.classList.contains('swap') === left) U.top.classList.toggle('swap', !left); const set = (e, k) => { const v = 'scaleX(' + clamp(k, 0, 1).toFixed(3) + ')'; if (e.style.transform !== v) e.style.transform = v; }; set(U.hp, B.me.hp / B.me.max); set(U.wind, B.me.wind); set(U.hp2, q.hp / q.max); set(U.wind2, q.wind); if (f.words && clock - f.words > 1.3) { f.words = 0; U.say.textContent = ''; } else if (!f.words && f.t > 1 && !f.over && U.say.textContent === 'Fight!') U.say.textContent = ''; }
      if (f.over && (f.done += dt) > 2.6 && !s.down) done('over'); else if (!f.over && B.gap > 14) done('left');
    }
    function finish(won) {
      F.over = true; if (won) { st.won++; const n = 150 + Math.round(F.B.foe.max) + (F.m.odd ? 150 : 0); o.pay(n, 'Won a fight with ' + F.m.name, 'mayhem'); o.chime && o.chime(2); o.won && o.won(F.m); } else { st.lost++; setTimeout(() => o.bubble(F ? F.m : { x: 0, z: 0 }, pick(SAY.won)), 500); o.note(F.m.name + ' has won. They were gracious for almost a second.'); }
    }

    /* ---- each frame, the keys and the screen */
    function tick(dt) {
      clock += dt; const s = o.s; if (!s || !o.render) return; lull = Math.max(0, lull - dt); if (!lull) health = Math.min(100, health + dt * 9);
      for (const m of men.slice()) if (!(F && F.m === m)) street(m, dt); if (F) fight(dt); else if (s.cam && s.cam.out) { s.cam.k -= dt * 2; if (s.cam.k <= 0) s.cam = null; }
      if (dare && (dare.state !== 'dare' || !men.includes(dare))) dare = null; if (U) { const on = !!dare && !F && !o.busy && dist(dare) < 9; if (U.dare.hidden === on) U.dare.hidden = !on; if (on && U.who.textContent !== dare.name) U.who.textContent = dare.name; }
    }
    const punch = () => { combo = clock - comboAt < .9 ? combo + 1 : 0; comboAt = clock; return combo % 2 ? 'cross' : 'jab'; };
    function key(e) {
      if (!F) { if (dare && U && !U.dare.hidden) { if (e.code === 'KeyE') { accept(); return true; } if (e.code === 'KeyX') { decline(dare); return true; } } return false; }
      if (e.code === 'Escape') { if (!e.repeat) done('left'); return true; } if (e.repeat) return ['KeyF', 'KeyR', 'KeyG', 'Space'].includes(e.code); if (e.code === 'KeyF' || e.code === 'KeyJ') actAsked = punch(); else if (e.code === 'KeyR' || e.code === 'KeyK') actAsked = 'swing'; else if (e.code === 'KeyG' || e.code === 'KeyL') actAsked = 'kick'; else if (e.code === 'Space') slipAsked = true; else return ['KeyC', 'KeyT', 'KeyP', 'KeyV', 'KeyM', 'KeyI', 'Digit1', 'Digit2', 'Digit4', 'Tab'].includes(e.code); return true;
    }
    function marks(put) { for (const m of men) if (m.state === 'swing' && !F) put(m.x, m.y + 2.2, m.z, 'foe', ''); else if (m.state === 'dare') put(m.x, m.y + 2.3, m.z, 'foe', dist(m) < 30 ? m.name : ''); }
    function attach(d) {
      o.d = d; U = {}; const icon = (p) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + p + '"/></svg>', focus = () => d.querySelector('.scene')?.focus({ preventScroll: true }), but = (cls, text, k, fn) => { const b = el('button', cls); b.type = 'button'; b.append(el('b', '', text)); if (k) b.append(el('i', '', k)); if (fn) b.onclick = () => { fn(); focus(); }; return b; };
      U.dare = el('div', 'pc-dare'); U.dare.hidden = true; U.dare.setAttribute('role', 'group'); const p = el('p'); U.who = el('b'); p.append(U.who, el('span', '', ' wants to fight you')); U.dare.append(p, but('go', 'Accept', 'E', () => accept()), but('', 'Not today', 'X', () => decline(dare)));
      U.box = el('div', 'pc-bout'); U.box.hidden = true; const side = (cls) => { const b = el('div', 'pc-side ' + cls), n = el('b'), h = el('span', 'hp'), w = el('span', 'wind'), hi = el('i'), wi = el('i'); h.append(hi); w.append(wi); b.append(n, h, w); return [b, n, hi, wi]; }; const [a, n1, h1, w1] = side('you'), [c, n2, h2, w2] = side('them'); Object.assign(U, { you: n1, hp: h1, wind: w1, them: n2, hp2: h2, wind2: w2 }); U.say = el('p', 'pc-bout-say'); U.say.setAttribute('role', 'status');
      const top = U.top = el('div', 'pc-bout-top'); top.append(a, U.say, c); const tap = (cls, text, k, fn) => { const b = but('pc-blow ' + cls, text, k); b.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); }); b.onclick = (e) => { if (!e.detail) fn(); }; return b; }, hold = tap('guard', 'Block', 'Shift', () => { blockHeld = true; }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) hold.addEventListener(t, () => { blockHeld = false; });
      const keys = el('div', 'pc-blows'); keys.append(tap('jab', 'Punch', 'F', () => { actAsked = punch(); }), tap('swing', 'Swing', 'R', () => { actAsked = 'swing'; }), tap('kick', 'Kick', 'G', () => { actAsked = 'kick'; }), hold, tap('slip', 'Dodge', 'Space', () => { slipAsked = true; }), tap('quit', 'Walk away', 'Esc', () => done('left'))); U.box.append(top, keys); d.append(U.dare, U.box);
    }
    function reset() { if (F) done('reset'); men.length = 0; dare = null; if (o.render) o.render.fighters = o.render.keepOff = null; if (o.s) o.s.cam = null; }
    return N;
  }
  return { create, temper, bout, stance, BLOWS, SAY, NICK };
});
