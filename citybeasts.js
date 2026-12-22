/* OZONE — THE ODD WILDLIFE OF A CITY (2.5): goats, capybaras, platypuses and axolotls that stand about the streets, the parks and
 * the roofs, can be sent flying like any street furniture (cityphysics.js), and can be talked to like anyone else (islandflight.js).
 * How many is the city's `mayhem` setting; none at 0.
 *   KINDS[kind]              { label, he (half sizes, m), m (kg), head [x, y, view (m across)], at: the districts it likes }
 *   shape(M, kind, h, y)     builds one with a maker (cityworks.js) in its own frame, looking along +x, standing at y
 *   place(X)                 puts them in a city's plan (called by cityworks.js after citywear.js)
 *   meet(kind, h) → who it is, SAY[kind] what it says (citypeople.js talk)
 * A better model for one of them goes in shape(): the rest does not care how it is made. Pure; tested in test/citybeasts.test.js. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCityBeasts = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, STRIDE = 13, hash = (a, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); }, pick = (L, h) => L[Math.min(L.length - 1, Math.floor(h * L.length))];
  const KINDS = {
    goat: { label: 'Goat', he: [.52, .5, .17], m: 48, head: [.6, .93, .74], n: 1, roof: true },
    capybara: { label: 'Capybara', he: [.56, .3, .23], m: 55, head: [.5, .52, .66], n: .8 },
    platypus: { label: 'Platypus', he: [.45, .14, .2], m: 9, head: [.3, .17, .5], n: .4 },
    axolotl: { label: 'Axolotl', he: [.52, .16, .2], m: 11, head: [.34, .2, .6], n: .4 },
  }, IDS = Object.keys(KINDS);

  /** A smooth limb from a to b, ra and rb thick, round at both ends; flat: its height as a share of its width. */
  function limb(M, a, b, ra, rb, c, skin, shine = .04, flat = 1) {
    const N = 9, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, t = d.map((q) => q / l); let u = Math.abs(t[1]) > .92 ? [0, 0, 1] : [-t[2], 0, t[0]]; const ul = Math.hypot(...u); u = u.map((q) => q / ul);
    const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], rings = [], o = M.V.length / STRIDE, O = M.point([0, 0, 0]);
    for (const q of [90, 58, 26]) rings.push([-ra * Math.sin(q * TAU / 360), ra * Math.cos(q * TAU / 360), -Math.sin(q * TAU / 360)]); rings.push([0, ra, (ra - rb) / l * .5], [l, rb, (ra - rb) / l * .5]); for (const q of [26, 58, 90]) rings.push([l + rb * Math.sin(q * TAU / 360), rb * Math.cos(q * TAU / 360), Math.sin(q * TAU / 360)]);
    for (const [s, r, along] of rings) for (let i = 0; i <= N; i++) {
      const w = i / N * TAU, cw = Math.cos(w), sw = Math.sin(w) * flat, side = Math.sqrt(Math.max(0, 1 - along * along)), p = M.point([0, 1, 2].map((k) => a[k] + t[k] * s + (u[k] * cw + v[k] * sw) * r)), e = M.point([0, 1, 2].map((k) => t[k] * along + (u[k] * cw + v[k] * Math.sin(w)) * side)), n = [e[0] - O[0], e[1] - O[1], e[2] - O[2]], nl = Math.hypot(...n) || 1;
      M.V.push(p[0], p[1], p[2], n[0] / nl, n[1] / nl, n[2] / nl, c[0], c[1], c[2], 10 + skin, 0, shine, 1);
    }
    for (let r = 1; r < rings.length; r++) for (let i = 0; i < N; i++) { const k = o + (r - 1) * (N + 1) + i, m = k + N + 1; M.I.push(k, m, k + 1, k + 1, m, m + 1); }
  }
  const dark = (c, k) => c.map((v) => v * k), BLACK = [.02, .02, .022];
  const eyes = (M, L, x, y, z, r) => { for (const s of [-1, 1]) L([x, y, s * z], [x + .002, y, s * (z + r * .3)], r, r, BLACK, .95); };
  const SHAPE = {
    goat(M, L, h, y) {
      const c = pick([[.84, .81, .74], [.42, .29, .19], [.14, .13, .13], [.62, .55, .45]], h), d = dark(c, .6), horn = [.5, .44, .34], up = hash(h, 1) < .4 ? .14 : 0;
      for (const x of [-.31, .27]) for (const z of [-.1, .1]) { L([x, y + .5, z], [x + .015, y + .26, z], .066, .036, c); L([x + .015, y + .26, z], [x, y + .04, z], .032, .027, d); }
      L([-.33, y + .64, 0], [.3, y + .65, 0], .19, .175, c); L([.3, y + .7, 0], [.52, y + .92 + up, 0], .12, .078, c); L([.52, y + .97 + up, 0], [.76, y + .87 + up, 0], .088, .056, c); L([.74, y + .82 + up, 0], [.71, y + .7 + up, 0], .03, .008, d); eyes(M, L, .61, y + .965 + up, .07, .014);
      for (const z of [-1, 1]) { L([.5, y + 1.02 + up, z * .04], [.42, y + 1.18 + up, z * .07], .027, .021, horn, .3); L([.42, y + 1.18 + up, z * .07], [.29, y + 1.2 + up, z * .1], .02, .007, horn, .3); L([.49, y + .99 + up, z * .07], [.44, y + .94 + up, z * .19], .03, .012, d); }
      L([-.48, y + .74, 0], [-.56, y + .84, 0], .035, .015, c);
    },
    capybara(M, L, h, y) {
      const c = pick([[.44, .29, .17], [.52, .36, .21], [.37, .25, .16]], h), d = dark(c, .62);
      for (const x of [-.32, .3]) for (const z of [-.13, .13]) L([x, y + .26, z], [x + .02, y + .045, z], .075, .042, d);
      L([-.3, y + .36, 0], [.24, y + .38, 0], .235, .205, c); L([.28, y + .43, 0], [.47, y + .5, 0], .16, .13, c); L([.5, y + .52, 0], [.67, y + .48, 0], .115, .1, c); L([.72, y + .49, 0], [.735, y + .455, 0], .06, .06, d); eyes(M, L, .56, y + .6, .085, .015);
      for (const z of [-1, 1]) L([.43, y + .62, z * .085], [.41, y + .655, z * .1], .034, .022, d);
      if (hash(h, 3) < .35) { L([.45, y + .69, 0], [.45, y + .692, 0], .055, .055, [.95, .5, .08], .35); L([.45, y + .74, 0], [.46, y + .765, .01], .012, .006, [.2, .36, .12]); } // an orange, balanced
    },
    platypus(M, L, h, y) {
      const c = pick([[.27, .17, .11], [.33, .21, .13], [.22, .15, .11]], h), bill = [.2, .19, .2];
      L([-.2, y + .13, 0], [.12, y + .14, 0], .135, .115, c, .3, .82); L([.16, y + .15, 0], [.24, y + .165, 0], .095, .082, c, .3, .9); L([.3, y + .15, 0], [.41, y + .14, 0], .062, .078, bill, .5, .32); L([-.32, y + .1, 0], [-.55, y + .09, 0], .1, .075, dark(c, .7), .3, .36); eyes(M, L, .25, y + .22, .05, .011);
      for (const x of [-.2, .12]) for (const z of [-1, 1]) L([x, y + .06, z * .12], [x + .05, y + .025, z * .21], .04, .042, bill, .4, .35);
    },
    axolotl(M, L, h, y) {
      const c = pick([[.95, .66, .68], [.92, .74, .56], [.25, .24, .26], [.9, .82, .8]], h), gill = c[0] < .5 ? [.42, .2, .3] : [.86, .24, .36], fin = c.map((v) => Math.min(1, v * 1.06));
      L([-.18, y + .13, 0], [.16, y + .14, 0], .1, .105, c, .75); L([.28, y + .16, 0], [.38, y + .15, 0], .14, .115, c, .75, .74); L([-.24, y + .13, 0], [-.6, y + .11, 0], .075, .02, c, .75); for (let i = 0; i < 4; i++) L([-.22 - i * .09, y + .2 - i * .012, 0], [-.3 - i * .09, y + .2 - i * .016, 0], .02, .018, fin, .7);
      eyes(M, L, .37, y + .2, .115, .016); L([.485, y + .125, -.05], [.485, y + .125, .05], .008, .008, dark(c, .55), .5);
      for (const z of [-1, 1]) { for (let i = 0; i < 3; i++) { const b = [.22 - i * .03, y + .23 - i * .035, z * .11], e = [.12 - i * .07, y + .38 - i * .1, z * (.24 + i * .03)]; L(b, e, .02, .012, gill, .6); for (let k = 1; k < 4; k++) { const t = k / 4, p = b.map((v, q) => v + (e[q] - v) * t); L(p, [p[0] - .045, p[1] + .025, p[2]], .012, .005, gill, .6); } }
        for (const x of [-.16, .13]) L([x, y + .1, z * .08], [x + .05, y + .02, z * .19], .032, .022, c, .75); }
    },
  };
  function shape(M, kind, h, y = 0, skin = 0) { SHAPE[kind](M, (a, b, ra, rb, c, shine, flat) => limb(M, a, b, ra, rb, c, skin, shine, flat), h, y); }
  /** The prop builders cityworks.js draws with; extra: the roof it has got onto ({ ring, height }), or nothing. */
  function props(skin) { const P = {}; for (const kind of IDS) P[kind] = (M, h, e) => { let y = 0; if (e) { for (const q of e.ring) y += M.world(q[0], q[1]); y = y / e.ring.length + e.height - M.base() + .02; } else y = M.drop(0, 0); shape(M, kind, h, y, skin); }; return P; }
  const BODIES = {}; for (const kind of IDS) BODIES[kind] = (h, e) => (e ? null : [{ x: 0, z: 0, he: KINDS[kind].he, m: KINDS[kind].m, hold: 0, soft: 1 }]);

  /** About the streets and the parks in ones to fours, each herd of one kind; and goats on roofs, where nobody can say how they got up. */
  function place(X) {
    const { S, seed, put, props: list, roads, buildings } = X, mad = Math.min(1, Math.max(0, (S.mayhem || 0) / 100)); if (!mad) return;
    roads.forEach((r, ri) => {
      if (r.bridge) return; let next = 200 / mad * hash(ri, 81, seed % 71), k = 0, s = 0;
      for (let i = 1; i < r.line.length; i++) {
        const a = r.line[i - 1], b = r.line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / (l || 1), dz = (b[1] - a[1]) / (l || 1);
        while (next < s + l) {
          const t = next - s, side = hash(ri, k, 82) < .5 ? 1 : -1, x = a[0] + dx * t, z = a[1] + dz * t, u = hash(ri, k, 83); k++; next += 200 / mad * (.4 + 1.2 * u); let w = hash(ri, k, 80) * 2.6, kind = 'goat'; for (const id of IDS) { w -= KINDS[id].n; if (w <= 0) { kind = id; break; } }
          const herd = 1 + Math.floor(4 * hash(ri, k, 84) * hash(ri, k, 85)); for (let q = 0; q < herd; q++) { const o = r.half + .9 + 2.6 * hash(ri, k, 86 + q), e = (hash(ri, k, 90 + q) - .5) * 6; put(kind, x + dx * e - dz * o * side, z + dz * e + dx * o * side, hash(ri, k, 94 + q) * TAU, .7, hash(ri, k, 98 + q)); }
        }
        s += l;
      }
    });
    const lots = new Map(); for (const b of buildings) { const k = b.parcel ?? b.id; lots.set(k, (lots.get(k) || 0) + 1); }
    let n = 0; for (const b of buildings) {
      n++; if (!b.w || b.part || b.minHeight || b.derelict === 2 || b.height > 24 || b.w < 9 || b.depth < 7 || b.district === 'residential' || b.district === 'farm' || lots.get(b.parcel ?? b.id) > 1 || !b.rings[0] || b.rings[0].length !== 5 || hash(n, 101, seed % 67) > .06 * mad) continue;
      const A = b.angle || 0, u = (hash(n, 102) - .5) * b.w * .6, sd = hash(n, 103) < .5 ? 1 : -1, d = (b.depth / 2 - 1) * sd; list.push({ kind: 'goat', x: b.x + Math.cos(A) * u - Math.sin(A) * d, z: b.z + Math.sin(A) * u + Math.cos(A) * d, yaw: A + Math.PI / 2 * sd, h: hash(n, 104), extra: { ring: b.rings[0].slice(0, -1), height: b.height } });
    }
  }

  /* ------------------------------------------------------------------------------------------------------ what they say */
  const NAMES = { goat: ['Doctor Hooves', 'Brenda', 'Sir Bleats', 'Kevin', 'The Mayor'], capybara: ['Gustavo', 'Big Linda', 'Uncle Calm', 'Pilar', 'Moss'], platypus: ['Agent Bill', 'Nigel', 'Professor Mistake', 'Dot'], axolotl: ['Xochi', 'Little Greg', 'Frills', 'Señor Smile', 'Pudding'] };
  const TRADE = { goat: ['goat', 'goat, roofing', 'goat (elected)', 'goat, self-employed'], capybara: ['capybara', 'capybara, conflict resolution', 'capybara, spa manager'], platypus: ['platypus', 'platypus, undercover', 'platypus, unconfirmed'], axolotl: ['axolotl', 'axolotl, forever young', 'axolotl, regrowth consultant'] };
  const SAY = {
    goat: { hello: ['Meh.', 'You smell of paper. Good.', 'Stand still. I’m deciding whether you’re a hat.'], again: ['Meh. Again.', 'You came back. You still have both sleeves. Curious.'], how: ['I ate a parking ticket. I feel lawful.', 'Hit by a car twice today. Best Tuesday yet.'], work: ['I climb it. Then I’m on it. Then I look down at you.', 'Demolition. Also lunch. Same job.'], town: ['The roofs are good. The roof food is poor.', 'Every wall here is a ramp if you respect yourself.'], pet: ['Yes. No. Harder. Stop.', 'That was acceptable. I have eaten your button.'], bye: ['Meh.', 'Go. I’ll be on something tall.'], tales: [['There was a trampoline once. We don’t discuss the helicopter.'], ['I headbutted a bank.', 'And?', 'It gave me a loan.']], brief: ['Never trust a ladder. It’s just a goat with no ambition.', 'If a hydrant looks at you funny, hit it first.', 'Meh. Meh meh. MEH.', 'The cars bounce if you believe in them.'] },
    capybara: { hello: ['Hey. No rush.', 'Sit down if you like. Everyone does, eventually.', 'Mm. Good light today.'], again: ['There you are.', 'Hey again. Nothing’s changed. It’s lovely.'], how: ['Warm. Damp. Content.', 'Somebody drove a truck past at ninety. I wished them well.'], work: ['I sit near things until they calm down.', 'Birds stand on me. It’s more of a calling.'], town: ['It’s loud, but it means well.', 'Could use more puddles. Everything could.'], pet: ['Mm. Left ear. Thank you.', 'You’re very kind. You can stop whenever. Or not.'], bye: ['Go gently.', 'Bye. The bench will still be here. Probably.'], tales: [['A crocodile sat beside me once. We watched the river. Good chat.'], ['Somebody put an orange on my head.', 'Then what?', 'That’s it. That’s the best part.']], brief: ['Whatever it is, it can be done sitting in warm water.', 'You don’t have to win the intersection.', 'Breathe out. There. That’s most of it.', 'If a goat offers you a job, say no kindly.'] },
    platypus: { hello: ['You didn’t see me.', 'Yes, it’s a bill. Yes, I lay eggs. Next question.', 'Is this place secure?'], again: ['We’ve never met. Agreed?', 'You again. Were you followed?'], how: ['Assembled from spare parts and doing fine.', 'My ankles are venomous. Otherwise, good.'], work: ['Classified. Creek-related.', 'I detect electricity with my face. The power cabinets here are a LOT.'], town: ['Too many witnesses. Decent gutters.', 'Half the people think I’m a prank. Useful.'], pet: ['Careful. Ankles.', 'Your confidence is noted. So is your left hand.'], bye: ['This conversation was about weather.', 'Leave first. Walk normally.'], tales: [['They sent my cousin to a museum. The museum thought he was sewn together. He was furious.'], ['I once infiltrated a duck pond.', 'How did it go?', 'They made me treasurer.']], brief: ['The hydrants are connected. Think about it.', 'Never put all your eggs in one mammal.', 'If anyone asks, I’m a beaver with a cold.', 'Someone in this city is a goat in a coat. Trust no one.'] },
    axolotl: { hello: ['Hi! Hi. Hi!', 'Oh! A tall one! Hello!', 'I’m smiling. This is just my face, but also I mean it.'], again: ['It’s YOU!', 'You came back! I grew a toe while you were gone!'], how: ['So good! I lost a leg on Monday and it’s nearly back!', 'Moist-ish! Thank you for asking!'], work: ['I never grew up, professionally.', 'Regrowth! Yours or mine! Mostly mine.'], town: ['Everything is so DRY and so INTERESTING.', 'I love the fountain that comes out when cars hit the red things!'], pet: ['Eee! Gentle on the gills!', 'You’re my favourite. I have about four hundred favourites.'], bye: ['Bye! Bye! I’ll remember you in a new brain!', 'Okay! Be damp!'], tales: [['I raced a bus once. It didn’t know. I won in my heart.'], ['A car went right over me.', 'Are you all right?!', 'I grew back a better opinion of cars!']], brief: ['If you lose something, just grow another one!', 'Smile! It’s structurally easier!', 'Stay damp! That’s the whole secret!', 'I believe in you AND in your spare legs!'] },
  };
  const MENU = [['how', 'How are you?'], ['work', 'What do you do?'], ['town', 'What’s it like here?'], ['tale', 'Any news?'], ['pet', 'May I pet you?'], ['bye', 'Goodbye']];
  function meet(kind, h) { const n = pick(NAMES[kind], hash(h, 11)); return { first: n, name: n, beast: kind, tone: 'unhinged', trade: pick(TRADE[kind], hash(h, 12)), seed: Math.floor(hash(h, 13) * 1e9), patience: 9, met: 0, told: 0, say: SAY[kind], menu: MENU, brief: hash(h, 14) < .4 }; }
  /** Its head, laid out as the portrait painter takes a person (cityportrait.js): 13 floats a vertex, its head where a person's is. */
  function bust(kind, h, maker) {
    const M = maker(); M.at(0, 0, 0, 0); shape(M, kind, h, 0); const [hx, hy, w] = KINDS[kind].head, k = .5 / w, out = new Float32Array(M.I.length * STRIDE), V = M.V;
    M.I.forEach((q, i) => { const v = q * STRIDE, o = i * STRIDE; out[o] = (V[v] - hx) * k; out[o + 1] = Math.max(1.17, (V[v + 1] - hy) * k + 1.6); out[o + 2] = (V[v + 2]) * k; for (let c = 0; c < 3; c++) { out[o + 3 + c] = V[v + 6 + c]; out[o + 6 + c] = V[v + 3 + c]; } out[o + 9] = 9; out[o + 12] = 9; }); return out;
  }
  return { KINDS, IDS, shape, props, BODIES, place, SAY, MENU, NAMES, meet, bust };
});
