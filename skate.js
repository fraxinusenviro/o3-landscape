/* OZONE — A SKATEBOARD (4.7): one more way of getting about a city on foot, and what there is to ride it on.
 *
 * THE RIDES   A kicker, a quarter pipe and a half pipe (citywear.js draws them) were boxes one walked round. Each now has the height of
 *             its top at every point of its footprint, and whoever is on foot goes up it and over (islandtravel.js ramp, rampHit);
 *             cityworks.js keeps the footprint as a block with `ride`. A skate park, one to a town, is laid here: a concrete pad with a
 *             quarter pipe at each end, a funbox with a rail down it, a ledge, a kicker and a flat rail (props, place).
 * THE GOING   Pure arithmetic over a run B: pushing, rolling, carving, the drag of grass and gravel, the pull of a slope, a foot dragged
 *             to stop (roll); leaving the ground off a lip with the speed one had up it (launch); what is done in the air (pop, flip,
 *             shove, airStep), along a rail (grinds) and on two wheels (manual); how it is come down from (land), and what a row of
 *             tricks is worth (add, bank). How the rider stands (pose: citizens.js uTalk and uHold, as a game's fists are) and which
 *             way they and the board are turned (frame, figureAxes, boardAxes).
 * THE RIDER   create(o): what games/pigeoncity/play.js lends it → the keys, the buttons for a thumb, the words on the screen, the
 *             board under the feet (render.movers) and the points (score.js). The traveller's step asks it how one goes (s.ride).
 *
 *   OzoneSkate.RIDES, ride(q) → { top(x, z), rails, ring, … } or null · props(H) · place(X) · quarter(d, R)
 *   OzoneSkate.run() → B · roll(B, c, dt) → the turn · launch(B, c) · pop · flip · shove · airStep · airName · land · add · bank · bail
 *   OzoneSkate.pose(B, c, out) · frame · figureAxes · boardAxes · board(WK, K) · rails(blocks, base) · grab(rails, p) · create(o) */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneSkate = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const TAU = Math.PI * 2, PI = Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (dt, r) => 1 - Math.exp(-r * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };

  /* ------------------------------------------------------------------------------------------------------ the rides
   * A quarter pipe is an arc of ARC radians (citywear.js quarter: 1.2) and a deck behind its lip. Heights are over the ground at
   * the thing's own middle; x and z are its own (z as the maker's: the foot of a ramp looks to +z). */
  const ARC = 1.2, lip = (R) => R * Math.sin(ARC), crest = (R) => R * (1 - Math.cos(ARC));
  /** A quarter pipe d metres in from its foot: how high, or −1 past its deck. */
  const quarter = (d, R, deck = .7) => (d <= 0 ? 0 : d <= lip(R) ? R - Math.sqrt(R * R - d * d) : d <= lip(R) + deck + 1e-6 ? crest(R) + .03 : -1);
  const PARK = { L: 13, W: 8, P: .3, R: 2.2, foot: 9, skirt: 1.2 }, lift = (q) => (q.extra && q.extra.lift) || 0;
  const RIDES = {
    ramp: { high: 1.1,
      box: (q) => (q.h < .4 ? [-.6, .6, -.94, .9] : [-1.3, 1.3, -lip(1.5) - .7, 0]),
      top: (x, z, q) => (q.h < .4 ? .46 * Math.min(1, (.9 - z) / 1.8) : quarter(-z, 1.5)),
      rails: (q) => (q.h < .4 ? [] : [[-1.3, -lip(1.5), 1.3, -lip(1.5), crest(1.5) + .03]]) },
    halfpipe: { high: 1.3,
      box: () => [-1.9, 1.9, -1.3 - lip(1.9) - .7, 1.3 + lip(1.9) + .7],
      top: (x, z) => (Math.abs(z) <= 1.3 ? .03 : quarter(Math.abs(z) - 1.3, 1.9)),
      rails: () => [-1, 1].map((e) => [-1.9, e * (1.3 + lip(1.9)), 1.9, e * (1.3 + lip(1.9)), crest(1.9) + .03]) },
    /* The park: its pad P over the ground (and `lift` more, where the ground is not level), a skirt down its long sides, a quarter
     * pipe across each end, and in the middle a funbox; a ledge and a kicker to the sides. */
    skatepark: { high: 2,
      box: () => [-PARK.L, PARK.L, -PARK.W, PARK.W],
      top(x, z, q) {
        const { L, W, P, R, foot, skirt } = PARK, up = lift(q), ax = Math.abs(x), az = Math.abs(z); if (ax >= foot) return up + P + quarter(ax - foot, R, L - foot - lip(R));
        let h = (up + P) * Math.min(1, (W - az) / skirt); if (az > W - skirt) return h;
        h += .9 * clamp(Math.min((3 - ax) / 2, (2.5 - az) / 1.2), 0, 1); if (x >= 3.5 && x <= 8 && z >= 4.6 && z <= 5.6) h += .42; if (x >= 4.5 && x <= 6.3 && z >= -6 && z <= -4.2) h += .5 * (x - 4.5) / 1.8; return h;
      },
      rails(q) { const { W, P, R, foot } = PARK, y = lift(q) + P, e = foot + lip(R); return [[e, -W, e, W, y + crest(R) + .03], [-e, -W, -e, W, y + crest(R) + .03], [3.5, 4.6, 8, 4.6, y + .42], [3.5, 5.6, 8, 5.6, y + .42], [-8, -5, -3, -5, y + .42], [-1.4, 0, 1.4, 0, y + 1.28]]; } },
  };
  /** One of them where it stands (q: a thing of cityworks.js: kind, x, z, yaw, h, extra) → its footprint and its top, or null.
   *  top(X, Z): how high it stands there over the ground at (ox, oz), −1 off it; rails: [ax, az, bx, bz, y] in the world. */
  function ride(q) {
    const K = RIDES[q.kind]; if (!K) return null; const c = Math.cos(q.yaw || 0), s = Math.sin(q.yaw || 0), [x0, x1, z0, z1] = K.box(q), at = (x, z) => [q.x + x * c - z * s, q.z + x * s + z * c];
    const ring = [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]; ring.push(ring[0].slice()); const m = at((x0 + x1) / 2, (z0 + z1) / 2);
    return { kind: q.kind, ring, x: m[0], z: m[1], ox: q.x, oz: q.z, w: x1 - x0, depth: z1 - z0, height: K.high + lift(q),
      top(X, Z) { const dx = X - q.x, dz = Z - q.z, x = dx * c + dz * s, z = dz * c - dx * s; return x < x0 || x > x1 || z < z0 || z > z1 ? -1 : K.top(x, z, q); },
      rails: K.rails(q).map(([ax, az, bx, bz, y]) => [...at(ax, az), ...at(bx, bz), y]) };
  }

  /** The park's shape, for cityworks.js's maker (H: its skins and colours). */
  function props({ K, GALV, CONC }) {
    const pale = CONC.map((v) => Math.min(1, v * 1.06)), dark = CONC.map((v) => v * .82), side = CONC.map((v) => v * .66);
    return {
      skatepark(M, h, extra) {
        const { L, W, P, R, foot, skirt } = PARK, g0 = M.drop(0, 0), y = g0 + ((extra && extra.lift) || 0) + P, low = g0 - 2.6, n = 8, xe = foot + lip(R), ye = y + crest(R) + .03, zi = W - skirt;
        // a face that looks the way it is meant to, whichever way its corners were given
        const F = (Q, col, out, skin = K.concrete) => { const a = Q[0], b = Q[1], d = Q[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; M.face(nn[0] * out[0] + nn[1] * out[1] + nn[2] * out[2] < 0 ? Q.slice().reverse() : Q, col, skin, undefined, out); };
        F([[-foot, y, -zi], [foot, y, -zi], [foot, y, zi], [-foot, y, zi]], pale, [0, 1, 0]);
        for (const s of [-1, 1]) { F([[-foot, y, s * zi], [foot, y, s * zi], [foot, g0, s * W], [-foot, g0, s * W]], CONC, [0, .97, s * .24]); F([[-foot, g0, s * W], [foot, g0, s * W], [foot, low, s * W], [-foot, low, s * W]], side, [0, 0, s]); for (const e of [-1, 1]) F([[e * foot, y, s * zi], [e * foot, y, s * W], [e * foot, g0, s * W]], side, [-e, 0, 0]); }
        for (const e of [-1, 1]) { // a quarter pipe across each end, its deck behind it
          const at = (i) => { const a = i / n * ARC; return [e * (foot + R * Math.sin(a)), y + R * (1 - Math.cos(a))]; };
          for (let i = 0; i < n; i++) { const [xa, ya] = at(i), [xc, yc] = at(i + 1), a = (i + .5) / n * ARC; F([[xa, ya, -W], [xa, ya, W], [xc, yc, W], [xc, yc, -W]], i % 2 ? pale : CONC, [-e * Math.sin(a), Math.cos(a), 0]); for (const s of [-1, 1]) F([[xa, low, s * W], [xa, ya, s * W], [xc, yc, s * W], [xc, low, s * W]], side, [0, 0, s]); }
          F([[e * xe, ye, -W], [e * L, ye, -W], [e * L, ye, W], [e * xe, ye, W]], pale, [0, 1, 0]); F([[e * L, low, -W], [e * L, ye, -W], [e * L, ye, W], [e * L, low, W]], side, [e, 0, 0]);
          for (const s of [-1, 1]) F([[e * xe, low, s * W], [e * xe, ye, s * W], [e * L, ye, s * W], [e * L, low, s * W]], side, [0, 0, s]);
          M.bar([e * xe, ye - .01, -W], [e * xe, ye - .01, W], .07, GALV);
        }
        // the funbox: a flat top, a bank down every side, a rail along it
        { const xs = [-3, -1, 1, 3], zs = [-2.5, -1.3, 1.3, 2.5], H = (x, z) => y + .9 * clamp(Math.min((3 - Math.abs(x)) / 2, (2.5 - Math.abs(z)) / 1.2), 0, 1), p = (x, z) => [x, H(x, z), z];
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1], col = i === 1 && j === 1 ? pale : (i + j) % 2 ? CONC : dark;
            if (i === 1 || j === 1) { F([p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)], col, [0, 1, 0]); continue; }
            const ox = i ? x1 : x0, oz = j ? z1 : z0, ix = i ? x0 : x1, iz = j ? z0 : z1; F([p(ox, oz), p(ix, oz), p(ix, iz)], col, [0, 1, 0]); F([p(ox, oz), p(ix, iz), p(ox, iz)], dark, [0, 1, 0]); }
          M.bar([-1.4, y + 1.28, 0], [1.4, y + 1.28, 0], .06, GALV); for (const x of [-1.2, 1.2]) M.bar([x, y + .9, 0], [x, y + 1.26, 0], .05, GALV); }
        // a ledge with steel on its edges, a kicker, a flat rail
        M.box(3.5, 8, y, y + .42, 4.6, 5.6, dark, K.concrete); for (const z of [4.62, 5.58]) M.bar([3.5, y + .41, z], [8, y + .41, z], .05, GALV);
        F([[4.5, y, -6], [4.5, y, -4.2], [6.3, y + .5, -4.2], [6.3, y + .5, -6]], CONC, [-.27, .96, 0]); F([[6.3, y, -6], [6.3, y + .5, -6], [6.3, y + .5, -4.2], [6.3, y, -4.2]], side, [1, 0, 0]); for (const z of [-6, -4.2]) F([[4.5, y, z], [6.3, y, z], [6.3, y + .5, z]], side, [0, 0, z < -5 ? -1 : 1]);
        M.bar([-8, y + .42, -5], [-3, y + .42, -5], .06, GALV); for (const x of [-7.7, -5.5, -3.3]) M.bar([x, y, -5], [x, y + .4, -5], .05, GALV);
      },
    };
  }
  /** Where a town's skate park goes: level open ground not far from its middle, a park before anywhere else. Drawn from no
   *  stream of chances but its own, and after everything else, so that nothing else is anywhere but where it was. → the thing, or null. */
  function place({ seed, zone, roadGap, nearB, near, take, dry, ground, props, sites, mid, reach, buildings }) {
    if (!buildings || buildings.length < 25) return null; const { L, W } = PARK, sd = (seed | 0) % 9973; let best = null, bs = Infinity;
    for (let k = 0; k < 700; k++) {
      const a = hash(k, sd, 701) * TAU, R = reach * (.05 + .95 * hash(k, sd, 702)), x = mid[0] + Math.cos(a) * R, z = mid[1] + Math.sin(a) * R, yaw = hash(k, sd, 703) * PI, zn = zone(x, z), c = Math.cos(yaw), s = Math.sin(yaw); if (!zn) continue;
      let lo = Infinity, hi = -Infinity, ok = true; for (let u = -1; ok && u <= 1.001; u += .2) for (let v = -1; v <= 1.001; v += .25) { const lx = u * (L + 2.5), lz = v * (W + 2.5), px = x + lx * c - lz * s, pz = z + lx * s + lz * c; if (!dry(px, pz) || roadGap(px, pz) < 3.5 || nearB(px, pz, 2) || near(px, pz, 1.2)) { ok = false; break; } const y = ground(px, pz); if (y < lo) lo = y; if (y > hi) hi = y; }
      if (!ok || hi - lo > 2.4 || (sites || []).some((q) => Math.hypot(q.x - x, q.z - z) < Math.hypot(q.w, q.d) / 2 + 22)) continue;
      const sc = (hi - lo) * 60 + R * .1 + (zn === 'park' ? 0 : zn === 'residential' || zn === 'civic' || zn === 'market' ? 18 : 40); if (sc < bs) { bs = sc; best = { kind: 'skatepark', x, z, yaw, h: .5, extra: { lift: Math.max(0, hi - ground(x, z)) } }; }
    }
    if (!best) return null; { const c = Math.cos(best.yaw), s = Math.sin(best.yaw); for (let u = -L; u <= L; u += 4.33) for (let v = -W; v <= W; v += 4) take(best.x + u * c - v * s, best.z + u * s + v * c, 2.6); }
    props.push(best); return best;
  }

  /* ------------------------------------------------------------------------------------------------------ the going */
  const PHYS = { G: 9.81, OLLIE: 4.3, PUSH: 8.2, SPRINT: 12, ACC: 3.1, ROLL: [.2, 1.5, 2.4], DRAG: .011, BRAKE: 6.5, TURN: 2.7, MAX: 18, SLAM: 3.4 };
  /** One who is on a board (or not: on). v: along the ground under the wheels (m/s; less than nothing: backwards). */
  const run = () => ({ on: false, v: 0, push: 0, pushing: 0, lean: 0, slope: 0, rough: 0, air: null, grind: null, manual: null, sw: false, crouch: 0, tuck: 0, combo: { list: [], t: 0 }, last: '', hPrev: null, dtPrev: 0, vy: 0, back: 0, spin: 0 });
  /** On the ground, for dt. c: { forward −1 … 1, steer −1 … 1, fast, slope (the rise ahead, m/m), rough: 0 paved, 1 gravel, 2 grass,
   *  pump: on something built to be ridden, where a push goes the way one is rolling }. → how fast one turns (rad/s). */
  function roll(B, c, dt) {
    const th = Math.atan(clamp(c.slope || 0, -3, 3)), fwd = c.forward || 0, way = c.pump && B.v < -.3 ? -1 : 1, top = c.fast ? PHYS.SPRINT : PHYS.PUSH, rough = c.rough | 0, pull = -PHYS.G * Math.sin(th);
    let a = pull, drag = PHYS.ROLL[rough] * (B.manual ? 1.5 : 1) + PHYS.DRAG * B.v * B.v, pushed = 0;
    if (fwd > .1 && !B.manual && B.v * way < top) { // a push: a foot down and back, then on the board again
      B.push = (B.push + dt * 1.3) % 1; pushed = B.push < .46 ? 1 : 0; a += way * PHYS.ACC * (pushed ? 1.85 : .2) * fwd * (1 - .55 * clamp(B.v * way / top, 0, 1)) * (rough === 2 ? .6 : 1);
    } else B.push = 0;
    if (fwd < -.1 && Math.abs(B.v) > .05) drag += PHYS.BRAKE * -fwd; // a foot dragged
    B.pushing += (pushed - B.pushing) * ease(dt, 14);
    B.v += a * dt; const f = drag * dt; if (Math.abs(B.v) <= f) B.v = Math.abs(pull) > drag + .9 || fwd > .1 ? B.v : 0; else B.v -= Math.sign(B.v) * f;
    if (Math.abs(B.v) < .12 && Math.abs(fwd) <= .1 && Math.abs(pull) < 1.3) B.v = 0; // stood still, a foot on the ground: no rolling off down a gentle street
    const steer = clamp(c.steer || 0, -1, 1); B.v -= B.v * Math.abs(steer) * .07 * dt; B.v = clamp(B.v, -PHYS.MAX, PHYS.MAX);
    B.lean += (clamp(steer * Math.abs(B.v) * .075, -.42, .42) - B.lean) * ease(dt, 8); B.slope = c.slope || 0; B.rough = rough;
    return steer * PHYS.TURN / (1 + Math.abs(B.v) * .11) * (B.manual ? 1.4 : 1);
  }
  /** Does one leave the ground here? c: { h: the ground under the wheels, next: the ground a frame on, vy: how fast one was rising with
   *  it, dt, step: how far a frame goes (m) }. The same at any frame rate. Off a lip, or a drop: → the speed upward one leaves with, or null. */
  function launch(B, c) {
    const bend = c.step > 1e-4 ? (c.vy * c.dt - (c.next - c.h)) / c.step : 0; // how much the ground turns away from the way one was rising (m/m)
    return c.vy > 1.2 && bend > .5 || c.h - c.next > .3 ? c.vy : null;
  }
  const TRICKS = {
    ollie: ['Ollie', 60], air: ['Air', 110], kickflip: ['Kickflip', 250], heelflip: ['Heelflip', 270], double: ['Double kickflip', 540], doubleheel: ['Double heelflip', 560], shove: ['Pop shove-it', 220], shove360: ['360 shove-it', 430],
    varial: ['Varial kickflip', 480], varialheel: ['Varial heelflip', 500], tre: ['360 flip', 800], laser: ['Laser flip', 820],
    indy: ['Indy grab', 180], nosegrab: ['Nosegrab', 200], tailgrab: ['Tailgrab', 200], melon: ['Melon grab', 220], stalefish: ['Stalefish', 240],
    manual: ['Manual', 50], nosemanual: ['Nose manual', 70], fifty: ['50-50 grind', 120], nosegrind: ['Nosegrind', 170], five0: ['5-0 grind', 170], boardslide: ['Boardslide', 190], kerb: ['Kerb grind', 90],
  };
  const air = (from) => ({ from, sp: 0, t: 0, flip: 0, flipTo: 0, shove: 0, shoveTo: 0, spin: 0, grab: null, grabs: [], vy: 0, h0: 0, peak: 0 });
  /** Off the ground by one's own doing. → the speed upward. */
  function pop(B, vy = 0) { B.air = air('ollie'); B.manual = null; B.crouch = 0; return PHYS.OLLIE + Math.max(0, vy) * .7; }
  /** The board turned over under the feet: way 1 a kickflip, −1 a heelflip. Not while it is held. */
  function flip(B, way = 1) { const A = B.air; if (!A || A.grab || B.grind || Math.abs(A.flipTo + way * TAU) > 2 * TAU + .01) return false; A.flipTo += way * TAU; return true; }
  /** The board spun flat under the feet, half a turn. */
  function shove(B, way = 1) { const A = B.air; if (!A || A.grab || B.grind || Math.abs(A.shoveTo + way * PI) > TAU + .01) return false; A.shoveTo += way * PI; return true; }
  /** In the air for dt. c: { steer: one turns with the board, grab: a hand is on it, forward, side: which grab }. */
  function airStep(B, dt, c) {
    const A = B.air; if (!A) return; const to = (k, goal, rate) => { const d = goal - A[k]; A[k] += Math.sign(d) * Math.min(Math.abs(d), rate * dt); };
    to('flip', A.flipTo, 17); to('shove', A.shoveTo, 10); A.spin += clamp(c.steer || 0, -1, 1) * 5.4 * dt;
    const turning = Math.abs(A.flipTo - A.flip) > .05 || Math.abs(A.shoveTo - A.shove) > .05;
    if (c.grab && !turning && !A.grab && !B.grind) A.grab = { id: (c.forward || 0) > .3 ? 'nosegrab' : (c.forward || 0) < -.3 ? 'tailgrab' : (c.steer || 0) < -.3 ? 'melon' : (c.steer || 0) > .3 ? 'stalefish' : 'indy', t: 0 };
    if (A.grab) { A.grab.t += dt; if (!c.grab) { if (A.grab.t > .18) A.grabs.push(A.grab); A.grab = null; } }
    B.tuck += ((A.grab ? 1 : turning ? .75 : A.from === 'ollie' || A.from === 'launch' ? .45 : .15) - B.tuck) * ease(dt, 12);
  }
  /** What has been done in the air so far: [[name, points], …]. */
  function airTricks(A) {
    const out = [], fl = Math.round(A.flipTo / TAU), sh = Math.round(Math.abs(A.shoveTo) / PI), sp = Math.round(Math.abs(A.spin) / PI);
    if (sp) out.push([(A.spin > 0 ? 'Frontside ' : 'Backside ') + sp * 180, 180 * sp + 40 * sp * sp]);
    const id = fl && sh ? (sh > 1 ? (fl > 0 ? 'tre' : 'laser') : fl > 0 ? 'varial' : 'varialheel') : fl ? (Math.abs(fl) > 1 ? (fl > 0 ? 'double' : 'doubleheel') : fl > 0 ? 'kickflip' : 'heelflip') : sh ? (sh > 1 ? 'shove360' : 'shove') : ''; if (id) out.push(TRICKS[id]);
    for (const g of A.grabs.concat(A.grab && A.grab.t > .18 ? [A.grab] : [])) out.push([TRICKS[g.id][0], Math.round(TRICKS[g.id][1] + 380 * g.t)]);
    if (!out.length && A.from === 'ollie') out.push(TRICKS.ollie); if (!out.length && A.from === 'launch' && A.peak > .35) out.push([TRICKS.air[0], Math.round(TRICKS.air[1] + 90 * A.peak)]);
    return out;
  }
  const airName = (A) => airTricks(A).map((t) => t[0]).join(' + ');
  /** Why what is in the air cannot be ridden away from, or ''. onto: a rail, on which the board may lie across. */
  function spoiled(A, onto) {
    if (Math.abs(A.flipTo - A.flip) > .9 || Math.abs(A.shoveTo - A.shove) > .7) return 'The board was still turning'; if (A.grab) return 'Still holding the board';
    const r = Math.abs(wrap(A.spin * 2)) / 2; return !onto && r > .62 ? 'Landed sideways' : '';
  }
  /** Down again (c.v: how fast, m/s), or onto a rail (c.onto). → { bail: why, or '', tricks: [[name, points]] }; they are added to the row. */
  function land(B, c = {}) {
    const A = B.air; if (!A) return { bail: '', tricks: [] }; const why = spoiled(A, c.onto) || ((c.v || 0) > 9.5 ? 'Too far to fall' : ''); if (!c.onto) B.air = null; if (why) return { bail: why, tricks: [] };
    const T = airTricks(A); for (const t of T) add(B, t[0], t[1]); if (Math.round(Math.abs(A.spin) / PI) % 2) B.sw = !B.sw;
    if (c.onto) { A.flip = A.flipTo = A.shove = A.shoveTo = 0; A.spin = wrap(A.spin * 2) / 2; A.grabs = []; A.from = 'grind'; A.peak = 0; } else { B.crouch = clamp((c.v || 0) / 5.5, .25, 1); B.tuck = 0; }
    return { bail: '', tricks: T };
  }
  /** One more in the row. The same thing again is worth half as much each time. */
  function add(B, name, pts) { const C = B.combo, n = C.list.filter((t) => t.name === name).length, t = { name, pts: Math.round(pts * Math.pow(.5, n)), k: Math.pow(.5, n) }; C.list.push(t); C.t = 1; B.last = name; return t; }
  const worth = (B) => { const L = B.combo.list; let p = 0; for (const t of L) p += t.pts; return { base: Math.round(p), mult: L.length, pts: Math.round(p) * L.length }; };
  /** The row runs out a moment after the last of it, with all four wheels down and nothing going on (idle). → what it pays, once: { pts, label, mult }, or null. */
  function bank(B, dt, idle) {
    const C = B.combo; if (!C.list.length) return null; if (!idle) { C.t = 1; return null; } C.t -= dt / .85; if (C.t > 0) return null;
    const w = worth(B), names = C.list.map((t) => t.name), label = (names.length > 3 ? names.slice(0, 2).join(' + ') + ' + ' + (names.length - 2) + ' more' : names.join(' + ')) + (w.mult > 1 ? ' ×' + w.mult : ''); C.list = []; C.t = 0; return { pts: w.pts, label, mult: w.mult };
  }
  /** Off the board, and not on purpose: the row is lost. → what it would have paid. */
  function bail(B) { const w = worth(B); B.combo.list = []; B.combo.t = 0; B.air = B.grind = B.manual = null; B.v = 0; B.lean = B.tuck = B.crouch = B.pushing = 0; B.hPrev = null; return w.pts; }
  /** On the back wheels (or the front: nose), for dt: it pays by the metre. */
  function manual(B, dt, nose) { if (!B.manual) { B.manual = { t: 0, nose: !!nose, e: add(B, TRICKS[nose ? 'nosemanual' : 'manual'][0], TRICKS[nose ? 'nosemanual' : 'manual'][1]) }; } const m = B.manual; m.t += dt; m.e.pts += 26 * Math.abs(B.v) * dt * m.e.k; B.combo.t = 1; return m; }

  /* What can be ground along: the rails of the rides, and what on the street is low and long enough (the blocks of cityworks.js). */
  const GRIND = { rail: .72, headwall: .42, barrier: .82, bench: .9, picnic: .78, lumber: .4, pipestack: .75 };
  /** The rails of some blocks: [ax, az, bx, bz, y in the world, block]. base(x, z): the ground there. */
  function rails(blocks, base) {
    const out = []; for (const b of blocks || []) { if (b.off) continue;
      if (b.ride) { const y0 = b.base ?? (b.base = base(b.ride.ox, b.ride.oz)); for (const r of b.ride.rails) out.push([r[0], r[1], r[2], r[3], y0 + r[4], b]); continue; }
      const h = GRIND[b.works]; if (!h || !(b.w >= 1.5)) continue; const r = b.rings[0], ux = r[1][0] - r[0][0], uz = r[1][1] - r[0][1], l = Math.hypot(ux, uz) || 1, hx = ux / l * b.w / 2, hz = uz / l * b.w / 2; out.push([b.x - hx, b.z - hz, b.x + hx, b.z + hz, base(b.x, b.z) + h, b]); }
    return out;
  }
  /** The rail one comes down onto: p { x, z, feet, vx, vz } → { ax, az, ux, uz, len, y, way, t, across } or null. */
  function grab(list, p) {
    let best = null, bd = .6; const sp = Math.hypot(p.vx, p.vz) || 1;
    for (const r of list) { if (r[5] && r[5].off) continue; const dx = r[2] - r[0], dz = r[3] - r[1], len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len, t = (p.x - r[0]) * ux + (p.z - r[1]) * uz; if (t < -.1 || t > len + .1) continue;
      const d = Math.abs((p.x - r[0]) * uz - (p.z - r[1]) * ux), al = (p.vx * ux + p.vz * uz) / sp; if (d >= bd || p.feet < r[4] - .14 || p.feet > r[4] + .5 || Math.abs(al) < .42) continue;
      bd = d; best = { ax: r[0], az: r[1], ux, uz, len, y: r[4], way: al < 0 ? -1 : 1, t: clamp(t, 0, len), along: Math.abs(al), block: r[5] || null }; }
    return best;
  }
  /** Which grind it is: by where the weight is put (forward), and whether the board lies across the rail (the turn one came with). */
  const grindId = (spin, forward, kerb) => (Math.abs(Math.abs(wrap(spin * 2)) / 2) > .62 ? 'boardslide' : forward > .3 ? 'nosegrind' : forward < -.3 ? 'five0' : kerb ? 'kerb' : 'fifty');

  /* ------------------------------------------------------------------------------------------------------ how it looks
   * The rider is one of the city's people (citizens.js), held as a game holds its fighters: the arms and the head by uTalk, the feet,
   * the knees' bend and the lean by uHold. They stand across the board: turned to the right of the way they go (regular), the left
   * foot leading, looking over the left shoulder. */
  const STANCE = 1.32, PUSHING = .42;
  /** → out (28: uTalk 16, uHold 12). c: { fast: a number 0 … 1 of how fast } */
  function pose(B, c, out) {
    const A = B.air, G = B.grind, look = B.v < -.4 ? 1 : -1, p = B.pushing, cr = Math.max(B.crouch, A ? B.tuck * .5 : 0), grabbing = A && A.grab ? 1 : 0, flipping = A && !G && (Math.abs(A.flipTo - A.flip) > .05 || Math.abs(A.shoveTo - A.shove) > .05) ? 1 : 0;
    const sway = Math.sin(B.push * TAU), wide = G ? .95 : A ? .75 : .32 + .25 * clamp(Math.abs(B.lean) * 3, 0, 1);
    // the arms: out for balance; in a push they swing; in a grab one goes down to the board
    out[0] = .18 + .5 * p * sway - .2 * cr + (grabbing ? .25 : 0); out[1] = grabbing ? .12 : .45 + .3 * cr; out[2] = 0; out[3] = grabbing ? .08 : wide * (1 - .6 * p);
    out[4] = -.12 - .5 * p * sway + .25 * cr + (grabbing ? .9 : 0); out[5] = .4 + .3 * cr; out[6] = 0; out[7] = wide * (1 - .6 * p) + (grabbing ? .3 : 0);
    out[8] = .05 + .12 * cr + .2 * grabbing; out[9] = 0; out[10] = look * (1.05 - .7 * p); out[11] = look * (.3 - .22 * p); out[12] = out[13] = out[14] = out[15] = 0;
    // the feet: both on the deck (a hand above the ground), or one down and back along the ground
    const deck = .1, up = A && !G ? B.tuck * .3 + (flipping ? .12 : 0) : 0, stroke = B.push < .46 ? B.push / .46 : 1 - (B.push - .46) / .54;
    out[16] = p * (.3 - .78 * stroke); out[17] = (1 - p) * (deck + up) + p * (B.push < .46 ? .035 : .035 + .12 * Math.sin((B.push - .46) / .54 * PI)); out[18] = -.25 * p * stroke; out[19] = 2;
    out[20] = .1 * p; out[21] = deck + up; out[22] = 0; out[23] = -.1 - .16 * cr - .1 * p - .3 * grabbing;
    out[24] = .07 + .22 * cr + .1 * p + .08 * grabbing + (G ? .1 : 0) + (B.manual ? .06 : 0); out[25] = .13 * (1 - p) + .02; out[26] = out[27] = 0; return out;
  }
  /** The ground's own frame under the board: the way it goes, tipped with the slope under it and leant into the turn. → { F, U, R }. */
  function frame(yaw, slope, lean, o = {}) {
    const th = Math.atan(slope), sy = Math.sin(yaw), cy = Math.cos(yaw), ct = Math.cos(th), st = Math.sin(th), cl = Math.cos(lean), sl = Math.sin(lean);
    const F = o.F || (o.F = [0, 0, 0]), U = o.U || (o.U = [0, 0, 0]), R = o.R || (o.R = [0, 0, 0]); F[0] = sy * ct; F[1] = st; F[2] = -cy * ct; const ux = -sy * st, uy = ct, uz = cy * st;
    R[0] = cy * cl - ux * sl; R[1] = -uy * sl; R[2] = sy * cl - uz * sl; U[0] = ux * cl + cy * sl; U[1] = uy * cl; U[2] = uz * cl + sy * sl; return o;
  }
  /** The rider's axes in that frame, turned `turn` to the right of the way they go: as planetdrive.js islandAxes gives them (rows). */
  function figureAxes(fr, turn, out) { const c = Math.cos(turn), s = Math.sin(turn), { F, U, R } = fr; for (let i = 0; i < 3; i++) { out[i * 3] = R[i] * c - F[i] * s; out[i * 3 + 1] = U[i]; out[i * 3 + 2] = F[i] * c + R[i] * s; } return out; }
  /** The board's: turned flat (spin), its nose lifted (tip), rolled over about its length (flip). By columns, as islandflight.js movers want them. */
  function boardAxes(fr, spin, tip, flip, out) {
    const { F, U, R } = fr, c = Math.cos(spin), s = Math.sin(spin), ct = Math.cos(tip), st = Math.sin(tip), cf = Math.cos(flip), sf = Math.sin(flip);
    for (let i = 0; i < 3; i++) { const z0 = F[i] * c + R[i] * s, x0 = F[i] * s - R[i] * c, z = z0 * ct + U[i] * st, y0 = U[i] * ct - z0 * st; out[i] = x0 * cf + y0 * sf; out[3 + i] = y0 * cf - x0 * sf; out[6 + i] = z; } return out;
  }
  /** The board: a deck with a nose and a tail, grip on top and paint under it, two trucks, four wheels. Its middle is the middle of
   *  the deck; its nose looks to +z. → { verts, indices } (cityworks.js maker). */
  let boardMesh = null;
  function board(WK, K, paint = [.82, .2, .12]) {
    if (boardMesh) return boardMesh; const M = WK.maker(); M.at(0, 0, 0, 0); const grip = [.045, .045, .05], w = .105, P = [[-.41, .045], [-.27, 0], [.27, 0], [.41, .05]], t = .012;
    for (let i = 0; i < 3; i++) { const [z0, y0] = P[i], [z1, y1] = P[i + 1], k = i === 1 ? 1 : .8; M.face([[-w, y0 + t, z0], [w, y0 + t, z0], [w * k, y1 + t, z1], [-w * k, y1 + t, z1]].map((q, j) => (i === 0 && j < 2 ? [q[0] * .8, q[1], q[2]] : q)), grip, K.paint, undefined, [0, 1, 0]);
      M.face([[-w, y0 - t, z0], [-w * k, y1 - t, z1], [w * k, y1 - t, z1], [w, y0 - t, z0]].map((q, j) => (i === 0 && (j === 0 || j === 3) ? [q[0] * .8, q[1], q[2]] : q)), i === 1 ? paint : paint.map((v) => v * .8 + .15), K.paint, undefined, [0, -1, 0]); }
    for (const x of [-w, w]) M.face([[x, -t, -.27], [x, t, -.27], [x, t, .27], [x, -t, .27]], [.7, .55, .35], K.wood, undefined, [Math.sign(x), 0, 0]);
    for (const z of [-.2, .2]) { M.box(-.075, .075, -.05, -t, z - .025, z + .025, [.6, .62, .64], K.steel, undefined, true); for (const x of [-.1, .1]) M.box(x - .02, x + .02, -.085, -.029, z - .028, z + .028, [.93, .9, .8], K.paint, undefined, true); }
    return (boardMesh = M.mesh());
  }

  /* ------------------------------------------------------------------------------------------------------ the rider (a game's)
   * o: { el, pay(points, label, side), note(text), movers, get s (the traveller), get render, get surface, get busy, audio() } */
  function create(o) {
    const B = run(), EYE = 1.7, held = new Float32Array(28), want = new Float32Array(28), axes = new Array(9).fill(0), fr = {}, K = { flip: 0, shove: 0, grab: false }, I = { steer: 0, fwd: 0 };
    const m = { mesh: null, x: 0, y: -99, z: 0, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, hidden: true, clean: true }, lie = { on: false, vx: 0, vz: 0, yaw: 0 };
    let U = null, d = null, saw = null, shown = '', showT = 0, swing = false, railsAt = null, railList = [], tip = 0, drawnSpin = 0, wasDown = false, rollK = 0, fakie = 0;
    const A = () => (o.audio ? o.audio() : null), fx = (n, k) => { try { A()?.effect?.(n, k); } catch (e) { /* no sound */ } };
    const say = (text, cls = '') => { shown = text; showT = 2.2; if (U) { U.say.textContent = text; U.box.dataset.k = cls; } };
    const indoors = () => !!(o.surface && o.surface.inside);
    function mount() {
      const s = o.s; if (!s || B.on || s.mode !== 'walk' || s.down || s.still || o.busy || indoors()) return false; if (!m.mesh && root.OzoneCityWorks && root.OzoneBuildings) m.mesh = board(root.OzoneCityWorks, root.OzoneBuildings.SKIN); if (!o.movers.includes(m)) o.movers.push(m);
      Object.assign(B, run(), { on: true, v: clamp(s.speed || 0, 0, 5) }); saw = s.seeWalker; s.seeWalker = true; s.ride = step; s.board = B; pose(B, {}, held); fakie = 0; fx('skateland', .5); say('On the board'); paint(); return true;
    }
    function off(quiet) {
      const s = o.s; if (!B.on) return false; B.on = false; m.hidden = true; lie.on = false; if (s) { if (s.ride === step) s.ride = null; s.board = null; s.figureAxes = null; if (s.fist === held) s.fist = null; if (saw != null) s.seeWalker = saw; s.speed = clamp(s.speed || 0, -2, 4); if (s.fall && B.grind) s.fall.v = 0; }
      saw = null; B.air = B.grind = B.manual = null; B.combo.list = []; rolling(0); if (!quiet) say('Off the board'); paint(); return true;
    }
    const toggle = () => (B.on ? off() : mount());
    function rolling(v, kind) { if (v === rollK && !v) return; rollK = v; try { A()?.roll?.(v, kind); } catch (e) { /* no sound */ } }
    /** Thrown off: the row is lost, the board goes its own way for a moment, and one gets up (islandflight.js throwWalker). */
    function fall(why) {
      const s = o.s, lost = bail(B), v = s.speed || 0, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw); say(lost ? 'Bail: ' + lost.toLocaleString('en') + ' lost' : 'Bail', 'bail'); if (why && o.note) o.note(why + '.'); fx('skatebail', clamp(Math.abs(v) / 8, .3, 1));
      lie.on = true; lie.vx = sn * v * .8; lie.vz = -cs * v * .8; lie.yaw = s.yaw; wasDown = true; s.figureAxes = null; if (s.fist === held) s.fist = null; if (s.fall) s.fall = null;
      const thrown = o.render && o.render.throw && o.render.throw([sn * v * .7, 1.5, -cs * v * .7], { kind: 'bail', speed: Math.abs(v) }); s.speed = 0; if (!thrown) { lie.on = false; wasDown = false; }
    }
    /* How one goes, asked by the traveller's step before it moves them (islandtravel.js s.ride): look(x, z) is its own word on the ground. */
    function step(input, dt, look) {
      const s = o.s, S = o.surface, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), top = (x, z) => { const a = look(x, z).y, r = S && S.ramp ? S.ramp(x, z) : -Infinity; return r > a ? r : a; };
      I.steer = clamp((input.turn || 0) + (input.side || 0), -1, 1); I.fwd = clamp(input.forward || 0, -1, 1);
      if (s.fall) { // in the air, or along a rail (held up as one who has jumped is, so that what is under the rail does not stop them)
        if (!B.air) { B.air = air('drop'); B.air.h0 = s.fall.h; } const Ar = B.air; Ar.t += dt; Ar.vy = s.fall.v; Ar.peak = Math.max(Ar.peak, s.fall.h - Ar.h0); B.hPrev = null; if (Ar.from === 'launch' && s.fall.v < -6.3) s.fall.v = -6.3; // back into what one left: its curve takes the fall
        if (!s.speed && Ar.sp > PHYS.SLAM && s.message && !B.grind) { fall('Straight into it'); return; } Ar.sp = Math.abs(s.speed || 0);
        if (B.grind) grinding(input, dt, look); else if (s.fall.v < .8 && Ar.t > .1) { const g = rail(s, look); if (g) grindOn(g); }
        return;
      }
      const here = look(s.x, s.z), h = top(s.x, s.z), on = h > here.y + 1e-4, hA = top(s.x + sn * .45, s.z - cs * .45), hB = top(s.x - sn * .45, s.z + cs * .45), slope = clamp((hA - hB) / .9, -3, 3), th = Math.atan(slope);
      if (B.air) { // down again
        const Ar = B.air, v = -Ar.vy, r = land(B, { v }); B.grind = null; B.v = (s.speed || 0) * Math.cos(th) + Ar.vy * Math.sin(th); fx('skateland', clamp(v / 6, .25, 1));
        if (r.bail) { fall(r.bail); return; } if (r.tricks.length) say(r.tricks.map((t) => t[0]).join(' + '));
      } else if (!s.speed && Math.abs(B.v) > .6 && s.message) { if (Math.abs(B.v) > PHYS.SLAM) { fall('Straight into it'); return; } B.v = 0; } // stopped dead by something (the step's own word: s.message)
      if ((here.wadeDepth ?? here.depth ?? 0) > .3) { off(true); say('Boards do not float'); return; }
      const vy = B.hPrev == null || !B.dtPrev ? 0 : (h - B.hPrev) / B.dtPrev, stepLen = Math.abs(s.speed || 0) * dt, up = launch(B, { h, vy, dt, step: stepLen, next: top(s.x + sn * (s.speed || 0) * dt, s.z - cs * (s.speed || 0) * dt) });
      if (up != null) { // off a lip, with what one came up it with; off a steep one, back down it the way one came
        const steep = Math.abs(s.speed) > .05 && up / Math.abs(s.speed) > 1.3; s.fall = { h, v: up, from: h, hop: true }; B.air = air(up > 1.2 ? 'launch' : 'drop'); B.air.h0 = h; B.air.vy = up; B.manual = null; B.hPrev = null; if (steep) s.speed = -Math.sign(s.speed) * Math.min(Math.abs(s.speed) * .5, .5 * PHYS.G / (2 * up)); if (up > 1.2) fx('skatepop', .5); return;
      }
      if (input.jump) { const v = pop(B, vy); s.fall = { h, v, from: h, hop: true }; B.air.h0 = h; B.air.vy = v; B.hPrev = null; s.events.push({ type: 'jump', x: s.x, z: s.z }); fx('skatepop', 1); return; }
      const rough = on || s.aloft || here.free || here.kerb > 0 || here.road < 0 && here.paved ? 0 : here.road < 0 ? 1 : 2;
      s.yaw += roll(B, { forward: I.fwd, steer: I.steer, fast: !!input.fast, slope, rough, pump: on }, dt) * dt; s.speed = B.v * Math.cos(th); B.hPrev = h; B.dtPrev = dt; B.onRide = on;
      // rolling backwards on the flat for a while: one looks round, and goes on that way (the eye comes round after)
      fakie = B.v < -.8 && Math.abs(slope) < .15 ? fakie + dt : 0; if (fakie > .7) { fakie = 0; B.v = -B.v; s.speed = -s.speed; s.yaw += PI; s.orbit = wrap((s.orbit || 0) - PI); swing = true; B.sw = !B.sw; }
    }
    /** The rail under whoever is coming down, a kerb's edge among them. */
    function rail(s, look) {
      const S = o.surface, sp = s.speed || 0, vx = Math.sin(s.yaw) * sp, vz = -Math.cos(s.yaw) * sp, feet = s.fall.h; if (Math.abs(sp) < 1.6) return null;
      const key = Math.floor(s.x / 64) + ',' + Math.floor(s.z / 64); if (key !== railsAt && S && S.blocksNear) { railsAt = key; railList = rails(S.blocksNear(s.x, s.z), (x, z) => S.sample(x, z).y); }
      const g = grab(railList, { x: s.x, z: s.z, feet, vx, vz }); if (g) return g;
      const a = look(s.x, s.z); if (!a.kerbed || Math.abs(a.road - .1) > .3 || feet - a.y > .3 || Math.abs(sp) < 2.5) return null; // a kerb: the edge of the walk, where the road's edge is
      const gx = look(s.x + .3, s.z).road - look(s.x - .3, s.z).road, gz = look(s.x, s.z + .3).road - look(s.x, s.z - .3).road, l = Math.hypot(gx, gz); if (l < .2) return null; const ux = -gz / l, uz = gx / l, al = (vx * ux + vz * uz) / Math.abs(sp);
      return Math.abs(al) < .8 ? null : { kerb: true, ux, uz, way: al < 0 ? -1 : 1, along: Math.abs(al), y: 0 };
    }
    function grindOn(g) {
      const s = o.s, r = land(B, { onto: true }); if (r.bail) { fall(r.bail); return; } const id = grindId(B.air.spin, I.fwd, g.kerb), to = Math.atan2(g.ux * g.way, -g.uz * g.way) + (s.speed < 0 ? PI : 0), turn = wrap(to - s.yaw);
      if (!g.kerb) { s.x = g.ax + g.ux * g.t; s.z = g.az + g.uz * g.t; } s.yaw += turn; s.orbit = wrap((s.orbit || 0) - turn); swing = true; s.speed *= g.along; s.fall.v = 0; B.grind = g; g.id = id; g.e = add(B, TRICKS[id][0], TRICKS[id][1]); fx('skategrind', 1); say((r.tricks.length ? r.tricks.map((t) => t[0]).join(' + ') + ' + ' : '') + TRICKS[id][0]);
    }
    function grinding(input, dt, look) {
      const s = o.s, g = B.grind, way = s.speed < 0 ? -g.way : g.way; let y = g.y, end = Math.abs(s.speed) < 1;
      if (g.kerb) { const a = look(s.x, s.z), gx = look(s.x + .3, s.z).road - look(s.x - .3, s.z).road, gz = look(s.x, s.z + .3).road - look(s.x, s.z - .3).road, l = Math.hypot(gx, gz);
        if (!a.kerbed || Math.abs(a.road - .1) > .45 || l < .2) end = true; else { const ux = -gz / l, uz = gx / l, k = ux * g.ux + uz * g.uz < 0 ? -1 : 1, e = a.road - .1; g.ux = ux * k; g.uz = uz * k; s.x -= gx / l * e; s.z -= gz / l * e; const turn = wrap(Math.atan2(g.ux * g.way, -g.uz * g.way) + (s.speed < 0 ? PI : 0) - s.yaw); s.yaw += turn; s.orbit = wrap((s.orbit || 0) - turn); y = look(s.x + gx / l * .2, s.z + gz / l * .2).y; } }
      else { const t = (s.x - g.ax) * g.ux + (s.z - g.az) * g.uz; if (t < -.05 || t > g.len + .05 || g.block && g.block.off) end = true; else { s.x = g.ax + g.ux * t; s.z = g.az + g.uz * t; } }
      if (input.jump) { s.fall.v = PHYS.OLLIE * .92; B.grind = null; B.air.from = 'ollie'; B.air.h0 = s.fall.h; B.air.t = 0; fx('skatepop', 1); return; }
      if (end) { B.grind = null; s.fall.v = Math.min(s.fall.v, 0); B.air.from = 'grind'; return; }
      s.fall.h += (y + .06 - s.fall.h) * ease(dt, 30); s.fall.v = 0; s.speed -= s.speed * .2 * dt; g.e.pts += 270 * dt * g.e.k; B.combo.t = 1; void way;
    }
    /* Once a frame, after the step: what the keys asked for, the row and what it pays, and how it all looks. */
    function tick(dt) {
      const s = o.s; if (!s) return; if (B.on && (s.mode !== 'walk' || indoors())) off(true); if (U && (showT -= dt) <= 0 && shown && !B.combo.list.length) { shown = ''; U.say.textContent = ''; }
      paint(); if (!B.on) return;
      if (s.down) { // off their feet: the engine has them; the board rolls on a little and lies there
        if (!wasDown) { const lost = bail(B); wasDown = true; lie.on = true; lie.vx = lie.vz = 0; lie.yaw = s.yaw; if (lost) say('Bail: ' + lost.toLocaleString('en') + ' lost', 'bail'); } s.figureAxes = null; if (s.fist === held) s.fist = null; rolling(0);
        if (lie.on) { m.x += lie.vx * dt; m.z += lie.vz * dt; lie.vx *= Math.exp(-1.6 * dt); lie.vz *= Math.exp(-1.6 * dt); const y = o.surface ? o.surface.sample(m.x, m.z).y : m.y; m.y = y + .085; boardAxes(frame(lie.yaw, 0, 0, fr), .5, 0, 0, m.axes); m.hidden = !m.mesh; } K.flip = K.shove = 0; return;
      }
      if (wasDown) { wasDown = false; lie.on = false; B.v = 0; s.ride = step; s.seeWalker = true; }
      if (s.ride !== step) s.ride = step; if (s.still) B.v = 0; const Ar = B.air, grounded = !s.fall;
      if (Ar && !B.grind) { if (K.flip) { if (flip(B, I.fwd < -.3 ? -1 : 1)) fx('skateflick', 1); } if (K.shove) { if (shove(B, I.steer < -.3 ? -1 : 1)) fx('skateflick', .7); } airStep(B, dt, { steer: I.steer, grab: K.grab, forward: I.fwd, side: I.steer }); const n = airName(Ar); if (n && n !== shown) say(n); }
      else if (Ar) airStep(B, dt, { steer: 0, grab: false });
      K.flip = K.shove = 0;
      if (grounded && K.grab && Math.abs(B.v) > 1.3) { const was = B.manual; manual(B, dt, I.fwd > .3); if (!was) say(B.manual.e.name); } else if (B.manual) B.manual = null;
      B.crouch *= Math.exp(-5 * dt); if (grounded) B.tuck *= Math.exp(-10 * dt);
      const paid = bank(B, dt, grounded && !B.manual); if (paid) { if (o.pay) o.pay(paid.pts, paid.label, 'mayhem'); say('+' + paid.pts.toLocaleString('en') + '  ' + paid.label, 'paid'); }
      if (U) { const w = worth(B), t = B.combo.list.length ? w.base.toLocaleString('en') + (w.mult > 1 ? ' × ' + w.mult : '') : ''; if (U.sum.textContent !== t) U.sum.textContent = t; U.bar.style.transform = 'scaleX(' + (B.combo.list.length ? clamp(B.combo.t, 0, 1) : 0).toFixed(2) + ')'; }
      if (swing) { s.orbit = (s.orbit || 0) * Math.exp(-4.5 * dt); if (Math.abs(s.orbit) < .02) { s.orbit = 0; swing = false; } }
      // how it looks: the rider's hold, the way they are turned, the board under them
      pose(B, {}, want); const k = ease(dt, 14); for (let i = 0; i < 28; i++) held[i] += (want[i] - held[i]) * k; held[19] = 2; if (!s.fist || s.fist === held) s.fist = held;
      const g = B.grind, slope = grounded ? B.slope : 0, spin = Ar ? Ar.spin : 0; drawnSpin += wrap(spin - drawnSpin) * (Ar ? 1 : ease(dt, 10)); if (!Ar) drawnSpin *= Math.exp(-12 * dt);
      frame(s.yaw, slope, grounded ? B.lean : 0, fr); const turn = STANCE + (PUSHING - STANCE) * B.pushing + (B.sw ? PI : 0) + drawnSpin; figureAxes(fr, turn, axes); s.figureAxes = s.fist === held ? axes : null;
      const lift = s.fall ? B.tuck * .3 : 0, wantTip = B.manual ? (B.manual.nose ? -.3 : .3) : Ar && !g && Ar.from === 'ollie' && Ar.t < .22 ? .5 * Math.sin(Ar.t / .22 * PI) : g && g.id === 'nosegrind' ? -.22 : g && g.id === 'five0' ? .22 : 0; tip += (wantTip - tip) * ease(dt, 16);
      const feet = s.y - EYE, across = g && g.id === 'boardslide' ? PI / 2 : 0; boardAxes(fr, drawnSpin + (Ar ? Ar.shove : 0) + across + (B.sw ? PI : 0), tip * (B.sw ? -1 : 1), Ar ? Ar.flip : 0, m.axes);
      const off0 = .085 + lift + Math.abs(Math.sin(tip)) * .1; m.x = s.x + fr.U[0] * off0; m.y = feet + fr.U[1] * off0; m.z = s.z + fr.U[2] * off0; m.hidden = !m.mesh;
      rolling(grounded ? Math.abs(B.v) : g ? Math.abs(s.speed) : 0, g ? 'grind' : B.rough ? 'rough' : 'hard');
    }
    function key(e) {
      const s = o.s; if (!s || o.busy) return false; if (e.repeat) return B.on && ['KeyB', 'KeyZ', 'KeyX', 'KeyQ', 'KeyF'].includes(e.code); if (e.code === 'KeyB' && s.mode === 'walk') { toggle(); return true; } if (!B.on) return false;
      if (e.code === 'KeyZ') { K.flip = 1; return true; } if (e.code === 'KeyX') { K.shove = 1; return true; } if (e.code === 'KeyQ') { K.grab = true; return true; } return e.code === 'KeyF';
    }
    function attach(dialog) {
      d = dialog; const el = o.el, btn = (cls, text, title, down, up) => { const b = el('button', 'pc-sk ' + cls); b.type = 'button'; b.title = title; b.append(el('span', '', text)); b.addEventListener('pointerdown', (e) => { e.preventDefault(); down(); }); if (up) for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, up); b.addEventListener('contextmenu', (e) => e.preventDefault()); b.onclick = (e) => { if (!e.detail) { down(); if (up) setTimeout(up, 350); } d.querySelector('.scene')?.focus({ preventScroll: true }); }; return b; };
      U = { box: el('div', 'pc-skate'), say: el('b'), sum: el('span'), bar: el('i') }; U.box.setAttribute('role', 'status'); U.box.append(U.say, U.sum, U.bar);
      U.board = btn('pc-sk-board', 'Board', 'Skateboard: on it, or off it (B)', toggle); U.flip = btn('pc-sk-flip', 'Flip', 'Kickflip, in the air (Z); pulling back, a heelflip', () => { K.flip = 1; }); U.shove = btn('pc-sk-shove', 'Shove', 'Shove-it: the board spun under you, in the air (X)', () => { K.shove = 1; });
      U.grab = btn('pc-sk-grab', 'Grab', 'Hold: in the air a grab, on the ground a manual (Q)', () => { K.grab = true; }, () => { K.grab = false; }); d.append(U.box, U.board, U.flip, U.shove, U.grab);
      const up = (e) => { if (e.code === 'KeyQ') K.grab = false; }, blur = () => { K.grab = false; }; root.addEventListener('keyup', up); root.addEventListener('blur', blur); d.addEventListener('close', () => { off(true); root.removeEventListener('keyup', up); root.removeEventListener('blur', blur); }); paint();
    }
    function paint() { if (!U || !d) return; const s = o.s, walk = !!s && s.mode === 'walk' && !indoors(); if (U.board.hidden === walk) U.board.hidden = !walk; const on = B.on && walk; if (d.classList.contains('skating') !== on) { d.classList.toggle('skating', on); U.board.setAttribute('aria-pressed', String(on)); } }
    return { B, get on() { return B.on; }, mount, off, toggle, tick, key, attach, step, reset() { off(true); }, get shown() { return shown; }, mover: m, keys: K, tips: 'W push · S brake · A/D carve · Shift push harder · Space ollie · Z kickflip (S+Z heelflip) · X shove-it · Q grab, or a manual on the ground · A/D in the air to spin · B off the board' };
  }

  return { RIDES, PARK, ARC, quarter, lip, crest, ride, props, place, PHYS, TRICKS, run, roll, launch, air, pop, flip, shove, airStep, airTricks, airName, spoiled, land, add, worth, bank, bail, manual, GRIND, rails, grab, grindId, pose, frame, figureAxes, boardAxes, board, create, STANCE };
});
