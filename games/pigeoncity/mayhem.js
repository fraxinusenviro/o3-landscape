/* PIGEON CITY — MORE WAYS TO MISBEHAVE (3.0): one's fists, and six things that should not be possible in a city, on a charge that fills by itself and
 * faster for mischief. What a blow does to cars and people is the engine's (islandflight.js render.strike); here is where, when and how it looks.
 *   const M = PigeonMayhem.create(o)      o: what play.js lends it (see there); o.easy: free play, where the charge fills four times as fast
 *   M.punch() · M.cast() → whether it was: one of the powers, whichever comes up (3.1.1; a test may name one) · M.tick(dt, me) · M.attach(d) · M.key(e) → taken · M.reset() · M.charge 0–1 · M.rate (a pet's)
 *   PigeonMayhem.combo(last, now, n) → which blow comes next; draw(rnd, not) → a power; POWERS; refill(free, rate) → per second: pure, tested */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('../../cityworks.js') : root.OzoneCityWorks, node ? require('../../buildings.js') : root.OzoneBuildings, node ? require('../../beastmodels.js') : root.OzoneBeastModels, node ? require('./shapes.js') : root.PigeonShapes, node ? require('./world.js') : root.PigeonWorld); if (node) module.exports = api; else root.PigeonMayhem = api; })(typeof self === 'object' ? self : this, function (root, WK, BK, BM, SH, W) {
  'use strict';
  const TAU = Math.PI * 2, K = BK.SKIN, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k) => k * k * (3 - 2 * k), lerp = (a, b, k) => a + (b - a) * k;
  const POWERS = [
    { id: 'portal', name: 'Portal', say: 'What goes in comes out over the next street. You too.', d: 'M12 3a9 9 0 1 1-9 9M12 6.500a5.500 5.500 0 1 1-5.500 5.500M12 10a2 2 0 1 1-2 2' },
    { id: 'loaf', name: 'The Great Loaf', say: 'Nine metres of bread, from a great height.', d: 'M3 12c0-4 3-6 9-6s9 2 9 6c0 1.500-1 2.300-1.500 2.500V19h-15v-4.500C4 14.300 3 13.500 3 12zM8.500 7.500l-1 4M13 7l-1 4.500M17.300 8l-1 3.700' },
    { id: 'twister', name: 'Twister', say: 'It has no destination and it is late.', d: 'M3 4h18M5 8h13M8 12h10M10 16h6M12 20h3' },
    { id: 'stampede', name: 'Stampede', say: 'Every animal in town has remembered something.', d: 'M5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 7.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM15 7.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19.500 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12.300 11c2.500 0 5.200 3.500 5.200 6 0 3.500-3.500 2-5.200 2s-5.200 1.500-5.200-2c0-2.500 2.700-6 5.200-6z' },
    { id: 'moon', name: 'Moon gravity', say: 'Down becomes more of a suggestion.', d: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500zM17 3v4M15 5h4' },
    { id: 'pigeon', name: 'Big Pigeon', say: 'Somebody has been feeding it.', d: 'M22 7l-3-1.400a3 3 0 0 0-5 1.600L13 10 3 6c.5 5 3 8 7 9.500L6 20l6-1.500c5.500.5 8.500-2.500 8.500-7V8.500zM12 18.500V22M15 18v4' },
  ], P = Object.fromEntries(POWERS.map((p) => [p.id, p]));
  /** What any of them takes of the charge: one price, or the cheap ones would come up most. */
  const COST = .7;
  /** One of them by chance, each as likely as the next; not one of `not` (the last one, what is still going on). */
  const draw = (rnd, not = []) => { const L = POWERS.filter((p) => !not.includes(p.id)); return L.length ? L[Math.min(L.length - 1, Math.floor(rnd() * L.length))] : null; };
  const DICE = 'M6.500 4h11A2.500 2.500 0 0 1 20 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500v-11A2.500 2.500 0 0 1 6.500 4zM8.500 8.500v.01M15.500 8.500v.01M12 12v.01M8.500 15.500v.01M15.500 15.500v.01';
  const LINK = .95, refill = (free, rate = 1) => (free ? 1 / 20 : 1 / 80) * rate;
  /** The next blow of a row: 0 left, 1 right, 2 the one with the whole arm behind it. */
  const combo = (last, now, n) => (now - last < LINK ? (n + 1) % 3 : 0);
  const BLOW = [{ v: 8, up: 1.6, m: 110, r: .95, arc: .95, t: .24, at: .07 }, { v: 10, up: 2.4, m: 130, r: 1, arc: .95, t: .26, at: .08 }, { v: 17, up: 5.2, m: 420, r: 1.3, arc: 1.2, t: .42, at: .15 }], KICK = { v: 19, up: 5, m: 380, r: 1.4, arc: 1.1, t: .5, at: .1 };

  /* ------------------------------------------------------------------------------------------------ how it looks */
  const once = (f) => { let v = null; return () => v || (v = f()); }, lamp = (k) => [k, 0, 0];
  /** Rings of light that turn: a mouth into somewhere else, R across, upright; it is seen from both sides. */
  const mouth = (R, kind) => { const M = WK.maker(), V = [[.36, .1, .75], [.62, .2, .95], [.2, .75, .95], [.95, .5, 1]]; M.at(0, 0, 0, 0);
    const tri = (L, c, z, k) => { for (const o of [1, -1]) M.face(L.map(([x, y]) => [x, y, z * o]), c, K.lamp, lamp(k), [0, 0, o]); };
    if (kind === 'back') { const n = 36; for (let r = 0; r < 6; r++) for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, r0 = R * r / 6, r1 = R * (r + 1) / 6, k = r / 5; tri([[r0 * Math.cos(a), r0 * Math.sin(a)], [r1 * Math.cos(a), r1 * Math.sin(a)], [r1 * Math.cos(b), r1 * Math.sin(b)], [r0 * Math.cos(b), r0 * Math.sin(b)]], [.02 + .16 * k * k, .01 + .05 * k, .05 + .32 * k], .02, .5); } return M.mesh(); }
    if (kind === 'rim') { const n = 48; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, w = (t) => R * (1.02 + .035 * Math.sin(t * 7) + .02 * Math.sin(t * 17)), q = R * .93; tri([[q * Math.cos(a), q * Math.sin(a)], [w(a) * Math.cos(a), w(a) * Math.sin(a)], [w(b) * Math.cos(b), w(b) * Math.sin(b)], [q * Math.cos(b), q * Math.sin(b)]], i % 3 ? V[3] : V[2], .06, 2.2); } return M.mesh(); }
    for (let s = 0; s < 5; s++) for (let i = 0; i < 16; i++) { const t = i / 16, u = (i + 1) / 16, A = (k) => s / 5 * TAU + k * 3.4, r = (k) => R * (.94 - .86 * k), w = (k) => .13 * (1 - k) + .02, p = (k, e) => [r(k) * Math.cos(A(k) + e * w(k)), r(k) * Math.sin(A(k) + e * w(k))]; tri([p(t, -1), p(t, 1), p(u, 1), p(u, -1)], V[s % 4], .04 + .004 * s, 1.2 + t); } return M.mesh(); };
  const loaf = () => { const c = [.72, .42, .16], q = [], M = WK.maker(); for (let i = 0; i < 5; i++) { const z = -3.2 + i * 1.6; q.push({ a: [-.9, 1.7, z], b: [.9, 1.7, z], ra: 1.75, rb: 1.75, k: .5, s: [1, 1, .82] }); } q.push({ a: [0, 1, -3], b: [0, 1, 3], ra: 1.7, rb: 1.7, k: .7, s: [1.35, .6, 1] });
    const S = BM.sculpt(q, .34); M.at(0, 0, 0, 0); for (let i = 0; i < S.P.length; i += 3) { const [x, y, z] = [S.P[i], S.P[i + 1], S.P[i + 2]], cut = Math.abs((z + 4) % 1.6 - .8 + .35 * x) < .2 && S.N[i + 1] > .55, k = clamp(.55 + .5 * S.N[i + 1], .35, 1); M.V.push(x, Math.max(0, y), z, S.N[i], S.N[i + 1], S.N[i + 2], ...(cut ? [.93, .8, .55] : c.map((v, j) => v * (1.25 - .45 * k) + (j === 0 ? .06 : 0))), 10 + K.paint, 0, .18, 1); } for (const i of S.I) M.I.push(i); return M.mesh(); };
  /** A turn of the wind, one metre across and one high, wider at the top: what a twister is stacked from. */
  const gust = (o) => { const M = WK.maker(), n = 26; M.at(0, 0, 0, 0); for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { if ((i * 7 + r * 5 + o * 3) % 11 < 3) continue; const a = i / n * TAU, b = (i + 1.25) / n * TAU, y = r * .3 + .05 * ((i * 3 + o) % 4), R = .42 + .1 * y, c = [.42, .4, .38].map((v) => v * (.75 + .1 * ((i + r * 2) % 5))), p = (t, h) => [(R + .12 * h) * Math.cos(t), y + h, (R + .12 * h) * Math.sin(t)]; for (const e of [1, -1]) M.face([p(a, 0), p(b, .05), p(b, .2), p(a, .16)], c, K.paint, [0, 0, 1], [Math.cos(a) * e, 0, Math.sin(a) * e]); } return M.mesh(); };
  const MESH = { back: once(() => mouth(2.7, 'back')), rim: once(() => mouth(2.7, 'rim')), swirl: once(() => mouth(2.7, 'swirl')), loaf: once(loaf), gust: [0, 1, 2].map((o) => once(() => gust(o))), bird: once(() => [0, 1, -1, 2].map((p) => SH.pigeon(p, [.62, .65, .72]))), shade: once(() => SH.ring(1, [1, .3, .15])) };

  /* one's own fists, from one's own eyes (hands.js): +x right, +y up, +z ahead */
  const SLEEVE = { realtor: [[.10, .14, .3], [.78, .56, .44]], mechanic: [[.16, .28, .5], [.32, .2, .14]], nonna: [[.07, .07, .08], [.8, .6, .48]], newguy: [[.2, .42, .26], [.74, .52, .38]], nights: [[.24, .16, .32], [.8, .62, .5]], deputy: [[.42, .36, .22], [.6, .41, .28]], bear: [[.2, .12, .07], [.24, .15, .09], 1], rat: [[.3, .28, .27], [.62, .47, .44], 1], butcher: [[.8, .78, .74], [.82, .62, .54]], swamp: [[.13, .2, .1], [.2, .3, .14], 1], tall: [[.04, .04, .05], [.8, .77, .72]], ape: [[.18, .11, .07], [.13, .08, .06], 1] };
  function fist(who) {
    const HN = root.OzoneHands, [cloth, skin, claws] = SLEEVE[who] || SLEEVE.realtor, S = BM.sculpt([{ a: [0, -.005, -.02], b: [0, 0, .035], ra: .04, rb: .042, k: .012, s: [1.05, .95, 1] }, { a: [0, -.004, -.12], b: [0, -.004, -.03], ra: .03, rb: .031, k: .02 }, ...[-.031, -.0105, .0105, .031].map((x, i) => ({ a: [x, .018 - Math.abs(i - 1.5) * .003, .058], b: [x, -.024, .064], ra: .0145, rb: .0135, k: .005 })), { a: [-.036, -.012, .012], b: [.006, -.034, .072], ra: .0155, rb: .013, k: .007 }], .0062), V = [], I = [...S.I];
    for (let i = 0; i < S.P.length; i += 3) { const near = 1 - .22 * clamp(-S.N[i + 1], 0, 1) - .12 * (S.P[i + 2] > .06 && Math.abs(Math.sin(S.P[i] * 150)) < .25 ? 1 : 0); V.push(S.P[i], S.P[i + 1], S.P[i + 2], S.N[i], S.N[i + 1], S.N[i + 2], ...skin.map((v) => v * near), claws ? HN.MAT.cloth : HN.MAT.skin); }
    const o = V.length / HN.STRIDE, n = 14, R = [[-.62, .066], [-.3, .055], [-.115, .043], [-.1, .044], [-.1, .034]]; for (const [z, r] of R) for (let i = 0; i <= n; i++) { const a = i / n * TAU; V.push(r * Math.cos(a), -.004 + r * Math.sin(a), z, Math.cos(a), Math.sin(a), 0, ...cloth, HN.MAT.cloth); } for (let r = 1; r < R.length; r++) for (let i = 0; i < n; i++) { const k = o + (r - 1) * (n + 1) + i, m = k + n + 1; I.push(k, k + 1, m, k + 1, m + 1, m); }
    return { verts: new Float32Array(V), indices: new Uint32Array(I) };
  }
  /** Turned: up (pitch), to the left (yaw) and about its own length (roll). Where its x, y and z go. */
  function turned(pitch, yaw, roll) { const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), z = [-sy * cp, sp, cy * cp], x0 = [cy, 0, sy], y0 = [z[1] * x0[2] - z[2] * x0[1], z[2] * x0[0] - z[0] * x0[2], z[0] * x0[1] - z[1] * x0[0]]; return [...x0.map((v, i) => v * cr + y0[i] * sr), ...y0.map((v, i) => v * cr - x0[i] * sr), ...z]; }

  /* the same for all to see: how the player's figure is held (citizens.js uTalk and uHold). Each: the right arm and the left (raise, elbow, turned in,
   * out), the head (nod, tilt, look), twist, lean, the right foot and the left (ahead, up, toe), how far down, how wide */
  const HOLD = {
    guard: { r: [.42, 2.05, .3, .12], l: [.75, 1.7, .3, .1], h: [.1, 0, -.22], twist: .26, lean: -.1, fr: [-.24, .02, -.2], fl: [.22, 0, 0], drop: .06, wide: .07 },
    jab: { r: [.42, 2.05, .3, .12], l: [1.55, .03, .05, .02], h: [.1, 0, -.26], twist: .3, lean: -.16, fr: [-.3, .03, -.35], fl: [.38, 0, 0], drop: .08, wide: .06 },
    cross: { r: [1.55, .03, .05, .02], l: [.6, 2, .3, .12], h: [.1, 0, .3], twist: -.34, lean: -.22, fr: [-.26, .08, -.6], fl: [.36, 0, 0], drop: .1, wide: .05 },
    wind: { r: [.1, 1.5, -.4, .75], l: [1, 1.5, .4, .15], h: [.12, 0, -.55], twist: .72, lean: .02, fr: [-.3, 0, 0], fl: [.2, .03, .1], drop: .15, wide: .1 },
    swing: { r: [1.62, .35, .6, .2], l: [.2, 1.7, .1, .35], h: [.05, 0, .5], twist: -.66, lean: -.26, fr: [-.2, .12, -.75], fl: [.42, 0, 0], drop: .13, wide: .08 },
    tuck: { r: [-.5, 1.3, 0, .5], l: [.9, 1.4, .3, .4], h: [.1, 0, -.1], twist: .2, lean: -.15, fr: [.2, .45, -.5], fl: [-.2, .1, -.6], drop: -.1, wide: .05 },
    kick: { r: [-.7, .7, 0, .75], l: [1.1, 1.1, .3, .5], h: [.25, 0, .15], twist: -.2, lean: .42, fr: [.85, .86, .5], fl: [-.05, .42, -.7], drop: -.38, wide: .04 },
    /* over something, on the way up and on the way down */
    leap: { r: [1.15, .9, 0, .4], l: [-.6, 1, 0, .45], h: [.12, 0, 0], twist: .16, lean: -.16, fr: [-.36, .36, -.8], fl: [.42, .5, .15], drop: -.04, wide: .05 },
    land: { r: [.5, .5, 0, .8], l: [.35, .5, 0, .8], h: [-.12, 0, 0], twist: .04, lean: -.12, fr: [-.14, .14, -.35], fl: [.24, .18, .1], drop: .02, wide: .07 },
    /* and for those who hit back (brawl.js): a kick from where one stands, a guard that is held, what a blow does to one, and what one does to annoy */
    chamber: { r: [.3, 1.8, .2, .3], l: [.9, 1.7, .3, .15], h: [.1, 0, -.1], twist: .1, lean: .06, fr: [.2, .52, -.35], fl: [-.03, 0, 0], drop: .05, wide: .05 },
    front: { r: [-.4, 1.1, 0, .5], l: [.9, 1.5, .3, .25], h: [.18, 0, .05], twist: -.16, lean: .34, fr: [.86, .84, .45], fl: [-.05, 0, 0], drop: .02, wide: .04 },
    block: { r: [1.12, 2.3, .62, .04], l: [1.22, 2.22, .62, .04], h: [-.3, 0, 0], twist: .06, lean: -.2, fr: [-.22, .01, -.12], fl: [.2, 0, 0], drop: .13, wide: .07 },
    slip: { r: [.5, 2, .3, .2], l: [.7, 1.8, .3, .2], h: [.05, .1, 0], twist: .2, lean: .32, fr: [-.42, .02, -.2], fl: [.2, .04, .3], drop: .16, wide: .06 },
    hurt: { r: [.2, 1.1, .1, .42], l: [.4, 1, .1, .46], h: [.55, .16, .55], twist: -.42, lean: .27, fr: [-.36, .02, -.25], fl: [.22, .07, .3], drop: .07, wide: .06 },
    gut: { r: [.75, 1.75, .95, .05], l: [.85, 1.7, .95, .05], h: [-.35, 0, 0], twist: .1, lean: -.56, fr: [-.26, .02, -.3], fl: [.2, 0, 0], drop: .15, wide: .08 },
    open: { r: [.7, .7, -.3, .95], l: [.6, .8, -.3, .9], h: [.4, -.1, .1], twist: .16, lean: .2, fr: [-.32, .02, -.2], fl: [.2, .05, .25], drop: .05, wide: .06 },
    kneel: { r: [1.05, .25, .1, .1], l: [1.05, .25, .1, .1], h: [.35, 0, 0], twist: 0, lean: -.95, fr: [-.42, .03, -.95], fl: [.34, .02, 0], drop: .46, wide: .05 },
    wide: { r: [.55, .4, -.35, 1], l: [.55, .4, -.35, 1], h: [.24, .06, .1], twist: .05, lean: .1, fr: [-.08, 0, 0], fl: [.1, 0, 0], drop: .02, wide: .08 },
    wide2: { r: [.85, .6, -.35, 1.15], l: [.85, .6, -.35, 1.15], h: [.36, -.06, -.1], twist: -.05, lean: .16, fr: [-.08, 0, 0], fl: [.1, 0, 0], drop: .04, wide: .08 },
    beckon: { r: [1.25, .35, .1, .08], l: [.1, 1.5, .7, .4], h: [.12, .1, 0], twist: -.2, lean: .04, fr: [.12, 0, 0], fl: [-.1, 0, 0], drop: .02, wide: .07 },
    beckon2: { r: [1.15, 1.75, .1, .08], l: [.1, 1.5, .7, .4], h: [.2, .1, 0], twist: -.2, lean: .06, fr: [.12, 0, 0], fl: [-.1, 0, 0], drop: .02, wide: .07 },
    shake: { r: [2.2, 1.1, .1, .15], l: [.05, .3, 0, .1], h: [-.05, 0, 0], twist: -.14, lean: -.12, fr: [.16, 0, 0], fl: [-.12, 0, 0], drop: .03, wide: .06 },
    shake2: { r: [1.85, 1.5, .1, .15], l: [.15, .4, 0, .12], h: [-.12, 0, .1], twist: -.2, lean: -.18, fr: [.16, 0, 0], fl: [-.12, 0, 0], drop: .05, wide: .06 },
    cheer: { r: [2.85, .3, 0, .35], l: [2.85, .3, 0, .35], h: [.3, 0, .15], twist: .08, lean: .08, fr: [-.05, 0, 0], fl: [.05, 0, 0], drop: .01, wide: .08 },
    cheer2: { r: [2.5, .9, 0, .45], l: [2.5, .9, 0, .45], h: [.2, 0, -.15], twist: -.08, lean: .02, fr: [-.05, 0, 0], fl: [.05, 0, 0], drop: .09, wide: .08 },
  };
  const MOVES = [['guard', 'jab'], ['guard', 'cross'], ['wind', 'swing']], FLY = ['tuck', 'kick'];
  /** Into the numbers the figure is drawn with: pose a, k of the way to b. feet: whether they are held too, or go on walking. */
  function hold(out, a, b, k, feet) {
    const m = (p, q) => p + (q - p) * k, A = HOLD[a], B = HOLD[b]; for (let i = 0; i < 4; i++) { out[i] = m(A.r[i], B.r[i]); out[4 + i] = m(A.l[i], B.l[i]); } for (let i = 0; i < 3; i++) { out[8 + i] = m(A.h[i], B.h[i]); out[16 + i] = m(A.fr[i], B.fr[i]); out[20 + i] = m(A.fl[i], B.fl[i]); }
    out[11] = m(A.twist, B.twist); out[12] = .03; out[13] = out[14] = out[15] = 0; out[19] = feet ? 2 : 1; out[23] = m(A.lean, B.lean); out[24] = m(A.drop, B.drop); out[25] = m(A.wide, B.wide); return out;
  }
  function create(o) {
    const { movers, rnd } = o, run = [], drop = (m) => { const i = movers.indexOf(m); if (i >= 0) movers.splice(i, 1); }, add = (m) => { movers.push(m); return m; }, sound = (n) => { const A = root.OzoneAudio; if (A && A.effect) A.effect(n); }, calm = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches);
    const M = { charge: o.charge ?? .6, rate: 1, was: null, run, POWERS, tick, punch, cast, attach, key, reset, strike }; let U = null, clock = 0, blow = null, last = -9, n = -1, guard = -9, quake = 0, G = null; const hands = [{ scale: 1 }, { scale: 1 }], arms = new Float32Array(28);
    const strong = o.me && o.me.odd ? 1.45 : 1, look = () => o.s.yaw + (o.s.orbit || 0), ahead = (d, a = look()) => ({ x: o.s.x + Math.sin(a) * d, z: o.s.z - Math.cos(a) * d });
    /** A blow or a blast, on the city's own and on the game's. */
    function strike(q) {
      const hit = o.render.strike ? o.render.strike(q) : []; const fx = Math.sin(q.aim || 0), fz = -Math.cos(q.aim || 0); let n = hit.length;
      for (const f of o.foes()) { const z = f.z, dx = z.x - q.x, dz = z.z - q.z, l = Math.hypot(dx, dz) || 1e-3; if (z.state === 'down' || l > q.r + .4 || (z.up || 0) > q.r + 2 || q.arc && l > .5 && (dx * fx + dz * fz) / l < Math.cos(q.arc)) continue; const s = q.pull ? -1 : 1, ux = q.aim == null ? dx / l * s : fx, uz = q.aim == null ? dz / l * s : fz; o.fell(z, ux * q.v * .8, uz * q.v * .8, 2 + (q.up || 0)); f.hurt(q.by); n++; }
      return n;
    }

    /* ---- one's fists */
    function punch() {
      const s = o.s; if (!s || s.mode !== 'walk' || o.busy || blow && blow.t < blow.q.t * .7) return false; const run2 = Math.abs(s.speed) > 5.5; n = run2 ? 2 : combo(last, clock, n); last = clock; guard = clock; blow = { t: 0, n, q: run2 ? KICK : BLOW[n], kick: run2, done: false }; sound('swing'); if (run2) { const a = s.yaw; o.push(Math.sin(a), -Math.cos(a), .22); } return true;
    }
    function fists(dt) {
      const s = o.s, r = o.render; if (blow) { blow.t += dt; if (!blow.done && blow.t >= blow.q.at) { blow.done = true; const q = blow.q, a = s.yaw, k = strong * (r.air && r.air.g ? 1.5 : 1), hit = strike({ x: s.x + Math.sin(a) * .55, z: s.z - Math.cos(a) * .55, r: q.r, aim: a, arc: q.arc, v: q.v * k, up: q.up * k, m: q.m * k, by: 'punch', quiet: true, spare: o.spare }); if (hit) { sound('blow'); M.charge = Math.min(1, M.charge + .03 * hit); quake = Math.max(quake, blow.n === 2 ? .5 : .2); } } if (blow.t >= blow.q.t + .1) blow = null; }
      const up = clock - guard < 2.6 && s.mode === 'walk' && !o.busy; if (!up) { if (r.hands === hands) r.hands = null; if (s.fist === arms) s.fist = null; G = null; return; }
      const inn = ease(clamp((clock - guard) / .12, 0, 1)) * (blow ? 1 : ease(clamp((2.6 - clock + guard) / .35, 0, 1))), t = blow ? blow.t / blow.q.t : 1, out = blow && t < 1 ? Math.sin(Math.PI * Math.pow(t, .62)) : 0, big = blow && blow.n === 2, right = !blow || blow.n > 0;
      if (root.OzoneHands) { G = G || fist(o.me && o.me.id); const bob = .006 * Math.sin(clock * 5.2);
        for (const e of [1, -1]) { const h = hands[e > 0 ? 0 : 1], k = (e > 0) === right ? out : 0, x = lerp(.15, big ? -.04 : .02, k) + (big && k ? .24 * Math.sin(Math.PI * Math.min(1, t * 1.7)) * (1 - k) : 0), y = lerp(-.17, big ? -.045 : -.07, k) - (1 - inn) * .3 + bob * e, z = lerp(.36, big ? .62 : .66, k); h.mesh = G; h.at = [x * e, y, z]; h.m = turned(lerp(.42, .08, k), e * lerp(.22, big ? .5 : .1, k), e * lerp(.95, .12, k)); } r.hands = hands; }
      { const T = blow ? blow.t / (blow.q.t + .1) : 1, [w, h] = blow ? blow.kick ? FLY : MOVES[blow.n] : ['guard', 'guard'], still = Math.abs(s.speed) < .6 || blow && (blow.kick || blow.n === 2); // back to the guard after each: wind up, let go, come back
        if (T < .22) hold(arms, 'guard', w, ease(T / .22), still); else if (T < .42) hold(arms, w, h, ease((T - .22) / .2), still); else if (T < .6) hold(arms, h, h, 0, still); else hold(arms, h, 'guard', ease(clamp((T - .6) / .4, 0, 1)), still);
        if (!blow) { arms[24] += .012 * Math.sin(clock * 5.2); arms[0] += .05 * Math.sin(clock * 5.2); arms[4] += .05 * Math.sin(clock * 5.2 + 1); } s.fist = arms; }
    }

    /* ---- the powers */
    const bodies = () => (o.render.loose ? o.render.loose.bodies : []), wake = (b) => { b.asleep = false; b.still = 0; b.age = Math.min(b.age, 1); };
    const MAKE = {
      portal() {
        const s = o.s, d = s.mode === 'walk' ? 12 : s.mode === 'drive' ? 30 : 34, a = look(), p = ahead(d, a), y = o.y(p.x, p.z) + 2.45, far = ahead(d + 24, a), top = Math.max(y, o.y(far.x, far.z)) + 30, yaw = a + Math.PI, set = (x, h, z, tip) => ['back', 'swirl', 'rim'].map((k) => add({ mesh: MESH[k](), x, y: h, z, yaw, tip, roll: 0, scale: .01 })), A = set(p.x, y, p.z, 0), B = set(far.x, top, far.z, Math.PI / 2); let pull = 0, count = 0, through = false; sound('portal');
        return { s: 13, tick(e, dt, me) {
          const k = ease(clamp(e.t / .7, 0, 1)) * ease(clamp((e.s - e.t) / .6, 0, 1)); for (const L of [A, B]) { L[1].roll += dt * 2.6; L[2].roll -= dt * .7; for (const m of L) m.scale = Math.max(.01, k * (L === B ? 1.35 : 1)); } if (k < .6) return;
          if ((pull -= dt) <= 0) { pull = .22; strike({ x: p.x, z: p.z, r: 15, v: 6.5, up: 1.6, m: 900, pull: true, quiet: true, by: 'power', only: () => rnd() < .2 }); }
          for (const b of bodies()) { if (b.mode !== 'rigid' || (b.sent || 0) > clock) continue; const dx = p.x - b.c[0], dy = y - b.c[1], dz = p.z - b.c[2], l = Math.hypot(dx, dy, dz) || 1; if (l < 2.6) { b.sent = clock + 6; b.c[0] = far.x + (rnd() - .5) * 2.4; b.c[1] = top - 1.5; b.c[2] = far.z + (rnd() - .5) * 2.4; b.v = [(rnd() - .5) * 5, -5, (rnd() - .5) * 5]; wake(b); count++; continue; } if (l > 18) continue; const f = (15 + 60 / l) * dt; wake(b); b.v[0] += dx / l * f; b.v[2] += dz / l * f; b.v[1] += (dy / l * f + (l < 9 ? 11 : 4) * dt); if (l < 7) { b.v[0] *= 1 - dt * 1.5; b.v[2] *= 1 - dt * 1.5; } }
          for (const f of o.foes()) if (Math.hypot(f.z.x - p.x, f.z.z - p.z) < 3 && (f.z.up || 0) < 5) { o.fell(f.z, 0, 0, 0); f.z.x = far.x; f.z.z = far.z; f.z.up = 27; f.hurt('power'); }
          if (!through && e.t > 1 && me.up < 5 && Math.hypot(me.x - p.x, me.z - p.z) < (me.mode === 'drive' ? 3 : 1.7)) { through = true; const w = rnd() * TAU, q = 180 + rnd() * 320; sound('portal'); o.move(p.x + Math.cos(w) * q, p.z + Math.sin(w) * q); const at = o.near(o.s.x, o.s.z); o.note('Through, and out' + (at ? ' on ' + at.name : '') + '. Your left shoe is now a right shoe.'); o.pay(60, 'Went through', 'intel'); e.t = Math.max(e.t, e.s - 1); }
        }, end() { for (const m of [...A, ...B]) drop(m); if (count > 2) o.note(count + ' things are now somewhere else.'); } };
      },
      loaf() {
        const s = o.s, p = ahead(s.mode === 'walk' ? 26 : 48), y = o.y(p.x, p.z), m = add({ mesh: MESH.loaf(), x: p.x, y: y + 150, z: p.z, yaw: rnd() * TAU, tip: .25, scale: 1.25 }), w = add({ mesh: MESH.shade(), x: p.x, y: y + .1, z: p.z, yaw: 0, scale: 7 }); let down = false; sound('fall');
        return { s: 34, tick(e, dt, me) {
          const T = 1.9; if (!down) { const k = clamp(e.t / T, 0, 1); m.y = y + 150 * (1 - k * k); m.tip = .25 * (1 - k); m.yaw += dt * .8; w.scale = 7 - 2.5 * k; if (k >= 1) { down = true; drop(w); m.y = y - .15; m.tip = .03; sound('boom'); quake = 1; strike({ x: p.x, z: p.z, r: 24, v: 18, up: 9, m: 1300, by: 'power', quiet: true }); const dx = me.x - p.x, dz = me.z - p.z, l = Math.hypot(dx, dz) || 1; if (l < 14 && me.mode === 'walk') o.push(dx / l, dz / l, .7); for (let i = 0; i < 3; i++) o.land(p.x + (rnd() - .5) * 14, p.z + (rnd() - .5) * 14, 14, true); o.note('It is sourdough. The pigeons were told in advance.'); } return; }
          if (!e.fed && me.mode === 'walk' && Math.hypot(me.x - p.x, me.z - p.z) < 8) { e.fed = true; o.give('crumb', 5); } m.y = y - .15 - 5.5 * ease(clamp((e.t - e.s + 6) / 6, 0, 1));
        }, end() { drop(m); drop(w); } };
      },
      twister() {
        const a = look(), p = ahead(o.s.mode === 'walk' ? 22 : 40, a), L = Array.from({ length: 11 }, (_, i) => add({ mesh: MESH.gust[i % 3](), x: p.x, y: -99, z: p.z, yaw: i, scale: 1 })); let w = a, hit = 0, y = o.y(p.x, p.z), gust2 = 0; sound('wind');
        return { s: 17, tick(e, dt, me) {
          const k = ease(clamp(e.t / 1.6, 0, 1)) * ease(clamp((e.s - e.t) / 1.8, 0, 1)); w += (Math.sin(e.t * .9) * .7 + (rnd() - .5) * .8) * dt; { let top = -9, best = w; for (const da of [0, .5, -.5, 1.1, -1.1, 1.8, -1.8, 3]) { const v = (o.free(p.x + Math.sin(w + da) * 7, p.z - Math.cos(w + da) * 7, 1.2) ? 2 : 0) - Math.abs(da) * .3; if (v > top) { top = v; best = w + da; } } w += clamp(best - w, -dt * 3, dt * 3); } /* down the streets, not through the houses */ p.x += Math.sin(w) * 4.6 * dt; p.z -= Math.cos(w) * 4.6 * dt; y += (o.y(p.x, p.z) - y) * Math.min(1, dt * 4); if ((gust2 -= dt) < 0) { gust2 = 2.3; sound('wind'); }
          L.forEach((m, i) => { const h = i / 10, sc = (2.2 + 11 * h * h) * (.25 + .75 * k); m.scale = sc; m.y = y + 24 * h * k - .2; m.x = p.x + Math.sin(e.t * 2.1 + h * 4) * 2.6 * h; m.z = p.z + Math.cos(e.t * 1.7 + h * 4) * 2.6 * h; m.yaw += dt * (9 - 4.5 * h); }); if (k < .4) return;
          if ((hit -= dt) <= 0) { hit = .2; strike({ x: p.x, z: p.z, r: 6, v: 4, up: 8, m: 1000, by: 'power', quiet: true }); }
          for (const b of bodies()) { if (b.mode !== 'rigid') continue; const dx = b.c[0] - p.x, dz = b.c[2] - p.z, l = Math.hypot(dx, dz) || 1, h = b.c[1] - y; if (l > 13 || h > 25 || (b.sent || 0) > clock) continue; if (h > 21) { b.sent = clock + 5; b.v[0] = dx / l * 15 - dz / l * 9; b.v[2] = dz / l * 15 + dx / l * 9; b.v[1] = 5; continue; } wake(b); const g = Math.min(1, dt * 3), want = 2.4 + h * .3, inn = (want - l) * 1.6; b.v[0] += (-dz / l * 11 + dx / l * inn + Math.sin(w) * 4.6 - b.v[0]) * g; b.v[2] += (dx / l * 11 + dz / l * inn - Math.cos(w) * 4.6 - b.v[2]) * g; b.v[1] += ((b.m > 600 ? 4.6 : 7) - b.v[1]) * g + 9.8 * dt; }
          const dx = me.x - p.x, dz = me.z - p.z, l = Math.hypot(dx, dz) || 1; if (l < 5 && me.mode === 'walk' && me.up < 4) o.push((dx / l - dz / l) * .8, (dz / l + dx / l) * .8, .3);
        }, end() { for (const m of L) drop(m); } };
      },
      stampede() {
        const a = look(), kinds = ['moose', 'goat', 'llama', 'dog', 'capybara', 'goat', 'goose', 'moose', 'tortoise', 'llama', 'dog', 'capybara', 'penguin', 'goat'], L = kinds.map((kind, i) => { const u = rnd(), F = BM.frames(kind, u, 0, true), side = ((i % 5) - 2) * 2.3 + (rnd() - .5), back = -16 - Math.floor(i / 5) * 5 - rnd() * 3, x = o.s.x + Math.sin(a) * back + Math.cos(a) * side, z = o.s.z - Math.cos(a) * back + Math.sin(a) * side; return { F, a, h: a, v: (kind === 'tortoise' ? 13 : 9.5) + rnd() * 2.5, g: rnd() * 8, t: i * .02, r: kind === 'moose' ? 1.8 : 1.2, x, z, m: add({ mesh: F.walk(0), x, y: -99, z, yaw: a, scale: 1.12, hidden: true }) }; }); let hoof = 0; sound('hooves');
        return { s: 13, tick(e, dt, me) {
          if ((hoof -= dt) < 0) { hoof = 1.3; sound('hooves'); } for (const q of L) {
            let best = q.h, top = -9; for (const da of [0, .35, -.35, .8, -.8, 1.4, -1.4]) { const x = q.x + Math.sin(q.h + da) * 3.4, z = q.z - Math.cos(q.h + da) * 3.4, v = (o.free(x, z, .6) ? 2 : 0) - Math.abs(da) * .5 - .55 * (1 - Math.cos(q.h + da - q.a)); if (v > top) { top = v; best = q.h + da; } } q.h += clamp(best - q.h, -dt * 6, dt * 6);
            const x = q.x + Math.sin(q.h) * q.v * dt, z = q.z - Math.cos(q.h) * q.v * dt; q.x = x; q.z = z; q.g += dt * q.v * 1.15; const step2 = Math.abs(Math.sin(q.g * .39)); q.m.hidden = e.t < .15 || !o.free(x, z, .1); q.m.x = x; q.m.z = z; if (!(q.gt > clock)) { q.gt = clock + .1; q.gy = o.y(x, z); } q.m.y = q.gy + .16 * step2; q.m.tip = .09 * Math.sin(q.g * .78); q.m.yaw = q.h; q.m.mesh = q.F.walk(Math.floor(q.g));
            if ((q.t -= dt) <= 0) { q.t = .2; strike({ x: x + Math.sin(q.h) * .7, z: z - Math.cos(q.h) * .7, r: q.r, v: 13, up: 4.4, m: 700, aim: q.h, by: 'power', quiet: true }); }
          } if (e.t > 2 && L.every((q) => Math.hypot(q.x - me.x, q.z - me.z) > 150)) e.over = true;
        }, end() { for (const q of L) drop(q.m); } };
      },
      moon() {
        let t = 0; const air = o.render.air; if (air) air.g = 1.45; sound('moon'); o.note('Everything weighs about as much as an excuse.');
        return { s: 20, tick(e, dt, me) { if ((t -= dt) <= 0) { t = .8; strike({ x: me.x + (rnd() - .5) * 26, z: me.z + (rnd() - .5) * 26, r: 17, v: .9, up: 3.4, m: 1500, even: true, spin: .5, by: 'power', quiet: true, only: (q) => rnd() < .3 && q.kind !== 'lamp' && !(q.hold > 3) }); } }, end() { if (air) delete air.g; quake = Math.max(quake, .5); sound('blow'); } };
      },
      pigeon() {
        const B = MESH.bird(), a = look(), p = ahead(o.s.mode === 'walk' ? 40 : 65, a), y = o.y(p.x, p.z), H = 40, m = add({ mesh: B[1], x: p.x - Math.sin(a) * 190, y: y + 120, z: p.z + Math.cos(a) * 190, yaw: a, scale: H }); let state = 'come', t = 0, to = null, from = [m.x, m.y, m.z], pecks = 0, gy = y; sound('coo');
        const target = (me) => { const L = o.render.life ? o.render.life.near(m.x, m.z, 46).filter((q) => q.kind === 'car' || q.kind === 'parked' || q.kind === 'person' && rnd() < .15) : [], q = L[Math.floor(rnd() * L.length)]; return q ? [q.x, q.z] : [me.x + (rnd() - .5) * 50, me.z + (rnd() - .5) * 50]; };
        return { s: 26, tick(e, dt, me) {
          t += dt; const flap = B[Math.sin(clock * 9) > 0 ? 1 : 2]; if (state === 'come') { const k = clamp(t / 2.8, 0, 1), u = ease(k); m.x = lerp(from[0], p.x, u); m.z = lerp(from[2], p.z, u); m.y = lerp(from[1], y, k * k); m.mesh = flap; if (k >= 1) { state = 'stand'; t = 0; m.mesh = B[0]; quake = 1; sound('boom'); sound('coo'); strike({ x: m.x, z: m.z, r: 17, v: 16, up: 8, m: 1300, by: 'power', quiet: true }); o.note('It is not angry. It is only very large.'); } return; }
          if (state === 'go') { const u = t; m.mesh = flap; m.y = gy + u * u * 9 + u * 4; m.x += Math.sin(m.yaw) * 14 * dt; m.z -= Math.cos(m.yaw) * 14 * dt; if (u > 4.5) e.over = true; return; }
          if (e.t > 21) { state = 'go'; t = 0; o.land(m.x, m.z, 14, true); return; }
          if (state === 'stand' && t > .7) { to = target(me); state = 'walk'; t = 0; pecks++; } if (state === 'walk') { const dx = to[0] - m.x, dz = to[1] - m.z, l = Math.hypot(dx, dz) || 1, reach2 = H * .27; m.yaw += Math.atan2(Math.sin(Math.atan2(dx, -dz) - m.yaw), Math.cos(Math.atan2(dx, -dz) - m.yaw)) * Math.min(1, dt * 4); if (l > reach2 + 1.5 && t < 4) { const v = 11 * Math.max(0, Math.sin(t * 6)); m.x += dx / l * v * dt; m.z += dz / l * v * dt; m.tip = .06 * Math.sin(t * 12); if (Math.sin(t * 6) < 0 && Math.sin((t - dt) * 6) >= 0) { quake = Math.max(quake, .35); strike({ x: m.x, z: m.z, r: 6, v: 9, up: 4, m: 1300, by: 'power' }); } } else { state = 'peck'; t = 0; m.tip = 0; } }
          if (state === 'peck') { m.mesh = t < .5 ? B[3] : B[0]; if (!to.hit && t > .16) { to.hit = true; quake = Math.max(quake, .4); const x = m.x + Math.sin(m.yaw) * H * .27, z = m.z - Math.cos(m.yaw) * H * .27; strike({ x, z, r: 4.6, v: 10, up: 12, m: 1400, by: 'power' }); } if (t > .85) { state = 'stand'; t = 0; } }
          if (!(e.gt > clock)) { e.gt = clock + .1; gy = o.y(m.x, m.z); } m.y += (gy - m.y) * Math.min(1, dt * 5);
        }, end() { drop(m); } };
      },
    };
    /** Do one of them, if there is charge enough: whichever comes up. */
    function cast(id) {
      if (!o.s || o.busy || o.puzzle) return false; if (M.charge < COST) { o.note('Not charged yet: ' + Math.floor(M.charge * 100) + '% of ' + COST * 100 + '%. Mischief fills it faster.'); return false; }
      const on = run.map((e) => e.id), p = id ? P[id] : draw(rnd, [M.was, ...on]); if (!p || on.includes(p.id)) return false;
      M.was = p.id; const e = Object.assign(MAKE[p.id](), { id: p.id, t: 0 }); M.charge -= COST; run.push(e); o.shown && o.shown(p); return true;
    }
    function tick(dt, me) {
      clock += dt; M.charge = Math.min(1, M.charge + refill(o.easy, M.rate) * dt); fists(dt); for (let i = run.length - 1; i >= 0; i--) { const e = run[i]; e.t += dt; e.tick(e, dt, me); if (e.t >= e.s || e.over) { e.end(); run.splice(i, 1); } }
      if (quake > 0) { quake = Math.max(0, quake - dt * 2.2); if (!calm() && o.s.mode !== 'fly') { o.s.pitch += Math.sin(clock * 47) * quake * quake * .012; o.s.yaw += Math.sin(clock * 39 + 1) * quake * quake * .006; } } paint();
    }
    function reset() { for (const e of run) e.end(); run.length = 0; blow = null; guard = -9; if (o.s && o.s.fist === arms) o.s.fist = null; if (o.render && o.render.hands === hands) o.render.hands = null; }

    /* ---- on the screen */
    const el = o.el, icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
    function attach(d) {
      U = { shown: '' }; const b = U.fist = el('button', 'pc-fist'); b.type = 'button'; b.title = 'Punch (F). At a run: a flying kick'; b.innerHTML = icon('M6 11V7.500a1.700 1.700 0 0 1 3.400 0V10M9.400 9.500V6a1.700 1.700 0 0 1 3.400 0v3.500M12.800 9.500V6.500a1.700 1.700 0 0 1 3.400 0v4M16.200 10.500V8.500a1.600 1.600 0 0 1 3.200 0V14c0 4-2.500 6.500-6.500 6.500S6 18.500 5 15.500L4 13c-.5-1.500 1.300-2.500 2.200-1.200l1.300 2'); b.append(el('span', '', 'Punch'));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); punch(); }); b.onclick = (e) => { if (!e.detail) punch(); };
      const p = U.power = el('button', 'pc-power'); p.type = 'button'; p.title = 'A power, whichever comes up (C)'; p.onclick = () => { cast(); d.querySelector('.scene')?.focus({ preventScroll: true }); }; d.append(b, p); paint();
    }
    function paint() {
      if (!U) return; const k = Math.round(M.charge * 50) / 50, w = o.s && o.s.mode === 'walk'; if (U.fist.hidden === w) U.fist.hidden = !w; if (o.s && U.power.dataset.going !== o.s.mode) U.power.dataset.going = o.s.mode;
      // A die; while one of them is going on, that one.
      const on = run.length ? run[run.length - 1].id : ''; if (U.on !== on) { U.on = on; U.power.innerHTML = icon(on ? P[on].d : DICE); }
      const key2 = k + on; if (U.shown === key2) return; U.shown = key2; const ready = M.charge >= COST; U.power.style.setProperty('--k', k); U.power.classList.toggle('ready', ready); U.power.setAttribute('aria-label', 'A random power' + (ready ? ', ready' : '') + '. Charge ' + Math.round(k * 100) + '%' + (on ? '. Now: ' + P[on].name : ''));
    }
    function key(e) {
      if (o.busy) return false;
      if (e.code === 'KeyF' && o.s.mode === 'walk') { punch(); return true; } if (e.code === 'KeyC') { cast(); return true; } return false;
    }
    return M;
  }
  return { create, POWERS, COST, draw, combo, refill, hold, HOLD, BLOW, KICK, LINK, MESH, fist, turned };
});
