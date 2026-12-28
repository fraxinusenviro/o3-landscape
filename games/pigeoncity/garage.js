/* PIGEON CITY — THE GARAGE (3.5): how the vehicle one drives is changed: its paint and what is painted on it, its wheels and glass, how high it stands, what is
 * bolted to its roof, nose and tail, and how it is set up. It takes the parts planetdrive.js gives of a vehicle and gives them back made over.
 *   PigeonGarage.PAINTS, FINISHES, PATTERNS, TINTS, ROOFS, NOSES, TAILS, SETUPS    what there is to choose from: [id, name]
 *   PigeonGarage.tidy(fit), plain(fit)
 *   PigeonGarage.spec(id, spec, fit)      → the vehicle's numbers (planetdrive.js SPECS) as they then are: higher off the ground, quicker or surer of foot
 *   PigeonGarage.build(id, parts, spec, fit) → { body, wheels }: 13 floats a corner, as travelParts() gives them (x right, y up, z ahead)
 * Classic script; test/pigeonlooks.test.js. */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonGarage = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const WD = root.PigeonWardrobe || require('./wardrobe.js'), N = 13, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2;
  const PAINTS = ['#e9e6dc', '#9ba1a4', '#3b3e42', '#111315', '#7c1420', '#d8261c', '#f0641e', '#f5b400', '#8db52a', '#1d6b3c', '#1fa39a', '#1c55b8', '#16264f', '#5b2d86', '#e0609a', '#7b5a36'];
  const FINISHES = [['', 'As it came'], ['matt', 'Matt'], ['gloss', 'Gloss'], ['pearl', 'Metallic'], ['chrome', 'Chrome']], FINISH = { matt: [.12, 10, .02, 0], gloss: [1.1, 130, .34, 0], pearl: [1.25, 46, .46, 0], chrome: [1.3, 110, .92, 0] };
  const PATTERNS = [['', 'One colour'], ['stripes', 'Racing stripes'], ['two', 'Two-tone'], ['band', 'Side band'], ['hazard', 'Hazard'], ['droppings', 'Parked under a tree']];
  const TINTS = [['', 'As it came'], ['black', 'Blacked out'], ['blue', 'Blue'], ['gold', 'Gold mirror'], ['green', 'Bottle green']], TINT = { black: [.012, .012, .014], blue: [.03, .12, .3], gold: [.55, .36, .08], green: [.03, .16, .09] };
  const ROOFS = [['', 'Nothing'], ['bar', 'Light bar'], ['rack', 'Roof rack'], ['taxi', 'Taxi sign'], ['beacon', 'Beacon'], ['cone', 'Traffic cone'], ['board', 'Surfboard'], ['pigeon', 'Giant pigeon'], ['sofa', 'Sofa']];
  const NOSES = [['', 'Nothing'], ['bull', 'Bull bar'], ['lamps', 'Spot lamps'], ['horns', 'Antlers'], ['teeth', 'Teeth']], TAILS = [['', 'Nothing'], ['wing', 'Wing'], ['flag', 'Flag'], ['pipes', 'Stacks'], ['cans', 'Just married']];
  const SETUPS = [['', 'As it came', 'The way it left the works.'], ['sprint', 'Sprint', 'Quicker, and less sure of its corners.'], ['grip', 'Grip', 'Holds the road; a little slower.'], ['climb', 'Climb', 'Up anything, over anything, in no hurry.']], SETUP = { sprint: { power: 1.14, top: 1.1, grip: .92 }, grip: { grip: 1.16, top: .95 }, climb: { climb: 1.25, power: 1.08, top: .9, grip: 1.05 } };
  const SIZES = { lift: [0, .3], wheel: [.92, 1.3] }, hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
  function tidy(q) {
    const o = q && typeof q === 'object' ? q : {}, out = {}, num = (k, d) => (o[k] != null && Number.isFinite(Number(o[k])) ? clamp(Number(o[k]), ...SIZES[k]) : d); out.lift = num('lift', 0); out.wheel = num('wheel', 1);
    for (const k of ['paint', 'second', 'rim', 'trim', 'kit']) out[k] = typeof o[k] === 'string' && /^#[0-9a-f]{6}$/i.test(o[k]) ? o[k].toLowerCase() : null;
    for (const [k, L] of [['finish', FINISHES], ['pattern', PATTERNS], ['tint', TINTS], ['roof', ROOFS], ['nose', NOSES], ['tail', TAILS], ['setup', SETUPS]]) out[k] = L.some((e) => e[0] === o[k]) ? o[k] : ''; return out;
  }
  const plain = (q) => { const a = tidy(q), b = tidy(null); return Object.keys(b).every((k) => k === 'second' || k === 'kit' || a[k] === b[k]); };
  /** How much higher the body stands: the wheels' own growth, and the springs. */
  const raised = (spec, L) => spec.WR * (L.wheel - 1) + L.lift;
  function spec(id, S, q) {
    const L = tidy(q), up = raised(S, L), k = SETUP[L.setup] || {}, out = { ...S, WR: S.WR * L.wheel, eye: [S.eye[0], S.eye[1] + up, S.eye[2]], cam: [S.cam[0] + up * .8, S.cam[1] + (L.roof === 'pigeon' || L.roof === 'sofa' ? .6 : 0) + up] };
    for (const n in k) out[n] = S[n] * k[n]; if (S.rider) { const y = (p) => [p[0], p[1] + up, p[2]]; out.rider = { ...S.rider, hip: y(S.rider.hip), feet: S.rider.feet.map(y), grips: S.rider.grips.map(y) }; } return out;
  }
  /* where things are bolted: measured off the body itself */
  function measure(V, S) {
    const top = (z, half = .4, by = .16) => { let y = 0; for (let i = 0; i < V.length; i += N) if (Math.abs(V[i + 2] - z) < by && Math.abs(V[i]) < half) y = Math.max(y, V[i + 1]); return y; }; let front = 0, rear = 0, high = 0, wide = 0;
    for (let i = 0; i < V.length; i += N) { front = Math.max(front, V[i + 2]); rear = Math.min(rear, V[i + 2]); high = Math.max(high, V[i + 1]); wide = Math.max(wide, Math.abs(V[i])); }
    return { top, front, rear, high, wide };
  }
  const MOUNT = { raptor: { roof: [-.2, .62, .82], nose: 1.02, tail: [-2.55, .72, 1.4], bonnet: 2.1, bed: -1.25 }, wrx: { roof: [-.42, .5, .62], nose: .56, tail: [-1.95, .72, .92], bonnet: 1.55, bed: -1.9 }, atv: { roof: [-.84, .3, .3], nose: .72, tail: [-1.05, .42, .55], bonnet: .9, bed: -1 } };
  const COL = Object.fromEntries(Object.entries(WD.FIXED).map(([k, v]) => [k, hex(v)])), LOOK = { lamp: [[1, .98, .88], [1.2, 120, .5, .75]], ember: [[1, .45, .04], [1, 90, .4, .7]], sign: [[1, .82, .2], [.6, 60, .1, .5]], steel: [[.62, .64, .66], [1, 55, .55, 0]], black: [[.06, .062, .066], [.4, 24, .1, 0]], bone: [[.86, .8, .66], [.4, 26, .05, 0]] };

  function build(id, parts, S, q) {
    const L = tidy(q), up = raised(S, L), M = MOUNT[id] || MOUNT.raptor, m = measure(parts.body, S), tone = L.finish && FINISH[L.finish], P1 = L.paint && hex(L.paint), P2 = hex(L.second || '#f2efe6'), rim = L.rim && hex(L.rim), trim = L.trim && hex(L.trim), tint = L.tint && TINT[L.tint], out = [];
    const painted = (V, i) => V[i + 10] === 90 && Math.abs(V[i + 3] - S.paint[0]) + Math.abs(V[i + 4] - S.paint[1]) + Math.abs(V[i + 5] - S.paint[2]) < .02, waist = id === 'atv' ? .82 : id === 'wrx' ? .74 : 1.18, roof = m.high;
    /** What of the paint is in the second colour, by where it is; and the planes at which one ends and the other begins, so that the edge is clean. */
    const PL = { stripes: { cut: [[0, -.3], [0, -.08], [0, .08], [0, .3]], second: (x) => Math.abs(x) > .08 && Math.abs(x) < .3 }, two: { cut: [[1, waist]], second: (x, y) => y < waist }, band: { cut: [[1, waist - .1], [1, waist + .02], [1, waist + .06], [1, waist + .09]], second: (x, y) => y > waist - .1 && y < waist + .02 || y > waist + .06 && y < waist + .09 },
      hazard: { cut: Array.from({ length: 27 }, (_, i) => [3, (i - 13) * .34]), second: (x, y, z) => Math.floor((y + z) / .34 + 100) % 2 === 0 }, droppings: null }[L.pattern];
    const at = (p, a) => (a === 3 ? p[1] + p[2] : p[a]);
    const emit = (T, c, f) => { for (const p of T) out.push(p[0], p[1] + up, p[2], c[0], c[1], c[2], p[3], p[4], p[5], f[0], f[1], f[2], f[3]); };
    /** A triangle cut in two along a plane → the pieces. */
    const cut = (T, [a, v]) => { const s = T.map((p) => at(p, a) - v); if (s.every((d) => d >= -1e-4) || s.every((d) => d <= 1e-4)) return [T]; const A = [], B = []; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; (s[i] >= 0 ? A : B).push(T[i]); if (s[i] * s[j] < 0) { const t = s[i] / (s[i] - s[j]), p = T[i].map((u, k) => u + (T[j][k] - u) * t); A.push(p); B.push(p); } } const fan = (Q) => Q.slice(2).map((_, i) => [Q[0], Q[i + 1], Q[i + 2]]); return [...fan(A), ...fan(B)]; };
    const V = parts.body;
    for (let i = 0; i < V.length; i += N * 3) {
      const T = [0, 1, 2].map((k) => { const o = i + k * N; return [V[o], V[o + 1], V[o + 2], V[o + 6], V[o + 7], V[o + 8]]; }), g = V[i + 10]; let c = [V[i + 3], V[i + 4], V[i + 5]], f = [V[i + 9], g, V[i + 11], V[i + 12]];
      if (painted(V, i)) { f = tone || f; c = P1 || c; if (PL) { let Q = [T]; for (const k of PL.cut) Q = Q.flatMap((t) => cut(t, k)); for (const t of Q) { const w = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3), second = PL.second(...w) && (L.pattern !== 'stripes' || Math.max(...t.map((p) => Math.abs(p[4]))) > .16 || Math.abs(w[2]) > Math.abs(m.front) * .8); emit(t, second ? P2 : c, f); } continue; } }
      else if (g === 160 && tint) { c = tint; f = [1.4, 160, L.tint === 'gold' ? .95 : .85, 0]; } else if (g === 55 && rim && id !== 'atv') c = rim.map((v) => v * clamp((c[0] + c[1] + c[2]) / 1.5, .55, 1.15)); else if (g === 18 && trim) c = trim.map((v) => v * .9);
      emit(T, c, f);
    }
    /* what is bolted on: the wardrobe's shapes, which have x ahead and z to the right */
    const kit = hex(L.kit || '#d8261c'), points = [], index = [], K = WD.shapes((p, n, c, gloss) => { points.push([p[2], p[1], p[0], n[2], n[1], n[0], c, gloss]); return points.length - 1; }, index);
    const R = ([z, w, l]) => { const y = m.top(z, w * .6) - .01; return [z, y, w, l]; }, [rz, ry, rw, rl] = R(M.roof);
    ({
      bar() { K.box([rz + rl * .55, ry + .07, 0], [.05, .045, rw], 'black'); for (let i = 0; i < 6; i++) K.box([rz + rl * .55 + .05, ry + .07, (i - 2.5) * rw / 3.1], [.012, .034, rw / 7.2], 'lamp'); for (const e of [1, -1]) K.box([rz + rl * .55 - .02, ry + .02, rw * .8 * e], [.02, .04, .02], 'black'); },
      rack() { for (const e of [1, -1]) { K.box([rz, ry + .09, rw * e], [rl, .016, .016], 'black'); for (const x of [-1, 0, 1]) K.box([rz + rl * .9 * x, ry + .045, rw * e], [.018, .055, .018], 'black'); } for (let i = 0; i < 6; i++) K.box([rz + rl * (i / 2.5 - 1) * .96, ry + .09, 0], [.018, .01, rw], 'black'); K.box([rz + rl * .4, ry + .24, rw * .35], [rl * .3, .14, rw * .42], 'kit', { gloss: .3 }); K.box([rz + rl * .4, ry + .24, rw * .35], [rl * .31, .012, rw * .43], 'steel'); K.box([rz - rl * .35, ry + .21, -rw * .2], [rl * .4, .11, rw * .5], 'brown'); K.turned([rz - rl * .4, ry + .21, rw * .62], [[.001, -rl * .4], [.1, -rl * .4], [.1, rl * .4], [.001, rl * .4]], 'neck', { tilt: Math.PI / 2, n: 12 }); },
      taxi() { K.box([rz + rl * .2, ry + .03, 0], [.09, .03, .2], 'black'); K.box([rz + rl * .2, ry + .14, 0], [.07, .085, .28], 'sign'); for (const e of [1, -1]) for (let i = 0; i < 8; i++) K.box([rz + rl * .2 + .072 * e, ry + (i % 2 ? .07 : .09), (i - 3.5) * .068], [.003, .01, .034], 'black'); },
      beacon() { K.turned([rz + rl * .3, ry, 0], [[.12, 0], [.12, .03], [.09, .035]], 'black', { n: 14 }); K.turned([rz + rl * .3, ry + .035, 0], [[.088, 0], [.085, .1], [.05, .15], [.001, .16]], 'ember', { n: 14 }); },
      cone() { const s = id === 'atv' ? .8 : 1.25; K.box([rz, ry + .025 * s, 0], [.24 * s, .025 * s, .24 * s], 'black'); K.turned([rz, ry + .05 * s, 0], [[.18 * s, 0], [.135 * s, .22 * s], [.135 * s, .22 * s], [.09 * s, .42 * s], [.09 * s, .42 * s], [.04 * s, .7 * s], [.001, .7 * s]], ['orange', 'orange', 'white', 'white', 'orange', 'orange', 'orange'], { n: 18 }); },
      board() { const P = []; for (let j = 0; j <= 12; j++) { const t = j / 6 - 1, w = .27 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), .6) + .004; P.push([-1, -.18, .18, 1].map((u) => [rz + t * Math.max(1.05, rl * 1.35), ry + .13 + .16 * Math.max(0, t) ** 3, u * w])); } K.sheet(P, Array.from({ length: 13 }, (_, j) => (j > 3 && j < 6 ? 'white' : 'kit')), .6); K.box([rz - Math.max(1.05, rl * 1.35) * .8, ry + .2, 0], [.07, .07, .006], 'black'); for (const x of [.5, -.5]) K.box([rz + rl * x, ry + .06, 0], [.02, .06, rw * .8], 'black'); },
      pigeon() { K.pigeon([rz, ry - .02, 0], id === 'atv' ? 4 : 7.5); },
      sofa() { const w = Math.max(.45, rw * .95), d = Math.min(.42, rl * .7); K.box([rz, ry + .17, 0], [d, .13, w], 'kit'); K.box([rz - d * .85, ry + .42, 0], [.12, .3, w], 'kit'); for (const e of [1, -1]) { K.box([rz, ry + .28, (w + .08) * e], [d, .2, .09], 'kit'); K.box([rz + .05, ry + .33, w * .48 * e], [d * .85, .05, w * .46], 'kit2'); for (const x of [1, -1]) K.box([rz + d * .85 * x, ry + .02, w * e], [.03, .04, .03], 'brown'); } },
    }[L.roof] || (() => {}))();
    const F = m.front, ny = M.nose, nw = Math.min(.74, m.wide * .62);
    ({
      bull() { const a = id === 'atv' ? .6 : 1, h = .26 * a; for (const e of [1, -1]) { K.box([F + .07, ny, nw * .52 * e], [.028, h * 1.25, .028], 'steel'); K.box([F + .03, ny, nw * .96 * e], [.05, h * .8, .026], 'steel'); K.box([F - .06, ny - h * .7, nw * .52 * e], [.15, .03, .03], 'black'); } for (const y of [h * .82, 0, -h * .82]) K.box([F + .07, ny + y, 0], [.026, .026, nw], 'steel'); },
      lamps() { const s = id === 'atv' ? .07 : .1; K.box([F + .03, ny - s * 1.2, 0], [.02, .02, nw * .85], 'black'); for (const x of id === 'atv' ? [-.5, .5] : [-.75, -.25, .25, .75]) { K.turned([F + .03, ny, nw * x], [[.001, -.05], [s * .8, -.04], [s, .03], [s * .94, .035]], 'black', { tilt: Math.PI / 2, n: 16 }); K.turned([F + .03, ny, nw * x], [[s * .93, .03], [s * .5, .045], [.001, .05]], 'lamp', { tilt: Math.PI / 2, n: 16 }); } },
      horns() { const y = m.top(M.bonnet, .4) - .02, s = id === 'atv' ? .6 : 1; K.ball([M.bonnet, y + .03 * s, 0], [.1 * s, .07 * s, .12 * s], 'brown'); for (const e of [1, -1]) { let p = [M.bonnet, y + .05 * s, .07 * s * e], pts = [p]; for (let i = 1; i <= 6; i++) { p = [p[0] - .012 * s, p[1] + (.03 + .022 * i) * s, p[2] + (.13 - .02 * i) * s * e]; pts.push(p); } const rod = (a, b, r) => { const n = 5, Q = [a, b].map((o, j) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * TAU; return [o[0] + Math.cos(t) * r * (1 - j * .25), o[1] + Math.sin(t) * r * .7 * (1 - j * .25), o[2] + Math.sin(t) * r * .7 * (1 - j * .25) * -e]; })); K.sheet(Q, 'bone', .3); }; for (let i = 1; i < pts.length; i++) rod(pts[i - 1], pts[i], (.03 - .003 * i) * s); for (const i of [2, 3, 4, 5]) rod(pts[i], [pts[i][0] + .05 * s, pts[i][1] + .17 * s, pts[i][2] + .015 * e * s], .014 * s); } },
      teeth() { const w = nw * .9, h = id === 'atv' ? .07 : .11; K.box([F - .01, ny - .02, 0], [.03, h * 1.5, w], 'mouth'); for (let i = 0; i < 9; i++) for (const e of [1, -1]) { const z = (i - 4) * w / 4.6 + (e > 0 ? 0 : w / 9.2), y = ny - .02 + e * h * 1.5; K.sheet([[[F + .025, y, z - w / 10], [F + .025, y, z + w / 10]], [[F + .055, y - e * h * 1.35, z], [F + .055, y - e * h * 1.35, z + .002]]], 'bone', .5); } },
    }[L.nose] || (() => {}))();
    const [tz, tw] = M.tail, ty = Math.max(m.top(tz, .5, .3), M.tail[2]) - .02;
    ({
      wing() { const h = id === 'atv' ? .5 : id === 'wrx' ? .3 : .42; for (const e of [1, -1]) { K.box([tz, ty + h * .5, tw * .7 * e], [.06, h * .52, .014], 'black'); K.box([tz - .05, ty + h, tw * 1.12 * e], [.2, .11, .012], 'kit'); } K.box([tz - .05, ty + h, 0], [.17, .016, tw * 1.12], 'kit', { tilt: .17, gloss: .7 }); },
      flag() { K.box([M.bed, ty + .8, tw * .8], [.012, .9, .012], 'steel'); const P = []; for (let j = 0; j <= 8; j++) P.push([0, 1, 2, 3].map((i) => [M.bed - .02 - j * .11, ty + 1.68 - i * .17 - j * .012, tw * .8 + .05 * Math.sin(j * 1.1) * j / 8])); K.sheet(P, Array.from({ length: 9 }, (_, j) => (j > 2 && j < 6 ? 'white' : 'kit'))); K.ball([M.bed, ty + 1.72, tw * .8], [.025, .025, .025], 'gold', { n: 8, m: 4 }); },
      pipes() { const x = id === 'raptor' ? -1.22 : id === 'wrx' ? -1.5 : -.95, h = id === 'raptor' ? 1.35 : .85, y = id === 'raptor' ? 1.05 : id === 'wrx' ? .8 : .7; for (const e of [1, -1]) { K.turned([x, y, tw * .98 * e], [[.055, 0], [.055, h * .9], [.065, h], [.05, h], [.05, h - .1]], 'steel', { n: 12, tilt: -.1 }); } },
      cans() { for (let i = 0; i < 5; i++) { const x = m.rear - .35 - .22 * i, z = (i % 2 ? .18 : -.2) + .05 * i; K.turned([x, .045 - up, z], [[.001, -.05], [.04, -.05], [.04, .05], [.001, .05]], i % 2 ? 'steel' : 'kit', { n: 10, roll: Math.PI / 2 }); K.sheet([[m.rear + .05, .5, z * .4], [x, .06 - up, z]].map((p) => [[p[0], p[1], p[2] - .004], [p[0], p[1], p[2] + .004]]), 'white'); } K.box([m.rear - .02, id === 'atv' ? .8 : id === 'wrx' ? 1.02 : 1.15, 0], [.01, .1, .34], 'white'); for (const z of [-.2, -.07, .07, .2]) K.box([m.rear - .035, id === 'atv' ? .8 : id === 'wrx' ? 1.02 : 1.15, z], [.004, .04, .035], 'kit'); },
    }[L.tail] || (() => {}))();
    if (L.pattern === 'droppings') { let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 26; i++) { const z = m.rear + .3 + (m.front - m.rear - .6) * r(), x = (r() * 2 - 1) * m.wide * .62, y = m.top(z, 9, .12); let t = 0; for (let k = 0; k < V.length; k += N) if (Math.abs(V[k] - x) < .09 && Math.abs(V[k + 2] - z) < .09) t = Math.max(t, V[k + 1]); if (t < y * .4) continue; const q2 = .03 + .06 * r() ** 2; K.turned([z, t + .004, x], [[q2 * 1.5, 0], [q2, .004], [.001, .007]], 'white', { n: 9, sx: .8 + r(), gloss: .3 }); K.turned([z + q2 * .2, t + .009, x], [[q2 * .4, 0], [.001, .004]], 'dark', { n: 7 }); } }
    const paintOf = (c) => (c === 'kit' ? [kit, [.7, 60, .16, 0]] : c === 'kit2' ? [kit.map((v) => v * .72 + .05), [.3, 20, .05, 0]] : c === 'mouth' ? [[.16, .01, .015], [.5, 30, .1, 0]] : LOOK[c] || [COL[c], null]);
    for (let i = 0; i < index.length; i += 3) for (const k of [0, 2, 1]) { const p = points[index[i + k]], [c, f] = paintOf(p[6]), g = p[7], F2 = f || [.2 + g, 14 + 90 * g, .04 + g * .4, 0], l = Math.hypot(p[3], p[4], p[5]) || 1; out.push(p[0], p[1] + up, p[2], c[0], c[1], c[2], p[3] / l, p[4] / l, p[5] / l, F2[0], F2[1], F2[2], F2[3]); }
    const wheels = parts.wheels.map((w) => {
      const D = new Float32Array(w.data), k = L.wheel; for (let i = 0; i < D.length; i += N) { D[i] *= 1 + (k - 1) * .6; D[i + 1] *= k; D[i + 2] *= k; if (rim && D[i + 10] === 55) { const l = clamp((D[i + 3] + D[i + 4] + D[i + 5]) / 1.4, .5, 1.15); D[i + 3] = rim[0] * l; D[i + 4] = rim[1] * l; D[i + 5] = rim[2] * l; } }
      return { c: [w.c[0] + Math.sign(w.c[0]) * (k - 1) * .1, w.c[1] + S.WR * (k - 1), w.c[2]], data: D };
    });
    return { body: new Float32Array(out), wheels };
  }
  return { PAINTS, FINISHES, PATTERNS, TINTS, ROOFS, NOSES, TAILS, SETUPS, SIZES, tidy, plain, spec, build, measure };
});
