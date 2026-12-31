/* PIGEON CITY — WHAT IS IN ONE'S POCKETS (4.7): eight things nobody asked for, in a pocket on the left of the screen (N).
 *   1 a paper aeroplane   thrown where one looks; it glides, stalls, turns as it was folded, and lands on the street, a roof or somebody
 *   2 a rocket            a firework: a peony, a ring, a willow, and now and then one in the shape of a pigeon; five in a row is a display
 *   3 busking             a tune that plays itself, and a string to hit on the beat (H): who passes stops, then dances, and pays
 *   4 a wave  5 a dance   whoever is near answers, or joins in
 *   6 a camera            a postcard of what one sees, with a stamp, a caption and four ways of printing it; six are kept
 *   7 the Evening Coo     the city's paper, whose front page is what one has just done
 *   8 nine cats in hats   hidden about the city, heard before they are seen; found ones are kept on a shelf
 * What the city does with them is its own (the people of cityactivity.js, play.js's notes and points, cityphysics.js's walls).
 *   const X = PigeonExtras.create(o)   o: what play.js lends it (see there) · X.attach(d) · X.tick(dt, me) · X.key(e) → taken · X.marks(put) · X.tip(mode) · X.reset()
 *   Pure, tested in test/extras.test.js: throwPlane, fly, verdict · shell, burst, display · tune, beat, judge, crowd · reply · caption, FILTERS, album ·
 *   topic, edition · CATS, hide, hint */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('../../cityworks.js') : root.OzoneCityWorks, node ? require('../../buildings.js') : root.OzoneBuildings, node ? require('../../beastmodels.js') : root.OzoneBeastModels, node ? require('./shapes.js') : root.PigeonShapes); if (node) module.exports = api; else root.PigeonExtras = api; })(typeof self === 'object' ? self : this, function (root, WK, BK, BM, SH) {
  'use strict';
  const TAU = Math.PI * 2, K = BK.SKIN, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k) => k * k * (3 - 2 * k), five = (n) => Math.max(5, Math.round(n / 5) * 5);
  /** Its own chance, from a number or three: nothing here draws from the city's. */
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 91.7 + b * 277.3 + c * 53.9 + 4.7) * 43758.5453; return x - Math.floor(x); };
  const of = (L, u) => L[Math.min(L.length - 1, Math.floor(clamp(u, 0, .999999) * L.length))];
  const KEYS = { pocket: 'KeyN', again: 'KeyH' };
  const TOOLS = [
    { id: 'plane', name: 'Aeroplane', say: 'Paper. Thrown where you look.', d: 'M3 11l18-7-7 17-3-7zM11 14l10-10' },
    { id: 'rocket', name: 'Rocket', say: 'A firework. Stand back, or do not.', d: 'M12 2c3 3 4 6 4 9l-2 4h-4l-2-4c0-3 1-6 4-9zM8 13l-3 4 4-1M16 13l3 4-4-1M12 17v5M10 20l2 2 2-2' },
    { id: 'busk', name: 'Busk', say: 'A tune, a hat, and whoever stops.', d: 'M9 18a3 3 0 1 1-2-2.800V5l11-2.500v11.500a3 3 0 1 1-2-2.800V6.500L9 8z' },
    { id: 'wave', name: 'Wave', say: 'At whoever is there.', d: 'M8 13V6a1.500 1.500 0 0 1 3 0v5M11 10V4.500a1.500 1.500 0 0 1 3 0V10M14 10V6a1.500 1.500 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4.500-1.500-6-4l-2-3.500c-.700-1.400 1-2.500 2-1.300L8 15M19 4c1 1 1.500 2 1.500 3.500M3.500 6c0-1.500.500-2.500 1.500-3.500' },
    { id: 'dance', name: 'Dance', say: 'It may spread.', d: 'M12 5.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 5l4 3.500h4L19 6M10 8.500v6l-3 7M14 8.500v6l3.500 3-1.500 4' },
    { id: 'camera', name: 'Camera', say: 'A postcard of what you see.', d: 'M4 7h3.500l1.500-2.500h6L16.500 7H20a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 20 19H4a1.500 1.500 0 0 1-1.500-1.500v-9A1.500 1.500 0 0 1 4 7zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z' },
    { id: 'paper', name: 'The paper', say: 'The Evening Coo. You may be in it.', d: 'M4 4h13v16H6a2 2 0 0 1-2-2zM17 9h3v9a2 2 0 0 1-2 2M7 8h7M7 11.500h7M7 15h4' },
    { id: 'cats', name: 'Cats', say: 'Nine of them, in hats, somewhere.', d: 'M5 20v-7L3.500 5 8 8.500c1.200-.600 2.500-1 4-1s2.800.400 4 1L20.500 5 19 13v7zM9.500 13v.100M14.500 13v.100M10.500 16.500l1.500 1 1.500-1' },
  ];

  /* ------------------------------------------------------------------------------------------------ 1. a paper aeroplane */
  /** How one flies: the speed it glides at (m/s), how far it goes for each metre it comes down, and what pulls it down. */
  const PLANE = { V0: 5.6, LD: 6.5, G: 9.81, MOST: 2.4, LONG: 40 };
  /** One, as it leaves the hand: from the eye, the way one looks, as hard as one throws. u: how it was folded, which is how it turns. */
  function throwPlane({ x, y, z, yaw, pitch = 0, speed = 9.5, u = .5 }) { const cp = Math.cos(pitch); return { x, y, z, vx: Math.sin(yaw) * cp * speed, vy: Math.sin(pitch) * speed, vz: -Math.cos(yaw) * cp * speed, bank: (u - .5) * .55, t: 0, from: [x, z], far: 0, state: 'air', yaw, tip: -pitch, roll: 0 }; }
  /** A moment of its flight. env: ground(x, z) → the height of the ground; wall(x, z) → how high what is built there stands over it, or 0.
   *  Lift goes with the square of its speed, and so does what holds it back: thrown hard it climbs, stalls, and comes down in long waves.
   *  state: 'air', then 'down' (on the ground), 'roof' (on one) or 'wall' (against one, and it drops). */
  function fly(p, dt, env) {
    if (p.state !== 'air') return p; const { V0, LD, G, MOST } = PLANE;
    for (let left = dt; left > 1e-6; left -= 1 / 90) {
      const h = Math.min(left, 1 / 90), V = Math.hypot(p.vx, p.vy, p.vz) || 1e-3, fx = p.vx / V, fy = p.vy / V, fz = p.vz / V, k = (V / V0) ** 2, L = Math.min(MOST, k) * G, D = k * G / LD;
      let ux = -fy * fx, uy = 1 - fy * fy, uz = -fy * fz; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      p.vx += (L * ux - D * fx) * h; p.vy += (-G + L * uy - D * fy) * h; p.vz += (L * uz - D * fz) * h;
      { const w = p.bank * G / Math.max(V, 3) * .32 * h, c = Math.cos(w), s = Math.sin(w), vx = p.vx * c - p.vz * s, vz = p.vx * s + p.vz * c; p.vx = vx; p.vz = vz; }
      const nx = p.x + p.vx * h, ny = p.y + p.vy * h, nz = p.z + p.vz * h, gy = env.ground(nx, nz), up = env.wall ? env.wall(nx, nz) : 0; p.t += h;
      if (up > 0 && ny < gy + up - .25 && !(env.wall(p.x, p.z) > 0)) { p.state = 'wall'; p.floor = env.ground(p.x, p.z) + .04; break; }
      p.x = nx; p.y = ny; p.z = nz; if (up > 0 && ny <= gy + up + .04) { p.y = gy + up + .04; p.state = 'roof'; break; } if (ny <= gy + .04) { p.y = gy + .04; p.state = 'down'; break; } if (p.t > PLANE.LONG) { p.state = 'down'; break; }
    }
    p.far = Math.hypot(p.x - p.from[0], p.z - p.from[1]); p.yaw = Math.atan2(p.vx, -p.vz); p.tip = -Math.atan2(p.vy, Math.hypot(p.vx, p.vz)); p.roll = p.bank; if (p.state !== 'air') p.tip = p.state === 'wall' ? 1.2 : .06; return p;
  }
  /** What is said of a flight: how it ended, how far, where, and whether it was the furthest yet. */
  function verdict(p, best = 0, street = '') {
    const m = Math.round(p.far), on = street ? ' on ' + street : ''; if (p.state === 'roof') return m + ' m, and onto a roof. It lives there now.'; if (p.state === 'wall') return 'It has met a wall, ' + m + ' m away. The wall is unmoved.'; if (p.hit) return m + ' m, and into somebody. They will keep it.';
    if (p.far > best && p.far >= 10) return m + ' m' + on + '. The furthest yet.' + (m >= 60 ? ' Aviation has noticed.' : ''); return m < 4 ? m + ' m. That was more of a drop.' : m + ' m' + on + of(['. It is somebody else’s problem now.', '. Nobody saw.', '. A pigeon looked up.', '. Adequate.'], hash(m, p.t));
  }
  /** A dart of folded paper, a third of a metre long, its nose toward +z. */
  const dart = () => { const M = WK.maker(), W = [.96, .96, .93], S = [.8, .82, .84], F = (P, c) => { for (const o of [1, -1]) M.face(P, c, K.paint, [0, 0, 1], [0, o, 0]); }; M.at(0, 0, 0, 0);
    for (const e of [1, -1]) { F([[0, .012, .19], [e * .012, .012, -.15], [e * .115, .022, -.15]], W); for (const o of [1, -1]) M.face([[0, .012, .19], [e * .012, .012, -.15], [0, -.034, -.15]], S, K.paint, [0, 0, 1], [e * o, 0, 0]); } return M.mesh(); };

  /* ------------------------------------------------------------------------------------------------ 2. a rocket */
  const TINTS = [[1, .28, .2], [1, .78, .22], [.35, 1, .45], [.35, .7, 1], [.85, .45, 1], [1, .95, .85]], SHELLS = ['peony', 'ring', 'willow', 'peony', 'ring', 'pigeon'];
  /** What a rocket will be, from its chance: which shell, which colour, how high (m), how wide (m), how long it burns (s). */
  function shell(u) { const kind = of(SHELLS, u), v = hash(u * 977, 3); return { kind, tint: kind === 'willow' ? 1 : Math.floor(hash(u * 977, 5) * TINTS.length), h: 34 + 22 * v, r: kind === 'willow' ? 15 : kind === 'pigeon' ? 14 : 11 + 6 * hash(u * 977, 7), s: kind === 'willow' ? 2.6 : 1.9 }; }
  /** Where the sparks of one go, from its middle: unit directions (a pigeon's are a drawing, in the plane that faces +z, and not all as far out). */
  function burst(kind, n = 64) {
    const P = [];
    if (kind === 'ring') { for (let i = 0; i < n; i++) { const a = i / n * TAU; P.push([Math.cos(a), .34 * Math.sin(a), Math.sin(a) * .94].map((v, j, q) => v / Math.hypot(...q))); } return P; }
    if (kind === 'pigeon') { // a bird that looks to the right: its body, head, beak, tail, feet and eye
      for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; P.push([.56 * Math.cos(a) - .08, .34 * Math.sin(a) - .08 + .1 * Math.cos(a), 0]); } for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; P.push([.52 + .19 * Math.cos(a), .42 + .19 * Math.sin(a), 0]); }
      P.push([.76, .43, 0], [.86, .4, 0], [.76, .36, 0], [.56, .46, 0]); for (let i = 0; i < 5; i++) { const k = i / 4; P.push([-.66 - .3 * k, -.2 + .1 * k, 0], [-.66 - .3 * k, -.26 - .12 * k, 0]); } for (const x of [-.02, -.2]) for (let i = 0; i < 3; i++) P.push([x, -.46 - .12 * i, 0]); P.push([.06, -.72, 0], [-.12, -.72, 0]); return P;
    }
    for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * (kind === 'willow' ? 1.25 : 2), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996; P.push([r * Math.cos(a), y, r * Math.sin(a)]); } return P;
  }
  /** Whether the last so many were a display: five within twenty-five seconds. times: when each went up; → true once, as the fifth goes. */
  const display = (times, now) => times.filter((t) => now - t < 25).length === 5;
  const lamp = (k) => [k, 0, 0];
  /** The sparks of a shell as one mesh, one metre across until it is scaled: each a short streak that points away from the middle. */
  const sparks = (kind, tint) => { const M = WK.maker(), c = TINTS[tint], D = burst(kind, kind === 'willow' ? 44 : 64), dot = kind === 'pigeon', len = kind === 'willow' ? .5 : dot ? .05 : .2, w = dot ? .03 : .013; M.at(0, 0, 0, 0);
    for (const d of D) { const l = Math.hypot(...d) || 1, u = d.map((v) => v / l), a = Math.abs(u[1]) > .9 ? [1, 0, 0] : [0, 1, 0], s = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]], sl = Math.hypot(...s) || 1, e1 = s.map((v) => v / sl * w), e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]], p0 = u.map((v) => v * (l - len)), p1 = u.map((v) => v * l);
      for (const e of [e1, e2]) M.face([[p0[0] - e[0] * .3, p0[1] - e[1] * .3, p0[2] - e[2] * .3], [p0[0] + e[0] * .3, p0[1] + e[1] * .3, p0[2] + e[2] * .3], [p1[0] + e[0], p1[1] + e[1], p1[2] + e[2]], [p1[0] - e[0], p1[1] - e[1], p1[2] - e[2]]], c, K.lamp, lamp(2.6)); } return M.mesh(); };
  /** The rocket itself on its stick, and the light it goes up on. */
  const rocketMesh = () => { const M = WK.maker(); M.at(0, 0, 0, 0); M.box(-.008, .008, 0, .62, -.008, .008, [.62, .5, .34], K.wood); M.turned(.03, 0, [[.028, .36], [.028, .58], [0, .68]], 8, [.82, .16, .14], K.paint); M.turned(.03, 0, [[.03, .44], [.03, .48]], 8, [.95, .85, .3], K.paint, [0, 0, 1], false); return M.mesh(); };
  const flameMesh = () => { const M = WK.maker(); M.at(0, 0, 0, 0); for (const [a, b] of [[1, 0], [0, 1]]) M.face([[-.05 * a, 0, -.05 * b], [.05 * a, 0, .05 * b], [.012 * a, -1, .012 * b], [-.012 * a, -1, -.012 * b]], [1, .8, .4], K.lamp, lamp(2.4)); return M.mesh(); };
  const OOH = ['Ooh.', 'Aah.', 'Ooooh.', 'On a weekday.', 'That one was good.', 'Whose are those?', 'Is that allowed?', 'Again.'];

  /* ------------------------------------------------------------------------------------------------ 3. busking */
  const SCALE = [0, 2, 4, 7, 9], CHORDS = [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]];
  /** A tune of four bars of four, out of five notes, from a number: what is played at each beat (midi, or null for a rest), and which chord a bar sits on. */
  function tune(seed) { const bpm = 88 + Math.floor(hash(seed, 1) * 5) * 6, notes = []; let at = 2 + Math.floor(hash(seed, 2) * 3);
    for (let i = 0; i < 16; i++) { const u = hash(seed, i, 9), rest = i % 4 === 3 && u < .4; at = clamp(at + (u < .3 ? -1 : u < .62 ? 1 : u < .8 ? 2 : u < .9 ? -2 : 0), 0, 9); if (i === 15) at = 5; notes.push(rest ? null : 62 + SCALE[at % 5] + 12 * Math.floor(at / 5)); } return { bpm, notes, chords: [0, 1, 2, 3].map((b) => CHORDS[b === 3 ? 3 : Math.floor(hash(seed, b, 4) * 3)]) }; }
  /** Where a moment falls: which beat is nearest, and how far off it one is (s; before it: negative). */
  const beat = (t, bpm) => { const b = 60 / bpm, n = Math.round(t / b); return { n, off: t - n * b, len: b }; };
  /** A string hit so far off the beat: 'good', 'ok' or 'miss'; and what each does to the groove (0–10). */
  const judge = (off) => (Math.abs(off) < .1 ? 'good' : Math.abs(off) < .19 ? 'ok' : 'miss'), GROOVE = { good: 1, ok: .35, miss: -1.3 };
  /** Who a groove holds: how many stop, and how many of those dance. */
  const crowd = (groove) => ({ stand: clamp(1 + Math.floor(groove * 1.1), 1, 10), dance: groove >= 4 ? clamp(Math.floor((groove - 3) * 1.3), 1, 10) : 0 });
  /** What is in the hat at the end. */
  const takings = (n) => (n <= 0 ? 'Nothing in the hat. The hat was the nicest thing there.' : n < 4 ? n + (n === 1 ? ' coin' : ' coins') + ' and a button.' : n < 12 ? n + ' coins, a button and a parking token.' : n + ' coins. Somebody has also left a sandwich.');
  const HECKLE = ['Do you know any others?', 'My nephew plays.', 'More cowbell.', 'Lovely.', 'Is it meant to go like that?', 'That one is mine.', 'Louder.', 'I was at the first one.'];
  const hatMesh = () => { const M = WK.maker(), c = [.2, .17, .15]; M.at(0, 0, 0, 0); M.turned(0, 0, [[.17, .015], [.17, .03], [.1, .03], [.085, .13], [.07, .13]], 14, c, K.paint); M.turned(0, 0, [[.07, .04], [0, .04]], 10, [.86, .7, .25], K.steel, [0, .8, 1]); return M.mesh(); };

  /* ------------------------------------------------------------------------------------------------ 4, 5. a wave and a dance */
  const REPLIES = {
    wave: ['Morning.', 'Do I know you?', 'Hello, yes.', 'You too.', 'Not today, thank you.', '…hello?', 'Oh, it is you.', 'Wave received.'],
    night: ['It is late for that.', 'Evening.', 'Go home.', 'Hello, whoever that is.'],
    dance: ['Oh no. Oh, all right.', 'I know this one.', 'Mind my knee.', 'Not in these shoes. Fine.', 'Is this the thing now?'],
    no: ['I am fine here.', 'I will watch.', 'Absolutely not.'],
  };
  /** What somebody says back. kind: 'wave' or 'dance'; u: their chance; night: after dark; joins: whether they dance too. */
  function reply(kind, u, { night = false } = {}) { if (kind === 'dance') { const joins = u < .62; return { joins, text: of(joins ? REPLIES.dance : REPLIES.no, hash(u * 631, 2)) }; } return { joins: false, text: of(night && u > .5 ? REPLIES.night : REPLIES.wave, hash(u * 631, 1)) }; }

  /* ------------------------------------------------------------------------------------------------ 6. a camera */
  /** Four ways of printing a picture: what becomes of one dot of it (0–255 each). */
  const FILTERS = [
    { id: 'plain', name: 'As it was', f: (r, g, b) => [r, g, b] },
    { id: 'sepia', name: 'Sepia', f: (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return [Math.min(255, l * 1.12 + 22), l * .95 + 10, l * .72]; } },
    { id: 'noir', name: 'Noir', f: (r, g, b) => { const l = .3 * r + .59 * g + .11 * b, v = clamp((l - 128) * 1.45 + 120, 0, 255); return [v, v, v]; } },
    { id: 'seventy', name: '1974', f: (r, g, b) => [Math.min(255, r * .92 + 38), Math.min(255, g * .84 + 30), b * .68 + 34] },
    { id: 'pigeon', name: 'As a pigeon sees it', f: (r, g, b) => [Math.min(255, r * .7 + b * .45), g * .78, Math.min(255, b * 1.1 + r * .3 + 18)] },
  ];
  const GREET = ['Greetings from', 'Wish you were in', 'Still in', 'All well in', 'Weather fine in', 'Send money to'], TAIL = ['Wish you were here. Somebody should be.', 'The pigeons send their regards.', 'Having a time.', 'It is exactly like the picture.', 'Nothing is my fault.', 'Back when I am back.', 'They do not sell stamps, so this is drawn on.'];
  /** What is written under a postcard. q: the district, the street, the hour, how one goes. */
  function caption(q, u) { const where = q.district || 'Pigeon City', dark = q.hour < 6 || q.hour >= 19.5; return { head: of(GREET, u) + ' ' + where, line: (q.street ? (q.mode === 'drive' ? 'Driving along ' : q.mode === 'fly' ? 'Somewhere over ' : 'On ') + q.street + (dark ? ', after dark. ' : '. ') : '') + of(TAIL, hash(u * 419, 3)) }; }
  /** The album with one more in it: the newest first, and no more than `most` kept. */
  const album = (list, card, most = 6) => [card, ...list.filter((c) => c.id !== card.id)].slice(0, most);

  /* ------------------------------------------------------------------------------------------------ 7. the Evening Coo */
  const BEASTS = /^(Goat|Capybara|Platypus|Axolotl|Dog|Cat|Raccoon|Goose|Skunk|Moose|Llama|Penguin|Tortoise)\b/, TOPICS = [[/^Pedestrian/, 'ped'], [/^(Traffic|Parked car|Wreck)/, 'car'], [/^(Bus|Tram)\b/, 'transit'], [/^Lamp post/, 'lamp'], [/^Tree/, 'tree'], [/^(Through the guardrail|Off the freeway)/, 'rail'], [BEASTS, 'beast'], [/^(Bear|Rat person|Grinning man|Lagoon creature|Tall stranger|Sasquatch|Somebody odd)/, 'oddhit'], [/^Run over/, 'runover'], [/^A paper cut/, 'cut'], [/^Onto a roof/, 'plane'], [/^(Said hello|Small talk|Flattery|Occupation|Local knowledge|Directions|Rumour|The rest of it|Kindness)$/, 'met'], [/^Petted$/, 'stroked'], [/^First contact/, 'odd'], [/^New species/, 'species'], [/^Met /, 'met'], [/^Offended/, 'rude'], [/^Went through/, 'portal'], [/^Won a fight/, 'fight'], [/^(A warden|One of the Order|Slipped the wardens)/, 'law'], [/(^Lap$|lap$|^Beat )/, 'race'], [/comes along$/, 'pet'], [/^Busking/, 'busk'], [/^A paper aeroplane/, 'plane'], [/^(Fireworks|A fireworks display)/, 'fire'], [/^A cat in a hat/, 'cat'], [/^All nine cats/, 'cats'], [/^A postcard/, 'card'], [/^Started a dance/, 'dance'], [/^Ending:/, 'ending']];
  /** What kind of news a thing that paid is: by what it was called (score.js labels, and the game's own). */
  function topic(e) { for (const [re, k] of TOPICS) if (re.test(e.label)) return k; if (e.side === 'mayhem') return 'prop'; if (e.side === 'lore') return 'lore'; return e.points === 10 ? 'street' : 'misc'; }
  const WEIGH = { ending: 99, cats: 30, fight: 9, rail: 9, transit: 8, odd: 8, fire: 7, law: 7, busk: 6, dance: 6, runover: 6, portal: 6, oddhit: 5, beast: 5, species: 5, race: 5, pet: 5, cat: 5, plane: 4, cut: 4, stroked: 2, car: 3, ped: 3, lamp: 2.5, tree: 2.5, prop: 2, lore: 4, card: 2, met: 1.5, rude: 3, street: 1, misc: 1 };
  const plural = (n, one, many) => (n === 1 ? one : n + ' ' + many);
  /** A headline and what is under it, for each kind: n of them, the last of them (its label), and what is known (f). */
  const STORY = {
    ped: (n, e, f) => [n > 5 ? n + ' PEDESTRIANS DESCRIBE “A PERSON, GOING THE OTHER WAY, QUICKLY”' : n > 1 ? n + ' KNOCKED DOWN; ALL RECALL THE SAME ELBOW' : 'RESIDENT SITS DOWN SUDDENLY IN STREET, BLAMES STRANGER', 'Witnesses near ' + f.street + ' agree on very little except the direction. “I was walking,” said one, “and then I was not.” The Coo understands nobody was late for anything that mattered.'],
    car: (n, e, f) => [n > 3 ? plural(n, 'CAR', 'CARS') + ' REARRANGED; OWNERS “WILL NEED A MOMENT”' : 'PARKING ON ' + f.street.toUpperCase() + ' NOW “MORE OF AN OPINION”', 'A spokesman for the insurers of ' + f.district + ' asked to be left alone. The vehicles are expected to make a full recovery as scrap.'],
    transit: (n) => [(n > 1 ? n + ' SERVICES' : 'THE NUMBER 9') + ' DELAYED BY “AN INDIVIDUAL”', 'Passengers were asked to remain calm and did, on the grounds that it was still quicker than usual. The timetable has been amended to read “eventually”.'],
    lamp: (n, e, f) => [plural(n, 'LAMP POST', 'LAMP POSTS') + ' DOWN IN ' + f.district.toUpperCase() + '; DARK “A MATTER OF TIME ANYWAY”', 'The council reminds residents that street lighting is a privilege, and that the posts were only ever resting on the pavement out of habit.'],
    tree: (n) => [plural(n, 'TREE', 'TREES') + ' FELLED WITHOUT PAPERWORK', 'The parks department says the correct form is green, in triplicate, and was not filled in. The trees have declined to comment.'],
    prop: (n, e) => ['STREET FURNITURE ' + (n > 4 ? 'IN OPEN RETREAT' : 'MOVED WITHOUT PERMISSION'), 'Among the displaced: ' + e.label.replace(/ and \d+ more$/, '').toLowerCase() + (n > 1 ? ', and ' + plural(n - 1, 'one other object', 'other objects') + ' of civic importance' : '') + '. It is not known where they thought they were going.'],
    rail: () => ['VEHICLE LEAVES THE ORBITAL “BY THE SCENIC ROUTE”', 'Engineers confirm the guardrail did everything that was asked of it and then one thing that was not. The view on the way down is said to be excellent.'],
    beast: (n, e) => [e.label.split(' ')[0].toUpperCase() + ' “SURPRISED, THEN LIVID”', 'The animal, which had been minding its own business' + (n > 1 ? ' along with ' + plural(n - 1, 'one colleague', 'colleagues') : '') + ', is understood to be considering its options. Animals in this city have long memories and no fixed address.'],
    oddhit: (n, e) => ['“' + e.label.split(' and ')[0].toUpperCase() + '” STRUCK; CITY HOLDS ITS BREATH', 'Nobody who has done this before is available to say how it went afterwards.'],
    runover: (n) => ['LOCAL PERSON RUN OVER' + (n > 1 ? ' ' + n + ' TIMES' : '') + ', “FINE, MOSTLY”', 'The driver did not stop, and in fairness neither did the person. Doctors describe the condition as “standing up again, somehow”.'],
    odd: (n, e) => ['FIRST CONTACT MADE WITH ' + e.label.replace(/^First contact: /, '').toUpperCase(), 'It was cordial. It is hoped that this is the beginning of a relationship in which nobody has to move house.'],
    species: (n, e) => ['NEW SPECIES RECORDED: ' + e.label.replace(/^New species: /, '').toUpperCase(), 'The discoverer is not a scientist, and the animal has been here for years, but the Coo is happy for both of them.'],
    met: (n, e, f) => [n > 3 ? 'STRANGER GREETS ' + n + ' PEOPLE; MOTIVE UNKNOWN' : 'STRANGER MAKES CONVERSATION IN ' + f.district.toUpperCase(), '“They just came up and asked how I was,” said one resident. “I told them. It took a while.”'],
    rude: () => ['RESIDENT OFFENDED; STATEMENT EXPECTED', 'The statement is expected to be long.'],
    portal: () => ['PERSON ENTERS HOLE IN AIR, LEAVES BY ANOTHER', 'The Department of Roads wishes it known that this is not a recognised route and that the usual tolls apply.'],
    fight: (n, e) => ['FIGHT ' + (n > 1 ? 'NIGHT: ' + n + ' BOUTS, ONE WINNER' : 'WON') + '; LOSER “WAS ONLY ASKING”', e.label.replace(/^Won a fight with /, '') + ' is recovering at home and would like it known that the sun was in their eyes.'],
    law: (n) => ['WARDENS “LOOKING INTO IT”' + (n > 2 ? ' FROM THE GROUND' : ''), 'A spokesman for those who keep order said that order had been kept, in the sense that somebody still has it.'],
    race: () => ['LAP TIMES FALL AT THE RACEWAY NOBODY KNOWS ABOUT', 'The Coo has agreed not to say where it is.'],
    pet: (n, e) => ['ANIMAL ADOPTS PERSON', e.label.replace(/ comes along$/, '') + ' was seen leaving with a new owner, or possibly the other way round. References were not taken up.'],
    busk: (n, e, f) => ['STREET MUSICIAN DRAWS A CROWD ON ' + f.street.toUpperCase(), 'Critics were divided between those who danced and those who had somewhere to be. The takings (' + e.label.replace(/^Busking: /, '') + ') have been declared to nobody.'],
    dance: (n, e, f) => ['DANCING BREAKS OUT IN ' + f.district.toUpperCase() + '; NO ARRESTS', 'It began with one person and no music. By the time it was noticed it could not be stopped by ordinary means.'],
    plane: (n, e) => (/^A paper aeroplane: /.test(e.label) ? ['PAPER AIRCRAFT SETS CITY RECORD: ' + e.label.replace(/^A paper aeroplane: /, '').toUpperCase(), 'The aviation authority has asked for the flight plan. There was none. There was a sheet of A4 and a good arm.'] : ['PAPER AIRCRAFT LANDS ON ROOF; ROOF UNAVAILABLE FOR COMMENT', 'It is the ' + (n > 1 ? 'latest of ' + n : 'first') + ' this edition. Residents below are advised that it is very light.']),
    cut: (n) => [plural(n, 'PEDESTRIAN', 'PEDESTRIANS') + ' STRUCK BY STATIONERY', 'The injuries are described as “a paper cut, and the principle of the thing”.'],
    stroked: () => ['ANIMAL PETTED; ANIMAL “ALLOWED IT”', 'No further favours are expected.'],
    fire: () => ['UNSCHEDULED FIREWORKS OVER THE CITY', 'The council notes that no display was booked, that it was rather good, and that these two facts will be dealt with separately.'],
    cat: (n, e) => [(n > 1 ? n + ' CATS IN HATS' : 'CAT IN HAT') + ' LOCATED', e.label.replace(/^A cat in a hat: /, '') + ' has been found, hat intact, and wishes to make no statement. ' + 'Others remain at large (see Lost).'],
    cats: () => ['ALL NINE CATS ACCOUNTED FOR', 'The hats were theirs all along. The Coo withdraws its earlier remarks about the hats.'],
    card: () => ['TOURIST TAKES PHOTOGRAPH OF PERFECTLY ORDINARY STREET', 'The street has asked for a copy.'],
    lore: (n, e) => ['OLD THING FOUND OUT IN THE COUNTRY: ' + e.label.toUpperCase(), 'It had been there the whole time. Experts say this is typical of old things.'],
    street: (n, e) => [n > 4 ? n + ' STREETS WALKED BY ONE PERSON, ON PURPOSE' : e.label.toUpperCase() + ' WALKED FROM ONE END', 'Asked why, the walker said they wanted to see where it went. It went where it has always gone.'],
    ending: (n, e) => [e.label.replace(/^Ending: /, '').toUpperCase(), 'The Coo was there. The Coo is always there. More on every page.'],
    misc: (n, e) => [e.label.toUpperCase(), 'Details are few, and those there are do not help.'],
  };
  const CORRECT = ['Yesterday’s paper said it was Tuesday. This was true at the time.', 'The pigeon pictured on page 4 was a different pigeon.', 'The Coo regrets calling the Orbital “a road”. It is a state of mind.', 'A recipe on page 9 omitted the bread. It was a recipe for bread.', 'The goose was misquoted. The goose said considerably more.'];
  const ADS = ['FOR SALE: ladder, used once. Enquire at the hospital.', 'WANTED: the person who took my bench. I was on it.', 'LESSONS in the concertina. Soundproof room preferred. Yours.', 'FOUND: one left shoe that is now a right shoe.', 'CRUMBS bought and sold. No questions.', 'TO LET: half a pipe. The other half is spoken for.'];
  const sky = (hour) => (hour < 5 ? 'Dark, with more dark towards morning.' : hour < 9 ? 'Early. Bright later, if you wait.' : hour < 17 ? 'Daylight, generally from above.' : hour < 19.5 ? 'Low sun. Long shadows, some of them yours.' : 'Night. Lamps where there are still lamps.');
  /** The front page. events: what has paid since the last one ({ side, label, points }); f: { street, district, hour, rank, total, no, lost: [what is said of each cat still out] }.
   *  → { name, no, motto, weather, lead: [headline, words], more: [[headline, words] …], lost: [...], fix, ad } */
  function edition(events, f, u = .5) {
    const facts = { street: 'the high street', district: 'the city', hour: 12, rank: 'Just Visiting', total: 0, no: 1, lost: [], ...f, street0: f && f.street }; if (!facts.street) facts.street = 'the high street'; if (!facts.district) facts.district = 'the city';
    const by = new Map(); for (const e of events) { const k = topic(e), q = by.get(k) || { k, n: 0, points: 0, last: e }; q.n += k === 'ped' || k === 'car' || k === 'prop' || k === 'lamp' || k === 'tree' ? 1 + (+(/ and (\d+) more$/.exec(e.label) || [0, 0])[1]) : 1; q.points += e.points || 0; q.last = e; by.set(k, q); }
    const L = [...by.values()].sort((a, b) => (WEIGH[b.k] || 1) * Math.sqrt(b.n) - (WEIGH[a.k] || 1) * Math.sqrt(a.n)), tell = (q) => STORY[q.k](q.n, q.last, facts);
    const quiet = ['NOTHING HAPPENED', 'The Coo went to press with no news at all, and regrets the inconvenience. A person described as “' + facts.rank + '” was seen in ' + facts.district + ' doing nothing that could be printed.'];
    return { name: 'The Evening Coo', no: facts.no, motto: 'Pigeon City’s only newspaper, and it knows it', weather: sky(facts.hour), lead: L.length ? tell(L[0]) : quiet, more: L.slice(1, 4).map(tell), who: 'The person concerned is known to the Coo as “' + facts.rank + '”' + (facts.total ? ', with ' + facts.total + ' points to their name.' : '.'), lost: facts.lost.slice(0, 3), fix: of(CORRECT, hash(u * 53, facts.no)), ad: of(ADS, hash(u * 71, facts.no, 2)) };
  }

  /* ------------------------------------------------------------------------------------------------ 8. nine cats in hats */
  const CATS = [
    { id: 'gregory', name: 'Gregory', hat: [.8, .15, .15], say: 'Has been sitting here since before the street was. Would like the street to know.' },
    { id: 'mavis', name: 'Mavis', hat: [.2, .5, .85], say: 'Accepts one stroke, counts it, and files it.' },
    { id: 'thebaron', name: 'The Baron', hat: [.12, .12, .14], say: 'Holds several titles, none of them recognised by the dog.' },
    { id: 'pudding', name: 'Pudding', hat: [.95, .8, .3], say: 'Is not hiding. Is being discreet, at volume.' },
    { id: 'clerk', name: 'The Clerk', hat: [.3, .6, .3], say: 'Has read your file. Has knocked it off the desk.' },
    { id: 'mrsnine', name: 'Mrs Nine', hat: [.75, .4, .8], say: 'On her eighth, by her own account. Not in a hurry.' },
    { id: 'biscuit', name: 'Biscuit', hat: [.9, .5, .2], say: 'Stole the hat. Has no regrets and one hat.' },
    { id: 'inspector', name: 'The Inspector', hat: [.55, .45, .3], say: 'Has been watching you the whole time, and has notes.' },
    { id: 'small', name: 'Small', hat: [.95, .95, .95], say: 'Is small. That is the whole of it. The hat is also small.' },
  ];
  /** Where they are, in a city: place(i, k) → a spot for the i-th, at its k-th try ({ x, z } or null: not there); each is kept clear of the others.
   *  → [{ ...cat, x, z, u }] (fewer than nine only if the city has no room). */
  function hide(seed, place, apart = 90) { const out = []; CATS.forEach((c, i) => { for (let k = 0; k < 24; k++) { const p = place(i, k, hash(seed, i * 31 + k, 1), hash(seed, i * 31 + k, 2)); if (!p || out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < apart)) continue; out.push({ ...c, x: p.x, z: p.z, yaw: p.yaw || 0, u: hash(seed, i, 7) }); break; } }); return out; }
  /** What the paper says of one still out. */
  const hint = (c, street, district) => 'LOST: ' + c.name + ', a cat, in a hat. Last heard ' + (street ? 'near ' + street : 'somewhere') + (district ? ' (' + district + ')' : '') + '. Answers to nothing.';
  /** A cat with its hat on: beastmodels.js's cat and a cone with a bobble. */
  const catMesh = (c) => { const F = BM.frames('cat', c.u), B = F.stand, M = WK.maker(), S0 = WK.STRIDE; let zf = 0, hx = 0, hy = 0; for (let i = 0; i < B.verts.length; i += S0) zf = Math.max(zf, B.verts[i + 2]); for (let i = 0; i < B.verts.length; i += S0) if (B.verts[i + 2] > zf * .55 && B.verts[i + 1] > hy) { hy = B.verts[i + 1]; hx = B.verts[i + 2]; } /* between the ears: the highest of it, toward the front */ M.at(0, 0, 0, 0); M.turned(0, 0, [[.085, 0], [.085, .012], [.05, .012], [0, .15]], 10, c.hat, K.paint); M.turned(0, 0, [[.022, .14], [.022, .175], [0, .185]], 6, [.97, .95, .8], K.paint);
    const H = M.mesh(), S = WK.STRIDE, V = new Float32Array(B.verts.length + H.verts.length), I = new Uint32Array(B.indices.length + H.indices.length), o = B.verts.length / S; V.set(B.verts); for (let i = 0; i < H.verts.length; i += S) { V.set(H.verts.subarray(i, i + S), B.verts.length + i); V[B.verts.length + i + 1] += hy - .03; V[B.verts.length + i + 2] += hx; } I.set(B.indices); for (let i = 0; i < H.indices.length; i++) I[B.indices.length + i] = H.indices[i] + o; return { verts: V, indices: I }; };

  /* ================================================================================================ in the city */
  let NOW = null;
  function create(o) {
    const { movers, rnd, el, S } = o, doc = root.document, add = (m) => { movers.push(m); return m; }, drop = (m) => { const i = movers.indexOf(m); if (i >= 0) movers.splice(i, 1); }, icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
    const X = { tick, attach, key, marks, tip, reset, use, get state() { return kept; }, get busking() { return busk; }, get s() { return o.s; }, get held() { return held.size; }, planes: [], rockets: [], get cats() { return cats; }, get paper() { return page(false); }, events: [] };
    let U = null, d = null, clock = 0, last = '', open = false, slow = 0;
    const seedKey = 'x' + (o.seed || 0), all = o.keep ? o.keep.get('extras', {}) : {}, kept = { found: [], best: 0, no: 0, ...(all[seedKey] || {}) }, store = () => { if (!o.keep) return; const A = o.keep.get('extras', {}); A[seedKey] = { ...kept, when: Date.now() }; const ks = Object.keys(A).sort((a, b) => (A[b].when || 0) - (A[a].when || 0)); for (const k of ks.slice(8)) delete A[k]; o.keep.set('extras', A); };
    const look = () => o.s.yaw + (o.s.orbit || 0), where = () => { const q = o.near && o.near(o.s.x, o.s.z), dd = o.district && o.district(o.s.x, o.s.z); return { street: q && q.d < 60 ? q.name : '', district: dd ? dd.name : '' }; }, night = () => { const h = o.s && o.s.hour; return Number.isFinite(h) && (h < 6 || h >= 19.5); };
    const persons = (x, z, r) => { const L = o.render && o.render.life; return L && L.near ? L.near(x, z, r).filter((q) => q.kind === 'person' && Math.hypot(q.x - x, q.z - z) < r) : []; };

    /* ---- a little sound of its own: plucked strings, a pop, a click, a coin and a cat; quiet when the game is */
    const snd = (() => { let ac = null, out = null; const ctx = () => { const A = root.OzoneAudio; if (A && A.on && !A.on()) return null; const C = root.AudioContext || root.webkitAudioContext; if (!C) return null; try { if (!ac) { ac = new C(); out = ac.createGain(); out.gain.value = .5; out.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); } catch (e) { return null; } return ac; };
      const tone = (f, len, vol, type = 'triangle', to = 0, at = 0) => { const a = ctx(); if (!a) return; const t = a.currentTime + at, os = a.createOscillator(), g = a.createGain(); os.type = type; os.frequency.setValueAtTime(f, t); if (to) os.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + len); os.connect(g); g.connect(out); os.start(t); os.stop(t + len + .02); };
      const hiss = (len, vol, f0, f1, at = 0) => { const a = ctx(); if (!a) return; const t = a.currentTime + at, n = Math.floor(a.sampleRate * len), b = a.createBuffer(1, n, a.sampleRate), D = b.getChannelData(0); for (let i = 0; i < n; i++) D[i] = Math.random() * 2 - 1; const src = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(); src.buffer = b; fl.type = 'bandpass'; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); src.connect(fl); fl.connect(g); g.connect(out); src.start(t); };
      const hz = (m) => 440 * 2 ** ((m - 69) / 12);
      return { pluck: (m, vol = .2, at = 0) => { tone(hz(m), .7, vol, 'triangle', 0, at); tone(hz(m) * 2, .25, vol * .3, 'sine', 0, at); }, whoosh: () => hiss(1.5, .12, 500, 3200), pop: (far) => { hiss(.5, .5 / (1 + far / 60), 900, 120); tone(90, .4, .4 / (1 + far / 60), 'sine', 40); hiss(1.1, .12 / (1 + far / 60), 5000, 2500, .25); }, fizz: () => hiss(.8, .05, 4000, 6000), click: () => { hiss(.05, .3, 3000, 1500); hiss(.06, .25, 2000, 900, .09); }, coin: () => { tone(2100, .25, .1, 'sine'); tone(3150, .3, .08, 'sine', 0, .05); }, meow: (vol = .16) => { tone(520, .5, vol, 'sawtooth', 760); tone(760, .32, vol * .7, 'sawtooth', 430, .22); }, purr: () => tone(27, 1.4, .3, 'sawtooth'), paper: () => hiss(.18, .12, 2500, 5000), swish: () => hiss(.22, .1, 900, 2600) };
    })();

    /* ---- those who stop: somebody walking is held where they are, turned to something, and stands or dances (cityactivity.js reads `talk`) */
    const held = new Map();
    function hold(p, h, dance, till) { const t = held.get(p); if (p.stay || p.talk && p.talk !== t) return false; const q = t || {}; q.h = h; q.t = dance ? -.275 : -1; q.till = till; p.talk = q; held.set(p, q); return true; } // −2 − t is what they are drawn doing: −1 stood, −1.725 dancing
    function free1(p) { const t = held.get(p); if (t && p.talk === t) p.talk = null; held.delete(p); }
    function heldTick() { for (const [p, t] of held) if (t.till != null && clock > t.till || p.talk !== t) free1(p); }
    const facing = (q, x, z) => Math.atan2(z - q.z, x - q.x); // a heading as the street's people have it: from +x toward +z
    const says = (q, text) => o.bubble({ x: q.x, z: q.z, gy: q.y, tall: 2.25 }, text);

    /* ---- one's own arms, for those who look (mayhem.js hold): a throw, a wave, a dance, a strum */
    const arms = new Float32Array(28), MH = () => root.PigeonMayhem; let pose = null;
    function posed(dt) { const s = o.s; if (!pose || !MH() || s.mode !== 'walk') { if (s.fist === arms) s.fist = null; pose = null; return; } pose.t += dt; if (pose.t > pose.s) { pose = null; if (s.fist === arms) s.fist = null; return; } const w = .5 + .5 * Math.sin(pose.t * pose.w); if (s.fist && s.fist !== arms) return; MH().hold(arms, pose.a, pose.b, pose.once ? ease(clamp(pose.t / pose.s * 1.6, 0, 1)) : w, !pose.feet); s.fist = arms; }
    const strike = (a, b, s, w, once, feet) => { pose = { a, b, s, w, t: 0, once, feet }; };

    /* ---- 1. aeroplanes */
    const DART = { m: null }, env = { ground: (x, z) => o.y(x, z), wall: (x, z) => { const sf = o.surface, h = sf && sf.wallHit ? sf.wallHit(x, z, .12) : null; return h && h.building ? Math.max(.5, h.building.height || 3) : 0; } };
    function plane() {
      const s = o.s; if (s.mode === 'fly') { o.note('Not as a bird. Birds find them insulting.'); return false; } const a = look(), pitch = clamp((s.pitch || 0) + .2, -.7, .95), p = throwPlane({ x: s.x + Math.sin(a) * .5, y: s.y - .1, z: s.z - Math.cos(a) * .5, yaw: a, pitch, speed: 9.5 + Math.min(14, Math.abs(s.speed || 0)) * .8, u: rnd() });
      p.m = add({ mesh: DART.m || (DART.m = dart()), x: p.x, y: p.y, z: p.z, yaw: p.yaw, tip: p.tip, roll: 0, scale: 2.2, clean: true }); X.planes.push(p); while (X.planes.length > 6) drop(X.planes.shift().m); snd.swish(); strike('wind', 'swing', .5, 0, true, true); return true;
    }
    function planesTick(dt) {
      let air = null; for (const p of X.planes) {
        if (p.state === 'wall' && p.y > p.floor) { p.y = Math.max(p.floor, p.y - 3.2 * dt); p.m.y = p.y; p.m.roll += dt * 5; if (p.y <= p.floor) { p.m.tip = .06; p.m.roll = 0; } continue; } if (p.state !== 'air') continue; fly(p, dt, env); air = p;
        if (p.t > .25 && (p.peek = (p.peek || 0) + dt) > .12) { p.peek = 0; for (const q of persons(p.x, p.z, .7)) if (p.y - q.y > .2 && p.y - q.y < 1.95) { p.state = 'down'; p.hit = true; p.y = q.y + .04; says(q, of(['Oi.', 'Who threw that?', 'Is this yours?', 'Ow. Paper.'], rnd())); break; } }
        const m = p.m; m.x = p.x; m.y = p.y; m.z = p.z; m.yaw = p.yaw; m.tip = p.tip; m.roll = p.roll;
        if (p.state !== 'air') { const q = o.near && o.near(p.x, p.z), best = kept.best; o.note(verdict(p, best, q && q.d < 30 ? q.name : '')); snd.paper(); if (p.hit) o.pay(15, 'A paper cut', 'mayhem'); else if (p.state === 'roof') o.pay(40, 'Onto a roof', 'intel'); if (!p.hit && p.far > best && p.far >= 10) { kept.best = +p.far.toFixed(1); o.pay(Math.min(400, five(p.far * 3)), 'A paper aeroplane: ' + Math.round(p.far) + ' m', 'intel'); store(); } }
      } read(air ? 'Aeroplane · ' + Math.round(air.far) + ' m' + (kept.best ? ' · best ' + Math.round(kept.best) : '') : '');
    }

    /* ---- 2. rockets */
    const SP = new Map(), RK = { m: null, f: null }, went = []; let lit = -9, told = false;
    function rocket() {
      const s = o.s; if (s.mode !== 'walk') { o.note('On foot. A rocket wants a pavement and a person walking away from it.'); return false; } if (clock - lit < .7) return false; lit = clock; const a = look(); let x = s.x + Math.sin(a) * 3.2, z = s.z - Math.cos(a) * 3.2; if (!o.free(x, z, .3)) { x = s.x + Math.sin(a) * 1.1; z = s.z - Math.cos(a) * 1.1; }
      const y = o.y(x, z), sh = shell(rnd()), r = { x, y, z, t: 0, sh, lean: [(rnd() - .5) * .14, (rnd() - .5) * .14], state: 'fuse', m: add({ mesh: RK.m || (RK.m = rocketMesh()), x, y, z, yaw: rnd() * TAU, tip: 0, scale: 1.4, clean: true }), f: add({ mesh: RK.f || (RK.f = flameMesh()), x, y: -99, z, yaw: 0, scale: 1, hidden: true }) }; X.rockets.push(r); snd.fizz();
      if (!told && !night()) { told = true; o.note('It is light. They are better after dark, and so is everybody.'); } return true;
    }
    function rocketsTick(dt) {
      for (let i = X.rockets.length - 1; i >= 0; i--) { const r = X.rockets[i]; r.t += dt;
        if (r.state === 'fuse') { r.f.hidden = Math.sin(clock * 60) > 0; r.f.y = r.y + .5; r.f.scale = .25; if (r.t > .9) { r.state = 'rise'; r.t = 0; snd.whoosh(); } continue; }
        if (r.state === 'rise') { const T = 1.7, k = clamp(r.t / T, 0, 1), h = r.sh.h * (1 - (1 - k) ** 2.2); r.m.y = r.y + h; r.m.x = r.x + r.lean[0] * h; r.m.z = r.z + r.lean[1] * h; r.f.hidden = false; r.f.x = r.m.x; r.f.z = r.m.z; r.f.y = r.m.y + .3; r.f.scale = 2.6 * (1 - k * .6);
          if (k >= 1) { r.state = 'burst'; r.t = 0; drop(r.m); drop(r.f); const key2 = r.sh.kind + r.sh.tint; let mesh = SP.get(key2); if (!mesh) SP.set(key2, mesh = sparks(r.sh.kind, r.sh.tint)); const me = o.s; r.b = add({ mesh, x: r.m.x, y: r.m.y, z: r.m.z, yaw: r.sh.kind === 'pigeon' ? Math.atan2(me.x - r.m.x, -(me.z - r.m.z)) : rnd() * TAU, tip: r.sh.kind === 'ring' ? (rnd() - .5) : 0, scale: .1, clean: true }); r.top = r.m.y; boom(r); } continue; }
        const k = r.t / r.sh.s, b = r.b; b.scale = Math.max(.1, r.sh.r * (1 - Math.exp(-4.2 * r.t))); b.y = r.top - (r.sh.kind === 'willow' ? 2.6 : 1.1) * r.t * r.t; b.hidden = k > .62 && Math.sin(clock * 70 + i) > 1.6 - 2.4 * k; if (k >= 1) { drop(b); X.rockets.splice(i, 1); }
      }
    }
    function boom(r) {
      const s = o.s, far = Math.hypot(r.x - s.x, r.z - s.z, r.sh.h); snd.pop(far); went.push(clock); while (went.length > 12) went.shift(); let n = 0;
      for (const q of persons(r.x, r.z, 34)) { if (n < 2 && rnd() < .6) { says(q, of(OOH, rnd())); n++; } if (q.ref && q.ref.o && !q.ref.o.stay) hold(q.ref.o, facing(q, r.x, r.z), false, clock + 2.2 + rnd()); }
      if (r.sh.kind === 'pigeon') o.note('That one was a pigeon. They paid for it themselves.'); if (display(went, clock)) { o.pay(night() ? 200 : 120, 'A fireworks display', 'mayhem'); o.note(night() ? 'That makes a display. Nobody booked it. It was rather good.' : 'That makes a display, in broad daylight. Points for nerve.'); } else if (went.length === 1) o.pay(20, 'Fireworks', 'mayhem');
    }

    /* ---- 3. busking */
    let busk = null; const HAT = { m: null };
    function buskStart() {
      const s = o.s; if (s.mode !== 'walk') { o.note('On foot, and standing still. Nobody tips a moving car.'); return false; } if (o.inside) return false; const a = look(), x = s.x + Math.sin(a) * 1.5, z = s.z - Math.cos(a) * 1.5, T = tune(Math.floor(rnd() * 1e6));
      busk = { t: -60 / T.bpm * 2, T, groove: 0, coins: 0, last: -9, n: -1, at: [s.x, s.z], hat: add({ mesh: HAT.m || (HAT.m = hatMesh()), x, y: o.y(x, z) + .14, z, yaw: a, tip: Math.PI, scale: 1.25, clean: true }), who: 0, pig: false, best: 0, said: 0 }; U.busk.hidden = false; U.buskSay.textContent = 'Hit the string on the beat (H, or the button).'; paintBusk(); o.note('The hat is down. The tune plays itself; the string is yours.'); return true;
    }
    function strum() {
      if (!busk) return; const b = beat(busk.t, busk.T.bpm), j = busk.n === b.n ? 'miss' : judge(b.off), ch = busk.T.chords[Math.floor(((b.n % 16) + 16) % 16 / 4)]; busk.n = b.n; busk.last = busk.t; busk.groove = clamp(busk.groove + GROOVE[j], 0, 10); busk.best = Math.max(busk.best, busk.groove);
      ch.forEach((n, i) => snd.pluck(50 + n, j === 'miss' ? .07 : .16, i * .018)); if (j === 'miss') snd.pluck(51, .1); U.beat.dataset.j = j; clearTimeout(strum.t); strum.t = setTimeout(() => U && delete U.beat.dataset.j, 220); strike('beckon', 'beckon2', .4, 16, false, true); paintBusk();
    }
    function buskTick(dt) {
      const s = o.s, B = busk, len = 60 / B.T.bpm, n0 = Math.floor(B.t / len); B.t += dt; const n1 = Math.floor(B.t / len);
      if (s.mode !== 'walk' || Math.hypot(s.x - B.at[0], s.z - B.at[1]) > 1.6 || o.inside) { buskEnd(); return; }
      if (n1 !== n0) { if (n1 < 0) snd.pluck(86, .07); else { const m = B.T.notes[n1 % 16]; if (m != null) snd.pluck(m, .07 + .012 * B.groove); if (n1 % 4 === 0) snd.pluck(38 + B.T.chords[Math.floor(n1 % 16 / 4)][0], .12); } } // two beats in, then the tune, a bass note at the head of each bar
      if (B.t - B.last > len * 2.5) B.groove = Math.max(0, B.groove - .22 * dt); U.beat.style.setProperty('--k', ((((B.t / len) % 1) + 1) % 1).toFixed(3));
      if ((B.look = (B.look || 0) + dt) > .4) { B.look = 0; const C = crowd(B.groove), L = persons(s.x, s.z, 15).filter((q) => q.ref && q.ref.o && !q.ref.o.stay).sort((p, q) => Math.hypot(p.x - s.x, p.z - s.z) - Math.hypot(q.x - s.x, q.z - s.z)); let n = 0;
        for (const q of L) { if (n >= C.stand) break; if (hold(q.ref.o, facing(q, s.x, s.z), n < C.dance, clock + 1.2)) { n++; if (rnd() < .1 * (.4 + B.groove / 10)) { B.coins++; snd.coin(); if (clock > B.said) { B.said = clock + 5; says(q, of(HECKLE, rnd())); } } } }
        B.who = n; if (!B.pig && B.groove >= 5) { B.pig = true; o.land(B.hat.x, B.hat.z, 6, true); o.note('The pigeons have come. They have opinions about your tempo.'); } paintBusk(); }
    }
    function paintBusk() { if (!U || !busk) return; const g = Math.round(busk.groove), t = 'Groove ' + '●'.repeat(Math.ceil(g / 2)) + '○'.repeat(5 - Math.ceil(g / 2)) + ' · ' + busk.who + ' listening · ' + plural(busk.coins, '1 coin', 'coins').replace(/^0 coins$/, 'no coins yet'); if (U.buskT.textContent !== t) U.buskT.textContent = t; }
    function buskEnd() { if (!busk) return; const B = busk; busk = null; drop(B.hat); for (const p of [...held.keys()]) free1(p); if (U) U.busk.hidden = true; if (B.t > 3) { o.note(takings(B.coins)); if (B.coins > 0) o.pay(five(B.coins * 10 + B.best * 6), 'Busking: ' + plural(B.coins, '1 coin', 'coins'), 'intel'); } }

    /* ---- 4, 5. a wave and a dance */
    let helloed = -99, dancing = null;
    function wave() {
      const s = o.s; if (s.mode !== 'walk') { o.note(s.mode === 'drive' ? 'You wave from the car. Nobody can tell.' : 'You dip a wing. It is taken as a threat.'); return false; } strike('shake', 'shake2', 1.5, 11, false, true); const a = look(); let n = 0;
      for (const q of persons(s.x, s.z, 11).sort((p, q2) => Math.hypot(p.x - s.x, p.z - s.z) - Math.hypot(q2.x - s.x, q2.z - s.z))) { const dx = q.x - s.x, dz = q.z - s.z, l = Math.hypot(dx, dz) || 1; if ((dx * Math.sin(a) - dz * Math.cos(a)) / l < .15 || n >= 2) continue; n++; says(q, reply('wave', rnd(), { night: night() }).text); if (q.ref && q.ref.o) hold(q.ref.o, facing(q, s.x, s.z), false, clock + 2.2); }
      if (!n) o.note('You wave. Nobody is there. It was still polite.'); else if (clock - helloed > 25) { helloed = clock; o.pay(5, 'Said hello', 'intel'); } return true;
    }
    function dance() {
      const s = o.s; if (s.mode !== 'walk') { o.note('On foot. The car does not dance, and has been asked.'); return false; } if (dancing) { dancing.t = 0; return true; } dancing = { t: 0, at: [s.x, s.z], joined: 0, told: false, T: tune(Math.floor(rnd() * 1e6)), asked: new Set() }; strike('cheer', 'cheer2', 7, 9, false, false); return true;
    }
    function danceTick(dt) {
      const s = o.s, D2 = dancing, b = 60 / 120, n0 = Math.floor(D2.t / b); D2.t += dt; const n1 = Math.floor(D2.t / b); if (s.mode !== 'walk' || D2.t > 7 || Math.hypot(s.x - D2.at[0], s.z - D2.at[1]) > 2.5) { dancing = null; if (pose && pose.a === 'cheer') pose = null; return; }
      if (n1 !== n0) { const m = D2.T.notes[n1 % 16]; if (m != null) snd.pluck(m, .12); if (n1 % 2 === 0) snd.pluck(38 + D2.T.chords[Math.floor(n1 % 16 / 4)][0], .14); }
      if ((D2.look = (D2.look || 0) + dt) > .35) { D2.look = 0; for (const q of persons(s.x, s.z, 9)) { const p = q.ref && q.ref.o; if (!p || p.stay) continue; if (!D2.asked.has(p)) { D2.asked.add(p); const r = reply('dance', rnd()); p.pxJoins = r.joins; if (r.joins) D2.joined++; if (rnd() < .5) says(q, r.text); } if (p.pxJoins) hold(p, facing(q, s.x, s.z), true, clock + 1 + (7 - D2.t) * .5); } if (!D2.told && D2.joined >= 3) { D2.told = true; o.pay(60, 'Started a dance', 'intel'); o.note('It has spread. It is out of your hands now.'); } }
    }

    /* ---- 6. the camera */
    let shot = null; const cards = () => (o.keep ? o.keep.get('cards', []) : []);
    function camera() { if (shot) return false; shot = { t: 0 }; snd.click(); if (U) { U.flash.classList.remove('on'); void U.flash.offsetWidth; U.flash.classList.add('on'); } return true; }
    /** What is on the screen, taken as the frame is finished (the drawing is thrown away once it has been shown). */
    function grab() {
      const c = d && d.querySelector('canvas.scene'); if (!c || !c.width) { shot = null; return; } const w = Math.min(1100, c.width), h = Math.round(w * c.height / c.width), pic = doc.createElement('canvas'); pic.width = w; pic.height = h; const x = pic.getContext('2d', { willReadFrequently: true }); try { x.drawImage(c, 0, 0, w, h); } catch (e) { shot = null; return; }
      const D = x.getImageData(0, 0, w, h).data; let lit2 = 0; for (let i = 0; i < D.length; i += 4 * 997) lit2 += D[i] + D[i + 1] + D[i + 2]; if (!lit2) { if (shot.t++ < 3) return; shot = null; o.note('The film came out black. It happens.'); return; } const q = where(), s = o.s; shot = null; const card = { id: Date.now(), pic, filter: 'plain', ...caption({ ...q, hour: s.hour ?? 12, mode: s.mode }, rnd()) }; o.pay(10, 'A postcard', 'intel'); showCard(card, true);
    }
    /** A card: the picture printed some way, on white, with what is written under it, a stamp and a postmark. → a canvas. */
    function print(card, W = 1200) {
      const src = card.pic, k = src.height / src.width, m = W * .035, pw = W - m * 2, ph = Math.round(pw * k), H = Math.round(ph + m * 2 + W * .13), c = doc.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#f4efe2'; x.fillRect(0, 0, W, H); x.drawImage(src, m, m, pw, ph);
      const F = FILTERS.find((f) => f.id === card.filter) || FILTERS[0]; if (F.id !== 'plain') { const im = x.getImageData(m, m, pw, ph), D = im.data; for (let i = 0; i < D.length; i += 4) { const q = F.f(D[i], D[i + 1], D[i + 2]); D[i] = q[0]; D[i + 1] = q[1]; D[i + 2] = q[2]; } x.putImageData(im, m, m); }
      x.strokeStyle = '#00000022'; x.lineWidth = 2; x.strokeRect(m, m, pw, ph); x.fillStyle = '#2b2418'; x.textBaseline = 'top'; x.font = 'italic 700 ' + Math.round(W * .036) + 'px Georgia,serif'; x.fillText(card.head, m, ph + m * 1.5, pw * .8); x.font = 'italic ' + Math.round(W * .024) + 'px Georgia,serif'; x.fillStyle = '#4a4030'; x.fillText(card.line, m, ph + m * 1.5 + W * .05, pw * .8);
      { const sx = W - m - W * .085, sy = ph + m * 1.35, sw = W * .085, sh2 = W * .1; x.fillStyle = '#b5452f'; x.fillRect(sx, sy, sw, sh2); x.strokeStyle = '#f4efe2'; x.setLineDash([4, 4]); x.lineWidth = 3; x.strokeRect(sx + 3, sy + 3, sw - 6, sh2 - 6); x.setLineDash([]); x.fillStyle = '#f4efe2'; x.beginPath(); x.ellipse(sx + sw * .46, sy + sh2 * .56, sw * .26, sh2 * .17, -.25, 0, TAU); x.fill(); x.beginPath(); x.arc(sx + sw * .7, sy + sh2 * .36, sw * .11, 0, TAU); x.fill(); x.beginPath(); x.moveTo(sx + sw * .8, sy + sh2 * .34); x.lineTo(sx + sw * .92, sy + sh2 * .38); x.lineTo(sx + sw * .8, sy + sh2 * .41); x.fill(); x.font = '700 ' + Math.round(W * .013) + 'px Georgia,serif'; x.fillText('9d', sx + 8, sy + 7);
        x.strokeStyle = '#2b241899'; x.lineWidth = 2.5; x.beginPath(); x.arc(sx - W * .03, sy + sh2 * .5, W * .042, 0, TAU); x.stroke(); x.beginPath(); x.arc(sx - W * .03, sy + sh2 * .5, W * .03, 0, TAU); x.stroke(); for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(sx - W * .01, sy + sh2 * (.3 + .2 * i)); x.bezierCurveTo(sx + sw * .3, sy + sh2 * (.22 + .2 * i), sx + sw * .6, sy + sh2 * (.38 + .2 * i), sx + sw, sy + sh2 * (.3 + .2 * i)); x.stroke(); } x.fillStyle = '#2b2418cc'; x.font = '700 ' + Math.round(W * .0105) + 'px Georgia,serif'; x.textAlign = 'center'; x.fillText('PIGEON', sx - W * .03, sy + sh2 * .5 - W * .014); x.fillText('CITY', sx - W * .03, sy + sh2 * .5 + W * .002); x.textAlign = 'left'; }
      return c;
    }
    function showCard(card, fresh) {
      const n = el('article', 'px-card'), x = el('button', 'pc-x'), view = el('div', 'px-card-view'), chips = el('div', 'px-chips'), row = el('div', 'pc-row'), rest = el('div', 'px-album'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'A postcard'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.innerHTML = icon('M6 6l12 12M18 6L6 18'); x.onclick = o.close;
      const paint = () => { const c = card.pic ? print(card) : null; if (c) { c.className = 'px-print'; view.replaceChildren(c); card.out = c; } else { const im = el('img', 'px-print'); im.src = card.img; im.alt = card.head; view.replaceChildren(im); } for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.k === card.filter)); };
      if (card.pic) for (const f of FILTERS) { const b = el('button', '', f.name); b.type = 'button'; b.dataset.k = f.id; b.onclick = () => { card.filter = f.id; paint(); }; chips.append(b); }
      const keepB = el('button', 'go', fresh ? 'Keep it' : 'Throw it away'), save = el('button', '', 'Save a copy'); keepB.type = save.type = 'button'; if (fresh) keepB.dataset.first = '1';
      keepB.onclick = () => { if (!o.keep) return; if (fresh) { const small = print(card, 640).toDataURL('image/jpeg', .72); o.keep.set('cards', album(cards(), { id: card.id, img: small, head: card.head, line: card.line })); keepB.textContent = 'Kept'; keepB.disabled = true; } else { o.keep.set('cards', cards().filter((c) => c.id !== card.id)); o.close(); } lay(); };
      save.onclick = () => { const a = el('a'); a.href = card.out ? card.out.toDataURL('image/jpeg', .9) : card.img; a.download = 'pigeon-city-postcard.jpg'; doc.body.append(a); a.click(); a.remove(); };
      const lay = () => { const L = cards().filter((c) => c.id !== card.id); rest.replaceChildren(); if (!L.length) return; rest.append(el('h3', '', 'Kept (' + cards().length + ' of 6)')); const g = el('div', 'px-thumbs'); for (const c of L) { const b = el('button'), im = el('img'); b.type = 'button'; im.src = c.img; im.alt = c.head; b.append(im); b.onclick = () => { o.close(); showCard(c, false); }; g.append(b); } rest.append(g); };
      row.append(keepB, save); n.append(x, view, chips, row, rest); paint(); lay(); o.panel(n);
    }
    function albumOpen() { const L = cards(); if (L.length) showCard(L[0], false); else o.note('No postcards kept yet. The camera is in the same pocket.'); }

    /* ---- 7. the paper: it listens to the score (score.js), whoever is paid and for what */
    let pageNow = null, fresh = 0, pressed = false;
    if (S && !S.pxHeard) { S.pxHeard = true; for (const k of ['award', 'hits', 'meet', 'ask']) { const f = S[k]; if (typeof f !== 'function') continue; S[k] = (...a) => { const r = f(...a); if (r && r.label) heard(r); return r; }; } }
    function heard(r) { if (!S.pxTo) return; S.pxTo(r); } if (S) S.pxTo = (r) => { X.events.push({ side: r.side, label: String(r.label), points: r.points || 0 }); if (X.events.length > 80) X.events.shift(); fresh++; const k = topic(r); if (!pressed && fresh >= 6 && (WEIGH[k] || 1) >= 3 && U && !o.busy) { pressed = true; o.note('The Evening Coo has gone to press. You may be on the front page (it is in your pocket).'); if (U) U.pocket.classList.add('news'); } };
    function page(print2) {
      if (pageNow && (!fresh || !print2)) return pageNow; const q = o.s ? where() : {}, lost = cats.filter((c) => !kept.found.includes(c.id)).sort((a, b) => hash(kept.no, a.x) - hash(kept.no, b.x)).map((c) => { const st = o.near && o.near(c.x, c.z), dd = o.district && o.district(c.x, c.z); return hint(c, st ? st.name : '', dd ? dd.name : ''); });
      if (print2) { kept.no++; store(); } pageNow = edition(X.events, { street: q.street, district: q.district, hour: o.s ? o.s.hour ?? 12 : 12, rank: S ? S.rank() : 'Just Visiting', total: S ? S.total() : 0, no: Math.max(1, kept.no), lost }, hash(o.seed || 0, kept.no)); if (print2) { X.events.length = 0; fresh = 0; pressed = false; if (U) U.pocket.classList.remove('news'); } return pageNow;
    }
    function paper() {
      if (!cats.length && o.surface) hideCats(); const P = page(true), n = el('article', 'px-paper'), x = el('button', 'pc-x'), body = el('div', 'px-paper-body'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', P.name); x.type = 'button'; x.dataset.first = '1'; x.setAttribute('aria-label', 'Close'); x.innerHTML = icon('M6 6l12 12M18 6L6 18'); x.onclick = o.close; snd.paper();
      const head = el('header'); head.append(el('h2', '', P.name), el('p', '', P.motto), el('p', 'px-rule', 'No. ' + P.no + ' · One crumb · ' + P.weather)); const lead = el('section', 'px-lead'); lead.append(el('h3', '', P.lead[0]), el('p', '', P.lead[1]), el('p', 'px-who', P.who));
      const cols = el('div', 'px-cols'); for (const [h, t] of P.more) { const s = el('section'); s.append(el('h4', '', h), el('p', '', t)); cols.append(s); } const side = el('section', 'px-side'); if (P.lost.length) { side.append(el('h4', '', 'Lost')); for (const l of P.lost) side.append(el('p', '', l)); } side.append(el('h4', '', 'Corrections'), el('p', '', P.fix), el('h4', '', 'Small ads'), el('p', '', P.ad)); cols.append(side);
      body.append(head, lead, cols); n.append(x, body); o.panel(n, { cls: 'dark' });
    }

    /* ---- 8. the cats */
    let cats = [], near = null, mew = 4, purred = -9;
    function hideCats() {
      const D2 = o.districts || [], c0 = D2.length ? null : { x: o.s.x, z: o.s.z }; cats = hide(o.seed || 1, (i, k, u, v) => { const dd = c0 || D2[(i + k) % D2.length], r = 30 + 150 * u, a = v * TAU; let p = { x: dd.x + Math.cos(a) * r, z: dd.z + Math.sin(a) * r }; if (o.kerb) p = o.kerb(p.x, p.z) || p; if (!Number.isFinite(p.x)) return null;
        let best = null; for (let j = 0; j < 12; j++) { const b = j / 12 * TAU + u * 9; for (const l of [2.5, 4, 5.5, 7.5]) { const x = p.x + Math.cos(b) * l, z = p.z + Math.sin(b) * l; if (!o.free(x, z, .5)) break; if (o.surface.blocked(x, z, 1.1)) { best = { x, z, yaw: Math.atan2(p.x - x, -(p.z - z)) }; break; } } if (best) break; } // against a wall, a little way off the pavement, looking out
        if (!best && k > 14 && o.free(p.x, p.z, .5)) best = { x: p.x, z: p.z, yaw: v * TAU }; return best; });
      for (const c of cats) { c.gy = o.y(c.x, c.z); c.m = add({ mesh: null, x: c.x, y: c.gy, z: c.z, yaw: c.yaw, scale: 1.25, hidden: true, clean: true }); c.tall = .95; }
    }
    function catsTick() {
      const s = o.s; if (!cats.length) { if (o.surface && o.s) hideCats(); return; } let best = null, far = 1e9;
      for (const c of cats) { const l = Math.hypot(c.x - s.x, c.z - s.z), was = kept.found.includes(c.id); c.d = l; c.found = was; c.m.hidden = l > 110; if (!c.m.hidden && !c.m.mesh) c.m.mesh = catMesh(c); if (l < 9) c.m.yaw += Math.atan2(Math.sin(Math.atan2(s.x - c.x, -(s.z - c.z)) - c.m.yaw), Math.cos(Math.atan2(s.x - c.x, -(s.z - c.z)) - c.m.yaw)) * .3; if (!was && l < far) { far = l; best = c; } }
      near = best && far < 2.6 && s.mode === 'walk' && !o.busy && !o.doing ? best : null; if (U) { U.act.hidden = !near; if (near && U.act.dataset.t !== near.id) { U.act.dataset.t = near.id; U.act.textContent = 'Stroke the cat'; } }
      if (best && far < 45 && (mew -= .25) <= 0) { mew = 3.5 + rnd() * 4; snd.meow(.2 * clamp(1.2 - far / 45, .12, 1)); }
    }
    function stroke() {
      const c = near; if (!c || kept.found.includes(c.id)) return false; kept.found.push(c.id); store(); near = null; U.act.hidden = true; snd.purr(); const n = kept.found.length; o.banner('A cat in a hat · ' + n + ' of ' + CATS.length, c.name, c.say); o.pay(80, 'A cat in a hat: ' + c.name, 'intel'); if (n === cats.length) { o.pay(600, 'All nine cats', 'intel'); setTimeout(() => o.note('That is all of them. They knew where they were the whole time.'), 5200); } return true;
    }
    function shelf() {
      if (!cats.length && o.surface) hideCats(); const n = el('article', 'pc-case px-shelf'), x = el('button', 'pc-x'), body = el('div', 'pc-case-body'), g = el('div', 'px-cats'); n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Cats in hats'); x.type = 'button'; x.dataset.first = '1'; x.setAttribute('aria-label', 'Close'); x.innerHTML = icon('M6 6l12 12M18 6L6 18'); x.onclick = o.close; const head = el('header', 'px-head'); head.append(el('h2', '', 'Cats in hats')); n.append(head);
      body.append(el('h3', '', kept.found.length + ' of ' + CATS.length + ' found'), el('p', 'none', kept.found.length === CATS.length ? 'All home. None of them thanked you.' : 'They are heard before they are seen. The paper prints where each was last heard.'));
      for (const c of CATS) { const got = kept.found.includes(c.id), cell = el('section', 'px-cat' + (got ? ' on' : '')), v = el('canvas'); v.width = v.height = 150; v.setAttribute('aria-hidden', 'true'); if (got) { try { SH.paint(v, catMesh({ ...c, u: (cats.find((q) => q.id === c.id) || { u: .5 }).u }), { yaw: -.7, pitch: .16 }); } catch (e) { /* no likeness */ } } else { const q = v.getContext('2d'); q.fillStyle = '#ffffff22'; q.font = '700 90px Georgia,serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('?', 75, 80); }
        cell.append(v, el('b', '', got ? c.name : 'Not found'), el('p', '', got ? c.say : 'A hat, somewhere, with a cat under it.')); g.append(cell); }
      const cardsB = el('button', '', 'Postcards kept: ' + cards().length); cardsB.type = 'button'; cardsB.onclick = () => { o.close(); albumOpen(); }; const st = el('p', 'none', 'Furthest aeroplane: ' + (kept.best ? Math.round(kept.best) + ' m' : 'none yet') + ' · Editions of the Coo read: ' + kept.no); body.append(g, st, cardsB); n.append(x, body); o.panel(n);
    }

    /* ---- the pocket */
    const DO = { plane, rocket, busk: () => (busk ? (buskEnd(), true) : buskStart()), wave, dance, camera, paper: () => (paper(), true), cats: () => (shelf(), true) };
    function use(id) { if (!o.s || o.busy) return false; if (o.inside && !['paper', 'cats', 'camera'].includes(id)) { o.note('Not indoors. Somebody has just mopped.'); return false; } if (busk && id !== 'busk' && id !== 'camera') buskEnd(); const ok = DO[id] && DO[id](); if (ok && ['plane', 'rocket', 'wave', 'dance', 'camera'].includes(id)) last = id; if (ok) shut(); return ok; } // what can be done again waits beside the pocket (H)
    function again() { if (!U) return; const t = TOOLS.find((q) => q.id === last); U.again.hidden = !t || open; if (t && U.again.dataset.k !== t.id) { U.again.dataset.k = t.id; U.again.innerHTML = icon(t.d); U.again.title = t.name + ' again (H)'; U.again.setAttribute('aria-label', t.name + ' again'); } }
    function shut() { open = false; if (U) { U.tray.hidden = true; U.pocket.setAttribute('aria-expanded', 'false'); again(); } }
    function toggle() { if (!U) return; open = !open; U.tray.hidden = !open; U.pocket.setAttribute('aria-expanded', String(open)); again(); }
    function read(t) { if (!U || U.read.textContent === t) return; U.read.textContent = t; U.read.hidden = !t; }
    function attach(dialog) {
      d = dialog; U = {}; const focus = () => d.querySelector('.scene')?.focus({ preventScroll: true }), b = U.pocket = el('button', 'px-pocket'); b.type = 'button'; b.title = 'Pocket (N)'; b.setAttribute('aria-label', 'Pocket: eight things to do'); b.setAttribute('aria-expanded', 'false'); b.innerHTML = icon('M5 8h14l-1 11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM9 8V6a3 3 0 0 1 6 0v2M9 12.500h6'); b.onclick = () => { toggle(); focus(); };
      const tray = U.tray = el('div', 'px-tray'); tray.hidden = true; tray.setAttribute('role', 'group'); tray.setAttribute('aria-label', 'In the pocket'); TOOLS.forEach((t, i) => { const q = el('button'); q.type = 'button'; q.title = t.name + ' (' + (i + 1) + '): ' + t.say; q.innerHTML = icon(t.d); q.append(el('span', '', t.name), el('i', '', String(i + 1))); q.onclick = () => { use(t.id); focus(); }; tray.append(q); });
      U.again = el('button', 'px-again'); U.again.type = 'button'; U.again.hidden = true; U.again.onclick = () => { use(last); focus(); };
      U.read = el('p', 'px-read'); U.read.hidden = true; U.read.setAttribute('aria-hidden', 'true'); U.flash = el('div', 'px-flash'); U.flash.setAttribute('aria-hidden', 'true');
      U.act = el('button', 'px-act'); U.act.type = 'button'; U.act.hidden = true; U.act.onclick = () => { stroke(); focus(); };
      U.busk = el('div', 'px-busk'); U.busk.hidden = true; U.beat = el('button', 'px-beat'); U.beat.type = 'button'; U.beat.setAttribute('aria-label', 'Hit the string (H)'); U.beat.innerHTML = icon(TOOLS[2].d); U.beat.addEventListener('pointerdown', (e) => { e.preventDefault(); strum(); }); U.beat.onclick = (e) => { if (!e.detail) strum(); }; const txt = el('div'); U.buskT = el('b'); U.buskSay = el('span'); txt.append(U.buskT, U.buskSay); const end = el('button', 'px-pack', 'Pack up'); end.type = 'button'; end.onclick = () => { buskEnd(); focus(); }; U.busk.append(U.beat, txt, end);
      const left = d.querySelector('.pc-left'), wrap = el('div', 'px-wrap'); wrap.append(b, U.again, tray); (left || d).append(wrap); d.append(U.read, U.flash, U.act, U.busk);
    }
    function key(e) {
      if (!U || !o.s) return false; if (busk && !o.busy) { if (e.code === KEYS.again) { if (!e.repeat) strum(); return true; } if (e.code === 'Escape') { buskEnd(); return true; } }
      if (o.busy || e.repeat) return false; if (e.code === KEYS.pocket) { toggle(); return true; } if (e.code === 'KeyE' && near && !o.doing) return stroke();
      if (open) { if (e.code === 'Escape') { shut(); return true; } const n = /^Digit([1-8])$/.exec(e.code); if (n) { use(TOOLS[n[1] - 1].id); return true; } } if (e.code === KEYS.again && last) { use(last); return true; } return false;
    }
    function tick(dt, me) {
      clock += dt; if (!o.s) return; posed(dt); planesTick(dt); rocketsTick(dt); if (busk) buskTick(dt); if (dancing) danceTick(dt); heldTick(); if (shot) Promise.resolve().then(() => shot && grab());
      slow += dt; if (slow > .25) { slow = 0; if (!o.inside) catsTick(); else if (U) U.act.hidden = true; if (open && o.busy) shut(); }
    }
    /** What stands over things on the screen (play.js marks): a cat one is close to and has not stroked. */
    function marks(put) { if (o.inside) return; for (const c of cats) if (!c.found && c.d < 14) put(c.x, c.gy + 1.1, c.z, 'look', c.d < 6 ? 'A cat in a hat' : ''); }
    function tip(m) { return m === 'walk' ? ' · N pocket (aeroplane, rocket, busk, wave, dance, camera, paper, cats) · H again' : ' · N pocket'; }
    function reset() { buskEnd(); dancing = null; pose = null; shot = null; for (const p of [...held.keys()]) free1(p); for (const p of X.planes) drop(p.m); X.planes.length = 0; for (const r of X.rockets) { drop(r.m); drop(r.f); if (r.b) drop(r.b); } X.rockets.length = 0; for (const c of cats) drop(c.m); cats = []; if (o.s && o.s.fist === arms) o.s.fist = null; if (S) S.pxTo = null; shut(); }
    X.strum = strum; X.stroke = stroke; X.toggle = toggle; X.hold = hold; NOW = X;
    return X;
  }
  /** The one in the city now, for whoever wants to look (a test page, the console). */
  return { get now() { return NOW; }, create, KEYS, TOOLS, PLANE, throwPlane, fly, verdict, dart, SHELLS, TINTS, shell, burst, display, sparks, tune, beat, judge, GROOVE, crowd, takings, REPLIES, reply, FILTERS, caption, album, TOPICS, topic, STORY, edition, CATS, hide, hint, catMesh, hash };
});
