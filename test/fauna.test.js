/* 4.7: the small wild animals (wildlife.js): each kind at its hour and in its place, and what it does when one comes near; and the
 * lichens and mosses on bark, roofs, walls and kerbs: more in the shade and the wet, the sensitive ones gone where the air is foul. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..');
const WL = require('../wildlife.js'), AU = require('../audio.js'), NK = require('../naturekit.js'), I = require('../island.js'), W = require('../cityworks.js'), T = require('../islandtravel.js');
globalThis.OzoneCityWorks = W;
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
// A small country: a pond to the east (x > 40), a park with trees to the west, paving with a road through it between, lawn and flowers by the pond.
const TREES = []; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) if ((i * 7 + j * 13 + 91) % 4 === 0) TREES.push({ x: i * 8 - 62, y: 0, z: j * 8, h: 9 + ((i + j + 12) & 3) * 2, d: 'park' });
const land = (o = {}) => ({
  at: (x, z) => ({ y: x > 40 ? 0 : .3, k: x > 40 ? (o.salt ? 'sea' : 'water') : x < -34 ? 'turf' : Math.abs(z) < 6 ? 'road' : x < -4 ? 'paved' : (Math.floor(x / 9) + Math.floor(z / 9)) % 2 ? 'turf' : 'meadow', d: x < -34 ? 'park' : x < -4 ? 'centre' : 'park' }),
  trees: (x, z, r) => TREES.concat([{ x: 12, y: .3, z: 30, h: 12, d: 'park' }, { x: 0, y: .3, z: -36, h: 10, d: 'park' }]).filter((t) => Math.hypot(t.x - x, t.z - z) < r),
  props: () => [{ x: -30, z: 20, kind: 'bench' }, { x: -24, z: -26, kind: 'dumpster' }, { x: -20, z: 30, kind: 'planter' }], lamps: () => [[-22, 5.9, 12], [-22, 5.9, -30]],
});
const run = (hour, o = {}, secs = 120, eye = [0, 1.7, 0], seed = 5) => { const L = WL.life(land(o), seeded(seed)), ev = {}; for (let i = 0; i < secs * 20; i++) { L.update(.05, eye, { hour, ...o }); for (const e of L.events) ev[e.kind] = (ev[e.kind] || 0) + 1; } L.ev = ev; return L; };

test('the hours are the ones that are heard: birds with the birdsong, frogs and the owl with theirs', () => {
  for (let h = 0; h < 24; h += .5) { const c = WL.clock(h), a = AU.ambience({ hour: h, season: 'spring', wet: 1, trees: true, wind: 0 }), S = WL.SPECIES;
    if (a.birds < .02) for (const k of ['thrush', 'tit', 'sparrow', 'woodpecker']) assert.ok(S[k].when(c) < .15, k + ' at ' + h); else if (a.birds > .3) assert.ok(S.tit.when(c) > .15 && S.thrush.when(c) > .15, 'songbirds at ' + h);
    if (a.owl > .9) assert.ok(S.owl.when(c) > .9); if (a.owl < .05) assert.ok(S.owl.when(c) < .15, 'owl at ' + h);
    if (a.frogs > .8) assert.ok(S.frog.when(c) > .5, 'frogs at ' + h);
    for (const k in S) { const v = S[k].when(c); assert.ok(v >= 0 && v <= 1.0001 && Number.isFinite(v), k); }
  }
  const noon = WL.clock(13), wet = WL.clock(13, { rain: 1 }), S = WL.SPECIES;
  for (const k of ['butterfly', 'bee', 'dragonfly', 'snake', 'turtle', 'hawk', 'swallow', 'ant']) { assert.ok(S[k].when(noon) > .3, k); assert.ok(S[k].when(wet) < .1, k + ' in the rain'); }
  assert.ok(S.frog.when(wet) > S.frog.when(noon) && S.thrush.when(wet) > S.thrush.when(noon)); // rain brings these out
  for (const k of ['moth', 'bat', 'rat', 'owl']) { assert.ok(S[k].when(noon) < .05, k); assert.ok(S[k].when(WL.clock(23)) > .4, k); }
  assert.ok(S.firefly.when(WL.clock(21.5)) > .6 && S.firefly.when(WL.clock(3)) < .05 && S.firefly.when(WL.clock(21.5, { season: 'autumn' })) === 0);
  assert.ok(S.starling.when(WL.clock(19.5)) > .8 && S.starling.when(noon) < .01); assert.ok(S.midge.when(WL.clock(19.2)) > .7 && S.midge.when(WL.clock(19.2, { wind: 1 })) < .25);
  assert.ok(S.swift.when(WL.clock(19)) > S.swift.when(noon));
});

test('each in its place: by day, at dusk and at night there are different animals about, and all of it is finite', () => {
  const noon = run(13).census(), dusk = run(19.4).census(), night = run(23.5).census();
  for (const k of ['tit', 'duck', 'heron', 'frog', 'turtle', 'butterfly', 'dragonfly', 'bee', 'snake', 'swallow', 'thrush', 'squirrel', 'woodpecker', 'hawk']) assert.ok(noon[k] > 0, k + ' at noon: ' + JSON.stringify(noon));
  for (const k of ['owl', 'moth', 'bat', 'rat', 'firefly', 'midge', 'starling']) assert.ok(!noon[k], k + ' at noon');
  for (const k of ['midge', 'swallow', 'bat', 'starling']) assert.ok(dusk[k] > 0, k + ' at dusk: ' + JSON.stringify(dusk));
  for (const k of ['owl', 'moth', 'bat', 'rat', 'frog']) assert.ok(night[k] > 0, k + ' at night: ' + JSON.stringify(night));
  for (const k of ['butterfly', 'bee', 'snake', 'turtle', 'hawk', 'swallow', 'tit', 'thrush', 'squirrel']) assert.ok(!night[k], k + ' at night');
  assert.ok(run(21.6).census().firefly > 0);
  for (const h of [6, 13, 19.4, 23.5]) { const L = run(h, {}, 60, [0, 1.7, 0], 9); assert.ok(L.list.length < 140); for (const a of L.list) assert.ok(a.p.every(Number.isFinite) && Number.isFinite(a.h) && Number.isFinite(a.pitch), a.sp + ' ' + a.st); }
});

test('where they are: water birds on the water, frogs and the heron at its edge, moths at the lamps, a snake on paving next to cover', () => {
  const L = run(13), w = land(), of = (k) => L.list.filter((a) => a.sp === k);
  for (const a of of('duck')) if (a.st === 'swim') assert.equal(w.at(a.p[0], a.p[2]).k, 'water');
  for (const a of of('frog')) if (a.st === 'sit') assert.ok(a.p[0] <= 40.5 && a.p[0] > 30, 'a frog sits at the margin: ' + a.p[0]);
  for (const a of of('heron')) if (a.st === 'stand') assert.ok(Math.abs(a.p[0] - 40) < 4);
  for (const a of of('turtle')) assert.ok(a.p[0] > 40 && a.p[0] < 44, 'on the log');
  assert.ok(L.list.some((a) => a.form === 'log'));
  for (const a of of('snake')) if (a.st === 'bask') { assert.ok(w.at(a.p[0], a.p[2]).k === 'paved'); const c = a.g.site; assert.ok(['turf', 'meadow', 'wood', 'marsh'].includes(w.at(c.cx, c.cz).k) && Math.hypot(c.cx - c.x, c.cz - c.z) < 4); }
  for (const a of of('bee')) assert.ok(Math.hypot(a.p[0] - a.g.at[0], a.p[2] - a.g.at[1]) < 4);
  for (const a of of('squirrel')) assert.equal(a.tree.d, 'park'); for (const a of of('hawk')) assert.ok(a.p[1] > 25, 'a hawk is high');
  const N = run(23.5); for (const a of N.list.filter((q) => q.sp === 'moth')) assert.ok(Math.hypot(a.p[0] + 22, a.p[2] - a.g.at[1]) < 3.5 && Math.abs(a.p[1] - 5.9) < 2.2, 'a moth keeps to its lamp');
  for (const a of N.list.filter((q) => q.sp === 'rat')) assert.ok(Math.hypot(a.p[0] + 24, a.p[2] + 26) < 8);
  // Salt water: no frogs, no turtles, no dragonflies, no ducks.
  const S = run(13, { salt: true }).census(); for (const k of ['frog', 'turtle', 'dragonfly', 'duck', 'midge']) assert.ok(!S[k], k + ' by the sea');
});

test('when one comes near: frogs jump in, turtles slide off the log, the snake goes for cover, the heron flies, songbirds go up into the trees', () => {
  const L = run(13), eye = [0, 1.7, 0], step = (n, at, noise = 3.4) => { for (let i = 0; i < n; i++) { L.update(.05, at, { hour: 13, noise }); for (const e of L.events) L.ev[e.kind] = (L.ev[e.kind] || 0) + 1; } }, of = (k) => L.list.filter((a) => a.sp === k);
  const frog = of('frog').find((a) => a.st === 'sit'); assert.ok(frog); L.ev = {}; step(40, [frog.p[0] - 1, 1.7, frog.p[2]]); assert.ok(frog.hid && frog.st === 'hid' && L.ev.plop > 0, 'the frog is in the water');
  step(20 * 50, eye); assert.ok(!frog.hid, 'and comes out again when it is quiet');
  const turtle = of('turtle')[0]; step(60, [turtle.p[0] - 3, 1.7, turtle.p[2]]); assert.ok(of('turtle').every((a) => a.hid), 'the turtles are off the log');
  const snake = of('snake').find((a) => a.st === 'bask'); assert.ok(snake); const c = snake.g.site; step(8, [snake.p[0] + 2, 1.7, snake.p[2]]); assert.equal(snake.st, 'flee'); assert.ok(snake.open === 1, 'it goes as a wave'); step(100, [snake.p[0] + 2, 1.7, snake.p[2]]); assert.ok(snake.hid && Math.hypot(snake.p[0] - c.cx, snake.p[2] - c.cz) < .3, 'into the grass');
  { const H = run(13), heron = H.list.find((q) => q.sp === 'heron'), y0 = heron.p[1], at = [heron.p[0] - 15, 1.7, heron.p[2]]; assert.equal(heron.st, 'stand'); assert.ok(Math.hypot(heron.p[0], heron.p[2]) > 24); for (let i = 0; i < 4; i++) H.update(.05, at, { hour: 13 }); assert.equal(heron.st, 'fly'); for (let i = 0; i < 60; i++) H.update(.05, at, { hour: 13 }); assert.ok(heron.p[1] > y0 + 1.5 && heron.open > .8 && Math.hypot(heron.p[0] - at[0], heron.p[2] - at[2]) > 20, 'a heron will not be walked up to'); }
  const tits = of('tit'); if (tits.length) for (const a of tits) assert.ok(a.p[1] > 2.5 || a.st === 'fly', 'a tit keeps to the crowns');
  // A woodpecker and a squirrel put the trunk between themselves and whoever comes.
  for (const k of ['woodpecker', 'squirrel']) { const a = of(k).find((q) => q.st === 'cling'); if (!a) continue; const t = a.tree, at = [t.x + 5, 1.7, t.z]; step(40, at); if (a.st !== 'cling' || a.tree !== t) continue; assert.ok(Math.cos(a.th) < -.5, k + ' is behind the trunk'); assert.ok(Math.abs(a.pitch - Math.PI / 2) < .2, 'head up'); }
  // A car is minded from further off than a walker.
  const A = run(13, {}, 120, [0, 1.7, 0], 3), B = run(13, {}, 120, [0, 1.7, 0], 3), d1 = A.list.find((a) => a.sp === 'duck'); if (d1) { const at = [d1.p[0] - 12, 1.7, d1.p[2]]; for (let i = 0; i < 30; i++) { A.update(.05, at, { hour: 13, noise: 3.4 }); B.update(.05, at, { hour: 13, noise: 14 }); } assert.ok(B.list.filter((a) => a.sp === 'duck' && a.st === 'fly').length >= A.list.filter((a) => a.sp === 'duck' && a.st === 'fly').length); }
});

test('their hour passes and they go: the day’s animals are gone by night without a jump, and those left far behind are let go', () => {
  const L = run(13), n0 = L.list.length; assert.ok(n0 > 20); for (let i = 0; i < 20 * 90; i++) L.update(.05, [0, 1.7, 0], { hour: 23.5 });
  const c = L.census(); for (const k of ['butterfly', 'bee', 'hawk', 'swallow', 'snake', 'turtle']) assert.ok(!c[k], k + ' still about at night');
  for (let i = 0; i < 20 * 6; i++) L.update(.05, [3000, 1.7, 3000], { hour: 23.5 }); assert.equal(L.list.filter((a) => Math.hypot(a.p[0], a.p[2]) < 200).length, 0); assert.ok(L.sites.lawn.length === 0 || L.sites.lawn.every((q) => Math.hypot(q.x - 3000, q.z - 3000) < 170));
  const R = run(13, { rain: 1 }).census(); for (const k of ['butterfly', 'bee', 'dragonfly', 'snake', 'turtle', 'hawk']) assert.ok(!R[k], k + ' in the rain'); assert.ok(R.frog > 0 && R.duck > 0);
});

test('the meshes and the shaders: every form has its mesh, small, and nothing in the GLSL is cut off by a note', () => {
  const M = WL.shapes(); let tris = 0; for (const k in WL.SPECIES) { const f = WL.SPECIES[k].form; if (f) assert.ok(M.forms[f] && M.forms[f][1] > 0, k + ' has no mesh'); }
  for (const f in M.forms) { tris += M.forms[f][1] / 3; assert.ok(M.forms[f][1] / 3 < 200, f); } assert.equal(M.data.length / 8, Object.values(M.forms).reduce((n, f) => n + f[1], 0)); assert.ok(M.data.every(Number.isFinite)); assert.ok(tris < 1100);
  for (const src of [WL.VS, WL.FS, WL.GLSL, NK.EPIPHYTE]) for (const line of src.split('\n')) { const i = line.indexOf('//'); if (i >= 0) assert.ok(!/[;{}]\s*$/.test(line.slice(i)) || !/\w\s*=|\breturn\b|gl_Position/.test(line.slice(i + 2).replace(/[^;]*$/, '')), 'code after a note: ' + line.slice(0, 90)); }
  for (const src of [WL.VS, WL.FS, WL.GLSL, NK.EPIPHYTE]) { let d = 0; for (const ch of src) { if (ch === '{' || ch === '(') d++; if (ch === '}' || ch === ')') d--; assert.ok(d >= 0); } assert.equal(d, 0); }
});

test('lichens and mosses: moss in the shade and the wet, the grey rosettes gone in foul air, the orange one come in, and more of it all with neglect', () => {
  const E = WL.epiphytes, clean = E({ dirty: 0, north: .5 }), foul = E({ dirty: 1, north: .5 });
  assert.ok(clean.foliose > .3 && foul.foliose === 0 && foul.beard === 0); assert.ok(foul.xanthoria > clean.xanthoria * 2); assert.ok(foul.crust > 0 && foul.crust < clean.crust); assert.ok(foul.moss <= clean.moss);
  let last = 2; for (let d = 0; d <= 1.001; d += .1) { const f = E({ dirty: d, north: .5 }).foliose; assert.ok(f <= last); last = f; } // the air-quality gradient
  assert.ok(E({ dirty: .2, damp: 1 }).beard > 0 && E({ dirty: .6, damp: 1 }).beard === 0, 'beard lichen is the first to go');
  assert.ok(E({ north: 1, damp: .5 }).moss > E({ north: 0, damp: .5 }).moss + .3); assert.ok(E({ north: .5, damp: 1 }).moss > E({ north: .5, damp: 0 }).moss + .3); assert.equal(E({ north: 0, damp: 0 }).moss, 0);
  assert.ok(E({ north: 1 }).xanthoria < E({ north: 0 }).xanthoria, 'the orange lichen wants light');
  for (const k of ['moss', 'foliose', 'crust']) assert.ok(E({ dirty: .3, old: 1 })[k] > E({ dirty: .3, old: 0 })[k], k + ' with neglect'); assert.equal(E({ substrate: 0, north: 1, damp: 1, old: 1 }).moss, 0);
  // The GLSL does the same sums.
  assert.ok(WL.GLSL.includes('(.06+.42*north+.5*damp+.45*old)*(1.-.35*air)-.16') && WL.GLSL.includes('(.5+.25*old)*(1.-air)*(1.-air)*(.7+.3*north)') && WL.GLSL.includes('(.1+.42*air+.15*old)*(1.-.55*north)') && WL.GLSL.includes('(.3+.3*old)*(1.-.55*air)'));
  assert.match(WL.GLSL, /if\(uEpi\.z<=0\.\|\|near<=0\./); assert.match(NK.PLANT_FS, /if\(vPart<1\.5&&uBake<\.5\)base=epiBark\(/); assert.ok(NK.PLANT_FS.includes(NK.EPIPHYTE)); assert.match(NK.EPIPHYTE, /float near=1\.-smoothstep\(38\.,85\.,dd\);if\(near<=0\.\)return c;/);
  assert.match(NK.flat(NK.PLANT_FS), /uniform vec4 uEpi,uEpi2;/);
});

test('the air of a real city: worst at its centre and by its industry, clean at its edge and beyond; no city, clean air', () => {
  const p = { seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'industrial' } }) }, g = I.generate(p), A = WL.air(g), C = g.city;
  assert.ok(A.r > 100 && A.uniform[2] > 0 && A.uniform[3] === 1); assert.ok(WL.dirty(A, A.centre[0], A.centre[1]) > .95); assert.ok(WL.dirty(A, A.centre[0] + A.r * 1.2, A.centre[1] + A.r * 1.2) < (A.industry ? .5 : .01)); assert.equal(WL.dirty(A, 1e5, 1e5), 0);
  if (A.industry) assert.ok(WL.dirty(A, A.industry[0], A.industry[1]) >= .8);
  const zone = (x, z) => C.districts[C.zones[Math.min(C.G - 1, Math.max(0, Math.floor((z + g.span / 2) / C.gc))) * C.G + Math.min(C.G - 1, Math.max(0, Math.floor((x + g.span / 2) / C.gc)))]];
  assert.ok(['centre', 'market', 'civic', 'industrial', 'port', 'residential'].includes(zone(A.centre[0], A.centre[1])), 'the centre of the foul air is in town: ' + zone(A.centre[0], A.centre[1]));
  const none = WL.air({ span: 1000 }); assert.equal(none.uniform[3], 0); assert.equal(WL.dirty(none, 0, 0), 0); assert.ok(none.uniform[2] > 0, 'moss and lichens still grow out of town');
  // The world of a real city: its surface told as the animals take it, with trees, furniture and lamps to be found.
  const s = T.surface(g, p), Wd = WL.world(g, s, W.plan(g), I.names), kinds = {}; for (let x = -480; x <= 480; x += 24) for (let z = -480; z <= 480; z += 24) { const q = Wd.at(x, z); if (q) { kinds[q.k] = (kinds[q.k] || 0) + 1; assert.ok(Number.isFinite(q.y)); } }
  for (const k of ['road', 'paved']) assert.ok(kinds[k] > 3, k + ': ' + JSON.stringify(kinds)); assert.ok((kinds.turf || 0) + (kinds.meadow || 0) + (kinds.wood || 0) > 10); assert.ok((kinds.water || 0) + (kinds.sea || 0) > 0, JSON.stringify(kinds));
  assert.equal(Wd.at(1e4, 0), null); let trees = 0, props = 0, lamps = 0; for (let x = -400; x <= 400; x += 100) for (let z = -400; z <= 400; z += 100) { trees += Wd.trees(x, z, 40).length; props += Wd.props(x, z, 60).length; lamps += Wd.lamps(x, z, 60).length; }
  assert.ok(trees > 20 && props > 5 && lamps > 5, [trees, props, lamps].join());
  const L = WL.life(Wd, seeded(7)), at = [A.centre[0], s.sample(A.centre[0], A.centre[1]).y + 1.7, A.centre[1]]; for (let i = 0; i < 20 * 40; i++) L.update(.05, at, { hour: 13 }); assert.ok(L.list.length + L.swarms.length > 0, 'something lives in the middle of town'); for (const a of L.list) assert.ok(a.p.every(Number.isFinite));
});

test('it is wired in: the page loads it, the service worker keeps it, the explorer steps and draws it and tells the shaders the air', () => {
  const html = read('games/pigeoncity/index.html'), sw = read('sw.js'), fl = read('islandflight.js');
  assert.ok(html.includes('<script src="wildlife.js" defer>') && sw.includes("'./wildlife.js'")); assert.ok(html.indexOf('cityfx.js') < html.indexOf('wildlife.js') && html.indexOf('wildlife.js') < html.indexOf('islandflight.js'));
  assert.match(fl, /\.concat\(render\.wild\?\.heard\(nameOf\)\|\|\[\]\)/); assert.match(read('audio.js'), /if \(f\.kind === 'wild'\) \{[^\n]*shot\('call\/wings'[^\n]*shot\('call\/woodpecker'[^\n]*continue; \}/);
  const L = run(13), H = L.heard((g) => g.sp + g.at[0]); assert.ok(H.length > 2 && H.every((q) => q.kind === 'wild' && Number.isFinite(q.x) && Number.isFinite(q.z) && q.loud > 0 && /^w/.test(q.key))); assert.ok(!H.some((q) => /squirrel|owl/.test(q.key)), 'no wings to hear on a squirrel, and an owl flies without a sound');
  assert.match(fl, /\$\{WL\?WL\.GLSL:'vec3 epiphyte\(/); assert.match(fl, /c=epiphyte\(c,p,n,weights\.w,data,d\);/); assert.match(fl, /kerbMoss\(c,p,edge,d\)/); assert.match(fl, /wild\.update\(dt,\[s\.x,s\.y,s\.z\],\{hour:/); assert.match(fl, /wildFx\.draw\(\{VP,/); assert.match(fl, /kit\?\.air\?\.\(A\.uniform,A\.uniform2\)/);
});
