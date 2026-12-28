/* PIGEON CITY — THE WARDROBE (3.5): how whoever one plays is changed. One of the city's figures (citizens.js) is taken as it came and made taller,
 * broader, rounder, with more of a head; what they wear, their hair and their skin are dyed; and they are given a hat, glasses, something on the back and
 * something about the neck. It comes out as a figure like any other: a mesh tied to the same twelve bones, and one picture.
 *   PigeonWardrobe.COLOURS, HATS, GLASSES, BACKS, EXTRAS   what there is to choose from: [id, name]
 *   PigeonWardrobe.tidy(look)                → a look with nothing in it that does not belong (it may come out of a file)
 *   PigeonWardrobe.plain(look)               → whether it changes nothing
 *   PigeonWardrobe.measure(person)           → where the face, the crown and the shoulders are
 *   PigeonWardrobe.tailor(person, look, layer) → the person made over: { height, hip …, wide, lods }
 *   PigeonWardrobe.map(person, px, S)        → what each point of the picture is of: 1 top, 2 bottom, 3 shoes, 4 hair or fur, 5 skin (0 nothing, 6 the face's own)
 *   PigeonWardrobe.shapes(put, index)       the few solid shapes all this is made of, a sitting pigeon among them
 *   PigeonWardrobe.dye(px, S, map, look)     the picture dyed, where it lies; the colours of what is worn go in the strip below it (STRIP)
 * Classic script; test/pigeonlooks.test.js. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonWardrobe = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const VERTEX = 13, PART = 30, TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const CLOTH = ['#f2efe6', '#a8adb0', '#4a4f55', '#17191c', '#8f2430', '#d9482b', '#e8912d', '#f0c541', '#6f8f3a', '#1f5a3c', '#2aa198', '#2c6fb3', '#1d2f57', '#6a3d8f', '#d86f9c', '#7a5230', '#c6a878'];
  const COLOURS = { top: CLOTH, bottom: CLOTH, shoes: ['#f2efe6', '#17191c', '#4b2f1e', '#8a5a33', '#b3262e', '#2c6fb3', '#f0c541', '#2aa198'], hat: CLOTH, extra: CLOTH,
    hair: ['#120e0c', '#33211a', '#5b3a22', '#8c5a2e', '#c79a55', '#e6d3a0', '#a33b1e', '#8d9092', '#e9e7e1', '#d86f9c', '#2aa198', '#6a3d8f'], skin: ['#f3cdb4', '#e3ac88', '#c98d66', '#a86f4b', '#7d4e33', '#54331f', '#7fa86a', '#8a8fd0'] };
  const HATS = [['', 'None'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['bowler', 'Bowler'], ['top', 'Top hat'], ['cowboy', 'Cowboy hat'], ['hard', 'Hard hat'], ['cone', 'Traffic cone'], ['crown', 'Crown'], ['chef', 'Chef’s hat'], ['phones', 'Headphones'], ['pigeon', 'A pigeon']];
  const GLASSES = [['', 'None'], ['round', 'Round'], ['square', 'Square'], ['shades', 'Shades'], ['goggles', 'Goggles'], ['monocle', 'Monocle']];
  const BACKS = [['', 'Nothing'], ['pack', 'Rucksack'], ['cape', 'Cape'], ['wings', 'Pigeon wings'], ['tank', 'Air tank'], ['guitar', 'Guitar']];
  const EXTRAS = [['', 'Nothing'], ['scarf', 'Scarf'], ['bow', 'Bow tie'], ['tie', 'Tie'], ['medal', 'Medal'], ['pal', 'Shoulder pigeon']];
  const SIZES = { tall: [.86, 1.16], broad: [.86, 1.28], belly: [0, 1], head: [.88, 1.5] }, PLAIN = { tall: 1, broad: 1, belly: 0, head: 1 };
  const STRIP = 16, CELLS = 16; // the picture is 512 high: its lowest 16 rows are sixteen plain colours, for what is put on
  const FIXED = { white: '#f2efe6', black: '#17191c', gold: '#e0a92e', steel: '#9aa3a8', brown: '#6b4427', red: '#c2262e', dove: '#8b96a3', neck: '#3f7a68', pink: '#e08a94', orange: '#f0641e', glass: '#10181c', dark: '#4e5a66' }, CELL = ['hat', 'hat2', 'extra', 'extra2', ...Object.keys(FIXED)];
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

  function tidy(q) {
    const out = {}, o = q && typeof q === 'object' ? q : {};
    for (const k in SIZES) { const v = Number(o[k]); out[k] = o[k] != null && Number.isFinite(v) ? clamp(v, ...SIZES[k]) : PLAIN[k]; }
    for (const k in COLOURS) out[k] = typeof o[k] === 'string' && /^#[0-9a-f]{6}$/i.test(o[k]) ? o[k].toLowerCase() : null;
    for (const [k, L] of [['cap', HATS], ['eyes', GLASSES], ['back', BACKS], ['neck', EXTRAS]]) out[k] = L.some((e) => e[0] === o[k]) ? o[k] : '';
    return out;
  }
  const plain = (q) => { const a = tidy(q), b = tidy(null); return Object.keys(b).every((k) => k === 'hat' || k === 'extra' || a[k] === b[k]); };

  function measure(p) {
    const V = p.lods[0].verts, neck = p.neck[1], head = []; let top = 0;
    for (let i = 0; i < V.length; i += VERTEX) { const t = V[i + 10], w = V[i + 11], b = w > .5 ? t % 16 : Math.floor(t / 16); if (b === 1) { head.push([V[i], V[i + 1], V[i + 2]]); top = Math.max(top, V[i + 1]); } }
    const tall = top - neck, front = (y0, y1, half) => { let x = -9, at = 0; for (const q of head) if (Math.abs(q[2]) < half && q[1] > y0 && q[1] < y1 && q[0] > x) { x = q[0]; at = q[1]; } return x > -9 ? [x, at] : null; };
    const nose = front(neck + tall * .22, top - tall * .32, .03) || [p.neck[0] + .1, neck + tall * .45], eye = clamp(nose[1] + .042, neck + tall * .42, top - tall * .3), brow = front(eye - .016, eye + .03, .06) || nose;
    const rim = top - Math.min(.1, tall * .36), up = head.filter((q) => q[1] > rim - .025 && q[1] < rim + .045); let x0 = 9, x1 = -9, z0 = 9, z1 = -9; for (const q of up.length > 3 ? up : head) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
    // The trunk at the height of the breastbone: its front and its back.
    const chest = p.shoulder[1] - .12 * p.height / 1.75; let f = -9, r = 9; for (let i = 0; i < V.length; i += VERTEX) if (Math.floor(V[i + 10] / 16) === 0 && Math.abs(V[i + 1] - chest) < .07 && Math.abs(V[i + 2]) < .1) { f = Math.max(f, V[i]); r = Math.min(r, V[i]); }
    return { top, neck, nose, eye, brow: brow[0], rim, cx: (x0 + x1) / 2, rx: (x1 - x0) / 2, rz: (z1 - z0) / 2, chest, front: f > -9 ? f : .12, rear: r < 9 ? r : -.12 };
  }

  /* what is put on: triangles, in the figure's own space (x forward, y up, z to its right) */
  function maker(layer) {
    const verts = [], index = []; let bone = 1;
    const uv = (c) => [(CELL.indexOf(c) + .5) / CELLS, 1 - STRIP / 1024];
    const put = (p, n, c, gloss) => { if (Math.hypot(...n) < 1e-9) n = [1, 0, 0]; const l = Math.hypot(...n), [u, v] = uv(c); verts.push(p[0], p[1], p[2], u, v, layer, n[0] / l, n[1] / l, n[2] / l, PART, bone * 17, 0, gloss); return verts.length / VERTEX - 1; };
    const K = shapes(put, index); K.verts = verts; K.on = (b) => { bone = b; return K; }; return K;
  }
  /** The shapes themselves, for whoever takes their corners: put(where, facing, colour, gloss) → its number (garage.js has another). */
  function shapes(put, index) {
    let count = 0; const first0 = put; put = (...a) => { count++; return first0(...a); };
    const K = {
      index,
      /** A turned shape about an upright line: rings [radius, height] from below, its section stretched; tilt leans it forward (rad); c: a colour, or one for each ring. */
      turned(o, rings, c, { n = 14, sx = 1, sz = 1, tilt = 0, roll = 0, gloss = .08, part = 1, from = 0 } = {}) {
        const C = Math.cos(tilt), S = Math.sin(tilt), Cr = Math.cos(roll), Sr = Math.sin(roll), at = (x, y, z) => { const X = x * C + y * S, Y = -x * S + y * C, Z = z * Cr - Y * Sr, Y2 = z * Sr + Y * Cr; return [X, Y2, Z]; }, first = [];
        rings.forEach(([r, y], j) => { const a = rings[Math.max(0, j - 1)], b = rings[Math.min(rings.length - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1]; first.push(count); for (let i = 0; i <= n; i++) { const t = from + i / n * TAU * part, x = Math.cos(t), z = Math.sin(t), q = at(x * r * sx, y, z * r * sz), m = at(x * dy, -dr, z * dy); put([o[0] + q[0], o[1] + q[1], o[2] + q[2]], m, Array.isArray(c) ? c[j] : c, gloss); } });
        for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) { const a = first[j - 1] + i, b = first[j] + i; index.push(a, b, a + 1, a + 1, b, b + 1); } return K;
      },
      ball(o, r, c, more = {}) { const m = more.m || 6, R = []; for (let j = 0; j <= m; j++) { const t = (j / m - .5) * Math.PI; R.push([Math.max(.0005, Math.cos(t)) * r[0], Math.sin(t) * r[1]]); } return K.turned(o, R, c, { sz: r[2] / r[0], n: 10, ...more }); },
      box(o, h, c, { yaw = 0, tilt = 0, gloss = .06 } = {}) {
        const C = Math.cos(yaw), S = Math.sin(yaw), Ct = Math.cos(tilt), St = Math.sin(tilt), at = (x, y, z) => { const X = x * Ct + y * St, Y = -x * St + y * Ct; return [X * C + z * S, Y, -X * S + z * C]; };
        for (const [n, a, b] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) { const N = at(...n), i = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const q = at(...[0, 1, 2].map((j) => (n[j] + a[j] * u + b[j] * v) * h[j])); return put([o[0] + q[0], o[1] + q[1], o[2] + q[2]], N, c, gloss); }); index.push(i[0], i[1], i[2], i[0], i[2], i[3]); } return K;
      },
      /** A sheet over a grid of points P[j][i], seen from both sides. */
      sheet(P, c, gloss = .05) {
        for (const side of [1, -1]) { const at = []; P.forEach((row, j) => at.push(row.map((p, i) => { const a = row[Math.max(0, i - 1)], b = row[Math.min(row.length - 1, i + 1)], d = P[Math.max(0, j - 1)][i], e = P[Math.min(P.length - 1, j + 1)][i], u = b.map((v, q) => v - a[q]), w = e.map((v, q) => v - d[q]); return put(p, [(u[1] * w[2] - u[2] * w[1]) * side, (u[2] * w[0] - u[0] * w[2]) * side, (u[0] * w[1] - u[1] * w[0]) * side], Array.isArray(c) ? c[j] : c, gloss); })));
          for (let j = 1; j < P.length; j++) for (let i = 1; i < P[0].length; i++) { const a = at[j - 1][i - 1], b = at[j - 1][i], d = at[j][i - 1], e = at[j][i]; if (side > 0) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e); } } return K;
      },
      /** A pigeon sitting: its feet at o, looking forward. */
      pigeon(o, s) {
        K.ball([o[0] - .01 * s, o[1] + .075 * s, o[2]], [.1 * s, .062 * s, .058 * s], 'dove', { tilt: -.28 }); K.ball([o[0] + .07 * s, o[1] + .135 * s, o[2]], [.034 * s, .06 * s, .034 * s], 'neck', { gloss: .5, tilt: .2 }); K.ball([o[0] + .088 * s, o[1] + .19 * s, o[2]], [.034 * s, .03 * s, .028 * s], 'dark');
        K.turned([o[0] + .118 * s, o[1] + .186 * s, o[2]], [[.009 * s, 0], [.0005, .026 * s]], 'pink', { n: 5, tilt: 1.75 }); for (const e of [1, -1]) { K.ball([o[0] + .1 * s, o[1] + .198 * s, o[2] + .023 * s * e], [.0065 * s, .0065 * s, .0065 * s], 'orange', { n: 6, m: 3 }); K.ball([o[0] - .035 * s, o[1] + .082 * s, o[2] + .046 * s * e], [.095 * s, .038 * s, .016 * s], 'dark', { tilt: -.3 }); K.box([o[0], o[1] + .012 * s, o[2] + .02 * s * e], [.004 * s, .016 * s, .004 * s], 'pink'); }
        return K.box([o[0] - .125 * s, o[1] + .04 * s, o[2]], [.05 * s, .006 * s, .026 * s], 'dark', { tilt: -.35 });
      },
    }; return K;
  }
  function worn(K, m, look) {
    const o = [m.cx, m.rim, 0], r = Math.max(.07, m.rx) + .009, z = (Math.max(.06, m.rz) + .009) / r, h = Math.max(.05, m.top - m.rim), A = { sz: z, n: 20 }, dome = (top, k = 1) => [0, .25, .5, .72, .88, .97, 1].map((t) => [Math.max(.001, r * k * Math.sqrt(1 - t * t * .999)), top * t]);
    K.on(1); const H = h + .022;
    const cap = {
      cap() { K.turned(o, dome(H), 'hat', A); const P = []; for (let j = 0; j <= 3; j++) P.push(Array.from({ length: 9 }, (_, i) => { const t = (i / 8 - .5) * 2.1, q = r * (.97 + .62 * j / 3 * Math.cos(t * .74)); return [o[0] + Math.cos(t) * q, o[1] + .012 - .022 * j / 3 - .018 * (t * t) * j / 3, Math.sin(t) * q * z]; })); K.sheet(P, 'hat2'); K.ball([o[0], o[1] + H, 0], [.011, .008, .011], 'hat2', { m: 3, n: 8 }); },
      beanie() { K.turned([o[0], o[1] - .02, 0], [[r * 1.02, 0], [r * 1.09, .01], [r * 1.09, .045], [r * 1.02, .055]], 'hat2', A); K.turned(o, dome(H + .035), 'hat', A); K.ball([o[0], o[1] + H + .05, 0], [.03, .028, .03], 'hat2'); },
      bowler() { K.turned(o, [[r * 1.42, .02], [r * 1.38, .004], [r * 1.02, 0], [r * 1.02, .03]], 'hat', A); K.turned(o, [[r * 1.035, .004], [r * 1.035, .03]], 'hat2', A); K.turned(o, dome(Math.max(.12, H)), 'hat', A); },
      top() { const T = Math.max(.2, H + .09); K.turned(o, [[r * 1.45, .024], [r * 1.38, .004], [r * 1.02, 0]], 'hat', { ...A, gloss: .3 }); K.turned(o, [[r * 1.02, 0], [r * .99, T * .4], [r * 1.08, T], [r * 1.0, T + .006], [.001, T + .006]], 'hat', { ...A, gloss: .3 }); K.turned(o, [[r * 1.035, .002], [r * 1.02, .042]], 'hat2', A); },
      cowboy() { const P = []; for (let j = 0; j <= 4; j++) P.push(Array.from({ length: 25 }, (_, i) => { const t = i / 24 * TAU, q = r * (1 + .82 * j / 4), s = Math.abs(Math.sin(t)); return [o[0] + Math.cos(t) * q * 1.08, o[1] + .004 + (.075 * s * s - .016 * Math.abs(Math.cos(t))) * (j / 4) ** 1.5, Math.sin(t) * q * z * .94]; })); K.sheet(P, 'hat'); const T = Math.max(.12, H + .02); K.turned(o, [[r * 1.02, 0], [r * .98, T * .55], [r * .82, T * .94], [r * .5, T], [.001, T * .84]], 'hat', A); K.turned(o, [[r * 1.035, .002], [r * 1.02, .026]], 'hat2', A); },
      hard() { K.turned(o, [[r * 1.24, -.004], [r * 1.22, .006], [r * 1.05, .012]], 'hat', { ...A, gloss: .5 }); K.turned(o, dome(H + .02, 1.05), 'hat', { ...A, gloss: .5 }); K.turned([o[0] + r * .1, o[1], 0], dome(H + .034, 1.02), 'hat2', { ...A, sz: z * .16, gloss: .5 }); },
      cone() { const T = .4; K.box([o[0], o[1] + .012, 0], [r * 1.42, .011, r * 1.42], 'orange', { gloss: .2 }); K.turned([o[0], o[1] + .02, 0], [[r * 1.02, 0], [r * .8, T * .28], [r * .8, T * .28], [r * .56, T * .52], [r * .56, T * .52], [r * .24, T], [.001, T]], ['orange', 'orange', 'white', 'white', 'orange', 'orange', 'orange'], { ...A, sz: 1, gloss: .2 }); },
      crown() { const T = .085; K.sheet([0, 1].map((j) => Array.from({ length: 33 }, (_, i) => { const t = i / 32 * TAU, q = r * (1.03 + .1 * j); return [o[0] + Math.cos(t) * q, o[1] + (j ? T * (i % 4 === 2 ? 1 : i % 4 === 0 ? .45 : .72) : 0), Math.sin(t) * q * z]; })), 'gold', .7); K.turned(o, [[r * 1.05, 0], [r * 1.07, .016]], 'gold', { ...A, gloss: .7 }); for (let i = 0; i < 8; i++) { const t = (i + .5) / 8 * TAU; K.ball([o[0] + Math.cos(t) * r * 1.13, o[1] + T, Math.sin(t) * r * 1.13 * z], [.009, .009, .009], i % 2 ? 'hat' : 'red', { n: 6, m: 4, gloss: .8 }); } },
      chef() { K.turned(o, [[r * 1.02, 0], [r * 1.03, .075]], 'white', A); K.turned([o[0], o[1] + .07, 0], [[r * 1.03, 0], [r * 1.4, .045], [r * 1.42, .1], [r * 1.1, .15], [.001, .165]], 'white', A); },
      phones() { const q = m.rz + .02, y = m.eye - .012; K.sheet([-.016, .016].map((x) => Array.from({ length: 15 }, (_, i) => { const t = i / 14 * Math.PI; return [o[0] - .01 + x, y + Math.sin(t) * (m.top - y + .016), Math.cos(t) * q]; })), 'black', .3); for (const e of [1, -1]) { K.ball([o[0] - .01, y, q * e], [.044, .05, .024], 'hat'); K.ball([o[0] - .01, y, (q + .014) * e], [.028, .032, .016], 'hat2', { gloss: .5 }); } },
      pigeon() { K.pigeon([o[0], m.top - .012, 0], 1.15); },
    }[look.cap]; if (cap) cap();
    const g = look.eyes, gx = m.brow + .012, gy = m.eye, gz = .034;
    if (g) {
      const frame = g === 'goggles' ? 'extra' : g === 'monocle' ? 'gold' : 'black', ring = (z0, w, hh, flat) => { const n = flat ? 4 : 14, a0 = flat ? Math.PI / 4 : 0, e = (t, k) => { const c = Math.cos(t), s = Math.sin(t), f = flat ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1; return [c * w * k * f, s * hh * k * f]; }, x = gx - Math.abs(z0) * .12, lens = [], rim = [[], []]; for (let i = 0; i <= n; i++) { const t = a0 + i / n * TAU; for (let j = 0; j < 2; j++) { const [u, v] = e(t, j ? 1.2 : .94); rim[j].push([x + .002, gy + v, z0 + u]); } const [u, v] = e(t, 1); lens.push([x, gy + v, z0 + u]); }
        K.sheet(rim, frame, .4); if (g === 'shades' || g === 'goggles') K.sheet([lens.map(() => [x, gy, z0]), lens], 'glass', .95); };
      if (g === 'monocle') { ring(gz, .021, .021); K.box([gx - .004, gy - .06, gz + .022], [.0012, .045, .0012], 'gold', { gloss: .6 }); }
      else { for (const e of [1, -1]) ring(gz * e, g === 'goggles' ? .031 : g === 'round' ? .022 : .028, g === 'goggles' ? .026 : g === 'round' ? .022 : .017, g === 'square' || g === 'shades'); K.box([gx + .002, gy + .004, 0], [.002, .003, .012], frame, { gloss: .4 });
        for (const e of [1, -1]) { const a = [gx - .006, gy + .004, .062 * e], b = [m.cx - .02, gy + .008, (m.rz + .004) * e], w = g === 'goggles' ? .012 : .0028; K.sheet([[a, b].map((q) => [q[0], q[1] - w, q[2]]), [a, b].map((q) => [q[0], q[1] + w, q[2]])], frame, .3); } }
    }
    K.on(0); const f = m.front, b = m.rear, c = m.chest, N = m.neck;
    const back = {
      pack() { K.ball([b - .085, c - .06, 0], [.1, .2, .15], 'extra', { n: 12 }); K.box([b - .165, c - .12, 0], [.03, .075, .09], 'extra2'); K.ball([b - .08, c + .13, 0], [.09, .05, .13], 'extra2'); for (const e of [1, -1]) K.sheet([-.018, .018].map((w) => [[b, c - .16, .1], [b, c + .1, .1], [(f + b) / 2, N - .025, .1], [f + .012, c + .06, .105], [f + .012, c - .08, .12], [(f + b) / 2, c - .17, .17]].map((q) => [q[0], q[1], (q[2] + w) * e])), 'extra2'); },
      cape() { const P = []; for (let j = 0; j <= 7; j++) P.push(Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1, t = j / 7; return [b + .035 - .03 * t - .17 * t * t + .11 * u * u * (1 - t) * 1.2 + .022 * t * Math.sin(u * 9 + 1), N + .015 - .035 * u * u - t * (N * .78), u * lerp(.13, .3, Math.sqrt(t))]; })); K.sheet(P, 'extra'); K.ball([f + .004, N - .05, 0], [.014, .014, .014], 'gold', { n: 8, m: 4, gloss: .7 }); },
      wings() { for (const e of [1, -1]) for (let q = 0; q < 3; q++) { const P = []; for (let j = 0; j <= 6; j++) { const t = j / 6, w = .1 * Math.sin(Math.min(1, t * 1.25 + .12) * Math.PI * .86) + .012; P.push([-1, 0, 1].map((u) => [b - .03 - .1 * t - .02 * q, c + .1 - q * .075 + .24 * t - .42 * t * t - u * w - .1 * q * t, e * (.03 + (.62 - .1 * q) * t)])); } K.sheet(P, q === 1 ? 'dark' : q ? 'white' : 'dove'); } },
      tank() { for (const e of [1, -1]) { K.turned([b - .07, c - .2, .062 * e], [[.03, 0], [.056, .02], [.056, .3], [.03, .335], [.012, .34], [.012, .36]], 'extra', { n: 12, gloss: .6 }); } K.box([b - .07, c - .04, 0], [.062, .012, .12], 'black'); },
      guitar() { K.turned([b - .05, c - .2, -.05], [[.001, -.026], [.15, -.026], [.15, .026], [.001, .026]], 'extra', { n: 18, tilt: Math.PI / 2, gloss: .5 }); K.turned([b - .05, c - .02, 0], [[.001, -.024], [.112, -.024], [.112, .024], [.001, .024]], 'extra', { n: 16, tilt: Math.PI / 2, gloss: .5 }); K.box([b - .072, c + .22, .075], [.009, .24, .02], 'brown'); K.box([b - .072, c + .48, .12], [.011, .05, .032], 'black'); K.sheet([-.02, .02].map((w) => [[b, c - .16, -.12], [f + .012, c - .02, -.06], [f + .012, c + .1, .06], [(f + b) / 2, N - .02, .11], [b, c + .1, .08]].map((q) => [q[0], q[1] + w, q[2]])), 'brown'); },
    }[look.back]; if (back) back();
    const nx = (f + b) / 2, extra = {
      scarf() { K.turned([nx + .012, N - .035, 0], [[.082, -.03], [.112, -.012], [.112, .024], [.08, .042]], 'extra', { sx: 1.05, n: 16 }); K.sheet(Array.from({ length: 6 }, (_, j) => [-1, 1].map((u) => [f + .022 + .008 * Math.sin(j * 2), N - .05 - j * .06, .05 + u * .036])), ['extra', 'extra', 'extra2', 'extra', 'extra2', 'extra']); },
      bow() { for (const e of [1, -1]) K.turned([f + .012, N - .062, .004 * e], [[.004, 0], [.026, .05]], 'extra', { n: 8, sx: .5, roll: -Math.PI / 2 * e }); K.ball([f + .015, N - .062, 0], [.012, .012, .01], 'extra2', { n: 6, m: 4 }); },
      tie() { K.sheet([[0, .014], [.03, .02], [.05, .012], [.28, .034], [.32, .001]].map(([y, w]) => [-1, 1].map((u) => [f + .014, N - .06 - y, u * w])), ['extra2', 'extra2', 'extra', 'extra', 'extra']); },
      medal() { K.sheet([-.012, .012].map((w) => [[f + .006, N - .045, -.075 + w], [f + .016, c - .02, w * .5], [f + .006, N - .045, .075 + w]]), 'extra'); K.turned([f + .016, c - .045, 0], [[.001, -.004], [.034, -.004], [.034, .004], [.001, .005]], 'gold', { tilt: Math.PI / 2, gloss: .8, n: 14 }); },
      pal() { K.pigeon([nx, m.shoulder + .042, .15], .95); },
    }[look.neck]; if (extra) extra();
  }

  function tailor(p, q, layer) {
    const L = tidy(q), T = L.tall, B = L.broad * (1 + .1 * L.belly), H = p.height, m = { ...measure(p), shoulder: p.shoulder[1] }, out = { ...p }, across = .102 * H, waist = lerp(p.hip[1], p.shoulder[1], .3), O = p.neck;
    const move = (x, y, z, b) => {
      const arm = b > 1 && b < 6, e = z < 0 ? -1 : 1, w = arm ? 1 + (B - 1) * .55 : b > 5 ? 1 + (B - 1) * .8 : B; let X = x * (b === 1 ? 1 : w), Z = arm ? e * across * B + (z - e * across) * w : b === 1 ? z : z * w;
      if (b === 0 && L.belly) { const t = Math.exp(-(((y - waist) / (.13 * H)) ** 2)); X += L.belly * t * (x > 0 ? .13 : .02) * (1 - .5 * Math.min(1, Math.abs(z) / .2)); Z *= 1 + .16 * L.belly * t; }
      if (b === 1) { const k = L.head; X = O[0] + (x - O[0]) * k; Z = z * k; return [X, O[1] * T + (y - O[1]) * k * (1 + (T - 1) * .3), Z]; }
      return [X, y * T, Z];
    };
    for (const k of ['hip', 'knee', 'ankle', 'elbow', 'shoulder']) out[k] = [p[k][0] * (k === 'elbow' || k === 'shoulder' ? 1 + (B - 1) * .55 : 1 + (B - 1) * .8), p[k][1] * T]; out.neck = [p.neck[0], p.neck[1] * T];
    out.height = H * T + (L.head - 1) * (m.top - m.neck); out.wide = across * B; const V0 = 1 - STRIP / 512, near = maker(layer), far = maker(layer); worn(near, m, L); worn(far, m, { ...L, eyes: '' });
    out.lods = p.lods.map((l, level) => {
      const add = level ? far : near, n = l.verts.length, V = new Float32Array(n + add.verts.length), I = new Uint16Array(l.index.length + add.index.length); V.set(l.verts); V.set(add.verts, n); I.set(l.index); for (let i = 0; i < add.index.length; i++) I[l.index.length + i] = add.index[i] + n / VERTEX;
      for (let i = 0; i < V.length; i += VERTEX) {
        const t = V[i + 10], w = V[i + 11], a = move(V[i], V[i + 1], V[i + 2], Math.floor(t / 16)); if (w > .002) { const b = move(V[i], V[i + 1], V[i + 2], t % 16); for (let j = 0; j < 3; j++) a[j] += (b[j] - a[j]) * w; }
        V[i] = a[0]; V[i + 1] = a[1]; V[i + 2] = a[2]; if (i < n) { V[i + 4] *= V0; V[i + 5] = layer; }
      }
      return { verts: V, index: I };
    });
    return out;
  }

  /* the picture */
  const luma = (r, g, b) => .299 * r + .587 * g + .114 * b;
  function map(p, px, S, fur = 0) { // fur: 1 where there are no clothes, 2 all over
    const N = S * S, out = new Uint8Array(N), m = measure(p), V = p.lods[0].verts, I = p.lods[0].index, BO = new Uint8Array(N).fill(255), Y = new Float32Array(N), Z = new Float32Array(N), F = new Float32Array(N);
    for (let q = 0; q < I.length; q += 3) { // whose each point is: which bone, how high, which way it faces
      const a = I[q] * VERTEX, b = I[q + 1] * VERTEX, c = I[q + 2] * VERTEX, ax = V[a + 3] * S, ay = V[a + 4] * S, bx = V[b + 3] * S, by = V[b + 4] * S, cx = V[c + 3] * S, cy = V[c + 4] * S, D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-6) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, cx)) + 1), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by, cy)) + 1), slack = 1.6 * Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - ax, cy - ay), Math.hypot(cx - bx, cy - by)) / Math.abs(D);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const v = ((x + .5 - ax) * (cy - ay) - (cx - ax) * (y + .5 - ay)) / D, w = ((bx - ax) * (y + .5 - ay) - (x + .5 - ax) * (by - ay)) / D, u = 1 - v - w, inside = u >= -.001 && v >= -.001 && w >= -.001, k = y * S + x; if (!inside && (BO[k] !== 255 || Math.min(u, v, w) < -Math.min(.6, slack))) continue;
        const o = u > v ? (u > w ? a : c) : v > w ? b : c; BO[k] = V[o + 11] > .5 ? V[o + 10] % 16 : Math.floor(V[o + 10] / 16); Y[k] = u * V[a + 1] + v * V[b + 1] + w * V[c + 1]; Z[k] = u * V[a + 2] + v * V[b + 2] + w * V[c + 2]; F[k] = u * V[a + 6] + v * V[b + 6] + w * V[c + 6];
      }
    }
    // The skin's colour: the middle one of the points about the nose and the cheeks.
    const S1 = [], S2 = [], S3 = []; for (let k = 0; k < N; k++) if (BO[k] === 1 && F[k] > .35 && Math.abs(Y[k] - m.nose[1]) < .028 && Math.abs(Z[k]) < .055) { const r = px[k * 4], g = px[k * 4 + 1], b = px[k * 4 + 2], l = luma(r, g, b); S1.push(l); S2.push((r - l) / (l + 12)); S3.push((b - l) / (l + 12)); }
    const mid = (L) => (L.length ? L.sort((a, b) => a - b)[L.length >> 1] : 0), l0 = mid(S1), r0 = mid(S2), b0 = mid(S3);
    const hand = p.elbow[1] - (p.shoulder[1] - p.elbow[1]) * .72;
    for (let k = 0; k < N; k++) {
      const b = BO[k]; if (b === 255) continue; if (fur > 1 || fur && (b !== 0 && b < 6 || b > 5 && Y[k] < p.knee[1] + .06)) { out[k] = 4; continue; }
      const r = px[k * 4], g = px[k * 4 + 1], bl = px[k * 4 + 2], l = luma(r, g, bl), d = Math.hypot((r - l) / (l + 12) - r0, ((bl - l) / (l + 12) - b0) * .8), skin = d < .13 && l > l0 * .42 && l < l0 * 1.75;
      if (b === 1) { const y = Y[k], face = F[k] > .3 && Math.abs(Z[k]) < .062; out[k] = Y[k] < m.neck - .03 ? (skin ? 5 : 1) : skin ? 5 : face && y > m.nose[1] - .055 && y < m.eye + .012 && (Math.abs(y - m.eye) < .017 || y < m.nose[1] - .012 && r - l > l * .16 + 4) ? 6 : 4; }
      else if (b === 8 || b === 11 || b > 5 && Y[k] < p.ankle[1] + .02) out[k] = 3;
      else if (b > 5) out[k] = skin && Y[k] < p.knee[1] + .1 ? 5 : 2;
      else if (b === 3 || b === 5) out[k] = Y[k] < hand || skin ? 5 : 1;
      else out[k] = Y[k] < p.hip[1] - .015 ? 2 : skin && (b === 0 ? Y[k] > p.shoulder[1] - .1 : true) ? 5 : 1;
    }
    // A stray point goes with its neighbours.
    const was = out.slice(); for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const k = y * S + x; if (!was[k] || was[k] === 6) continue; const n = [0, 0, 0, 0, 0, 0, 0]; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) n[was[k + j * S + i]]++; if (n[was[k]] < 4) { let best = was[k]; for (let q = 1; q < 6; q++) if (n[q] > n[best]) best = q; out[k] = best; } }
    return out;
  }
  function dye(px, S, M, q) {
    const L = tidy(q), want = [null, L.top, L.bottom, L.shoes, L.hair, L.skin].map((c) => c && hex(c)), sum = new Float64Array(6), n = new Uint32Array(6);
    for (let k = 0; k < M.length; k++) if (M[k] && M[k] < 6) { sum[M[k]] += luma(px[k * 4], px[k * 4 + 1], px[k * 4 + 2]); n[M[k]]++; }
    for (let k = 0; k < M.length; k++) { const c = want[M[k]]; if (!c) continue; const l = luma(px[k * 4], px[k * 4 + 1], px[k * 4 + 2]), a = sum[M[k]] / n[M[k]], t = clamp((l + 16) / (a + 16), .3, 1.75), up = Math.max(0, t - 1) * .5; for (let j = 0; j < 3; j++) { const v = (c[j] + 5) * Math.min(t, 1 + up); px[k * 4 + j] = clamp(v * .94 + px[k * 4 + j] * .06, 0, 255); } }
    return px;
  }
  /** The sixteen colours of the strip, in order: [r, g, b] each. */
  function strip(q) { const L = tidy(q), a = hex(L.hat || '#c2262e'), b = hex(L.extra || '#2c6fb3'), shade = (c) => (luma(...c) > 90 ? c.map((v) => v * .62) : c.map((v) => v * .7 + 62)); return CELL.map((c) => (c === 'hat' ? a : c === 'hat2' ? shade(a) : c === 'extra' ? b : c === 'extra2' ? shade(b) : hex(FIXED[c]))); }
  return { shapes, FIXED, COLOURS, HATS, GLASSES, BACKS, EXTRAS, SIZES, STRIP, CELLS, tidy, plain, measure, tailor, map, dye, strip };
});
