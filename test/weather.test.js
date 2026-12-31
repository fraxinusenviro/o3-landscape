/* 4.7: the weather (weather.js): what the sky does over a city's time, what that leaves on the ground, and what it does to a tyre. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), W = require('../weather.js');
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

test('the same seed and second give the same weather, however they are asked for; another seed gives another', () => {
  for (const t of [0, 77.3, 301, 944.4, 5000]) assert.deepEqual(W.at(4211, t), W.at(4211, t));
  const a = [], b = []; for (let n = 1; n < 40; n++) { a.push(W.story(1, n)); b.push(W.story(2, n)); } assert.notDeepEqual(a, b);
});
test('a city begins fair, and weather comes in its second spell; every story is told somewhere', () => {
  const seen = new Set(), cold = new Set();
  for (let seed = 1; seed < 60; seed++) { assert.equal(W.story(seed, 0), 'fair'); assert.notEqual(W.story(seed, 1), 'fair'); const w = W.at(seed, 5); assert.ok(w.rain === 0 && w.cover < .2, 'a clear start'); for (let n = 1; n < 30; n++) { seen.add(W.story(seed, n, { cold: false })); cold.add(W.story(seed, n, { cold: true })); } }
  assert.deepEqual([...seen].sort(), ['cloud', 'fair', 'front', 'mist', 'showers']); assert.ok(cold.has('snow'), 'it snows where it is cold'); assert.ok(!seen.has('snow'), 'and not where it is not');
});
test('it never jumps: from one second to the next, and from one spell into the next', () => {
  for (const seed of [3, 4211, 90210]) { let was = W.at(seed, 0); for (let t = .5; t < W.SPELL * 9; t += .5) { const w = W.at(seed, t); for (const k of ['cover', 'storm', 'fog', 'snow']) assert.ok(Math.abs(w[k] - was[k]) < .03, k + ' at ' + t + ': ' + was[k] + ' → ' + w[k]); assert.ok(Math.abs(w.rain - was.rain) < .12, 'rain at ' + t); was = w; } }
});
test('a front: cloud builds, it rains, the storm is in the middle, and it clears', () => {
  let seed = 1, n = 1; while (W.story(seed, n) !== 'front') if (++n > 40) { n = 1; seed++; }
  const at = (u) => W.at(seed, (n + u) * W.SPELL), a = at(.02), b = at(.2), c = at(.5), d = at(.75), e = at(.99);
  assert.ok(a.cover < .3 && a.rain === 0); assert.ok(b.cover > .6 && b.storm === 0, 'cloud first'); assert.ok(c.storm > .9 && c.rain > .9 && c.label === 'Thunderstorm'); assert.ok(d.storm < .3 && d.cover > .6); assert.ok(e.cover < .2 && e.rain === 0, 'and clear after');
  assert.ok(c.wind.speed > b.wind.speed * .8 && W.windAt(seed, 10, W.KINDS.storm.wind).speed > W.windAt(seed, 10, W.KINDS.clear.wind).speed * 3, 'a storm blows');
});
test('the wind gusts and veers, and carries things the way it blows', () => {
  let lo = 9, hi = 0; const dirs = new Set(); for (let t = 0; t < 600; t += .7) { const w = W.windAt(7, t, 6); lo = Math.min(lo, w.speed); hi = Math.max(hi, w.speed); dirs.add(Math.round(w.dir / 5)); assert.ok(near(Math.hypot(w.x, w.z), w.speed, 1e-9)); }
  assert.ok(hi > lo * 1.8 && lo > 1.5 && hi < 12, lo + ' … ' + hi); assert.ok(dirs.size > 4, 'it veers');
  const n = W.windAt(7, 0, 5); n.dir = 0; const s = W.windAt(1, 3, 5), a = s.dir * Math.PI / 180; assert.ok(near(s.x, -Math.sin(a) * s.speed, 1e-9) && near(s.z, Math.cos(a) * s.speed, 1e-9), 'from the north it blows south (+z)');
});
test('the ground: soaked in seconds, dry in minutes, puddles after the wet and gone last; snow settles and melts', () => {
  const G = W.ground(), rain = W.at(1, 0, { hold: 'rain' }), clear = W.at(1, 0, { hold: 'clear' }); let t = 0;
  while (G.wet < .95 && t < 60) { W.soak(G, rain, .1); t += .1; } assert.ok(t > 4 && t < 30, 'soaked in ' + t); assert.ok(G.puddle < .2, 'puddles come after');
  for (let i = 0; i < 900; i++) W.soak(G, rain, .1); assert.ok(G.puddle > .6 && G.run > .5, 'and they come: ' + G.puddle);
  let dry = 0, gone = 0; for (t = 0; t < 900 && !gone; t += .5) { W.soak(G, clear, .5, 1); if (!dry && G.wet <= .26) dry = t; if (G.puddle === 0) gone = t; } assert.ok(dry > 30 && dry < 300, 'dry in ' + dry); assert.ok(gone > dry, 'the puddles last longer: ' + gone); assert.ok(G.run < .05 && G.since > 60);
  for (let i = 0; i < 400; i++) W.soak(G, clear, .5, 1); assert.equal(G.wet, 0);
  const cloud = W.ground(), sun = W.ground(); cloud.wet = sun.wet = 1; for (let i = 0; i < 100; i++) { W.soak(cloud, W.at(1, 0, { hold: 'overcast' }), .5, .2); W.soak(sun, clear, .5, 1); } assert.ok(sun.wet < cloud.wet, 'the sun dries it faster');
  const S = W.ground(), snow = W.at(1, 0, { hold: 'snow' }); for (let i = 0; i < 600; i++) W.soak(S, snow, .1); assert.ok(S.snow > .5 && S.wet < .1); const deep = S.snow; for (let i = 0; i < 100; i++) W.soak(S, rain, .1); assert.ok(S.snow < deep - .3 && S.wet > .5, 'rain takes the snow away and leaves it wet');
});
test('a wet road holds less and takes longer to stop on; snow less again; never nothing', () => {
  const dry = W.ground(), wet = { ...W.ground(), wet: 1 }, flood = { ...wet, puddle: 1 }, snow = { ...W.ground(), snow: 1 };
  assert.equal(W.grip(dry), 1); assert.ok(W.grip(wet) < .8 && W.grip(wet) > .6); assert.ok(W.grip(flood) < W.grip(wet)); assert.ok(W.grip(snow) < W.grip(flood) && W.grip(snow) >= .42);
  assert.ok(near(W.stop(20, 8, dry), 25)); assert.ok(W.stop(20, 8, wet) > 31 && W.stop(20, 8, snow) > 45);
});
test('rain falls with the wind and slants with whoever moves through it; snow drifts', () => {
  const calm = { rain: .6, snow: 0, wind: { x: 0, z: 0, speed: 0 } }, blown = { rain: .6, snow: 0, wind: { x: 8, z: 0, speed: 8 } };
  const a = W.fall(calm), b = W.fall(blown), c = W.fall(calm, [0, 0, -20]); assert.ok(near(a.slant, 0, 1e-9) && a.v[1] < -6 && a.v[1] > -9.5);
  assert.ok(b.slant > .5 && b.v[0] > 5, 'with the wind'); assert.ok(c.slant > 1 && c.rel[2] === 20, 'and it comes at a driver'); assert.ok(W.fall({ ...calm, rain: 1 }).speed > a.speed, 'big drops fall faster');
  const s = W.fall({ rain: 0, snow: .8, wind: { x: 3, z: 0, speed: 3 } }); assert.ok(s.snow && s.v[1] > -2 && s.slant > 1, 'snow goes mostly sideways');
});
test('lightning: only in a storm, one stroke lights the sky for a moment, and the thunder comes at the speed of sound', () => {
  assert.equal(W.strike(5, 100, 0), null); assert.equal(W.flash(5, 100, 0), 0); let n = 0, lit = 0, last = null;
  for (let t = 0; t < 600; t += .02) { const s = W.strike(5, t, 1), f = W.flash(5, t, 1); assert.ok(f >= 0 && f <= 1); if (f > .05) lit++; if (s && (!last || s.t !== last.t)) { n++; last = s; assert.ok(s.t <= t && t - s.t < .05, 'seen as it happens'); assert.ok(near(s.delay, s.dist / 343, 1e-9) && s.dist >= 300 && s.dist < 5600); assert.ok(W.flash(5, s.t + .01, 1) > .3, 'it flashes'); assert.equal(W.flash(5, s.t + 1.2, 1) > .2 && !W.strike(5, s.t + 1.2, 1).t === s.t, false); } }
  assert.ok(n > 20 && n < 70, n + ' strokes in ten minutes'); assert.ok(lit * .02 < n * .7, 'dark between them');
  let weak = 0, w0 = null; for (let t = 0; t < 600; t += .1) { const s = W.strike(5, t, .3); if (s && (!w0 || s.t !== w0.t)) { weak++; w0 = s; } } assert.ok(weak < n, 'fewer in a lesser storm');
});
test('a rainbow wants rain, a low sun and a break in the cloud', () => {
  const shower = { rain: .3, cover: .4, fog: 0, snow: 0 }; assert.ok(W.rainbow(shower, 15) > .8); assert.equal(W.rainbow(shower, 60), 0); assert.equal(W.rainbow(shower, -5), 0); assert.equal(W.rainbow({ ...shower, cover: 1 }, 15), 0);
  const after = { rain: 0, cover: .3, fog: 0, snow: 0 }; assert.ok(W.rainbow(after, 15, 30) > .5); assert.equal(W.rainbow(after, 15, 400), 0);
});
test('the sky it asks of the atmosphere, and who stays out in it', () => {
  const A = require('../atmosphere.js'), ids = (k) => W.sky(W.at(1, 0, { hold: k })).map((q) => q[0]);
  assert.deepEqual(ids('clear'), []); assert.deepEqual(ids('overcast'), ['overcast']); assert.deepEqual(ids('storm'), ['overcast', 'storm']); assert.ok(ids('fog').includes('fog'));
  for (const k of Object.keys(W.KINDS)) for (const [id, amount, p] of W.sky(W.at(1, 0, { hold: k }))) { assert.ok(A.byId(id), id); assert.ok(amount > 0 && amount <= 1); assert.ok(A.compute(id, p, 12)); }
  const dry = W.out(W.at(1, 0, { hold: 'clear' })), wet = W.out(W.at(1, 0, { hold: 'rain' })); assert.equal(dry.people, 1); assert.equal(dry.umbrellas, 0); assert.ok(wet.people < .6 && wet.umbrellas > .5 && wet.hurry > 1.2);
  assert.equal(W.at(9, 50, { hold: 'storm' }).label, 'Thunderstorm'); assert.equal(W.at(9, 50, { hold: 'snow' }).kind, 'snow');
});

/* ---- in the game (games/pigeoncity/elements.js) and on the screen (weatherfx.js) */
const EL = require('../games/pigeoncity/elements.js'), FX = require('../weatherfx.js'), FR = require('../fire.js'), I = require('../island.js'), WK = require('../cityworks.js'), fs = require('fs'), path = require('path');
test('the drops that are drawn, and the map of what they land on', () => {
  assert.equal(FX.drops(0), 0); assert.ok(FX.drops(.2) > 300 && FX.drops(.2) < FX.drops(.6) && FX.drops(1) === FX.MOST); assert.ok(FX.drops(.8, true) < FX.drops(.8), 'fewer flakes than drops');
  const roof = (x, z) => (x > 10 && x < 20 && z > 0 && z < 8 ? 12 : 1), m = FX.cover(8, 0, 0, 32, roof); assert.equal(m.length, 64); assert.equal(m[0], 1); assert.equal(m[0 * 8 + 3], 12, 'a roof at (14, 2)'); assert.equal(m[2 * 8 + 3], 1);
  const part = new Float32Array(64).fill(-1); FX.cover(8, 0, 0, 32, roof, part, 2, 4); assert.equal(part[0], -1); assert.equal(part[2 * 8], 1); assert.equal(part[4 * 8], -1, 'a few rows at a time');
  for (const src of [FX.VS, FX.FS]) for (const line of src.split('\n')) { const i = line.indexOf('//'); assert.ok(i < 0 || line.trim().startsWith('//') || !/[;{}=]/.test(line.slice(i)), 'a note with code after it: ' + line.slice(0, 60)); }
});
test('the engine comes along the nearest street, on its right, and stops short of the fire', () => {
  const roads = [{ line: [[0, 0], [300, 0]], half: 5 }, { line: [[0, 400], [300, 400]], half: 5 }], a = EL.approach(roads, 200, 6); assert.ok(a && a.dir === 1 && a.from === 30 && a.to === 190 && a.end === 300);
  const p = a.at(a.to), q = a.at(a.from); assert.ok(Math.abs(p[0] - 190) < 1e-9 && p[1] > 1 && p[1] < 3, 'on the right, going east'); assert.ok(Math.abs(p[2] - Math.PI / 2) < 1e-9 && q[0] === 30);
  const b = EL.approach(roads, 40, -4); assert.equal(b.dir, -1); assert.ok(b.from === 210 && b.to === 50 && b.at(b.to)[1] < -1, 'from the longer end'); assert.equal(EL.approach(roads, 150, 200), null, 'no street, no engine');
});
test('what arson pays: by what it is, and half for what catches from it', () => {
  for (const k of Object.values(FR.KIND)) { assert.ok(EL.PRICE[k] > 0, k); assert.ok(EL.NAME[k], k); } assert.equal(EL.price('dumpster'), 70); assert.equal(EL.price('wheelies', 'spread'), 15); assert.equal(EL.price('hydrant'), 0); assert.ok(EL.price('parked') > EL.price('bin'));
  assert.equal(EL.CYCLE[0], null); for (const k of EL.CYCLE.slice(1)) assert.ok(W.KINDS[k], k);
  for (const k of ['engine', 'hulk', 'heap']) { const m = EL.MESH[k](); assert.ok(m.verts.length % WK.STRIDE === 0 && m.indices.length > 100 && m.indices.length < 3000 && m.verts.every(Number.isFinite), k); } assert.equal(EL.MESH.umbrella.length, 6);
});
test('in the game: a held storm soaks the street, takes grip and sends rain to the picture; what is lit burns, pays, and leaves a heap', () => {
  const g = I.generate({ seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'village' } }) }), P = WK.plan(g), stack = P.props.find((q) => q.kind === 'pallets' && WK.bodies(q)); assert.ok(stack, 'a stack of pallets somewhere');
  const notes = [], paid = [], taken = [], movers = [], s = { x: stack.x, z: stack.z + 1.6, y: 1.7, yaw: 0, mode: 'walk', hour: 10, sky: null }, flat = (x, z, o = {}) => { o.y = 0; o.paved = false; o.road = 9; o.depth = -1; o.deck = -Infinity; o.biome = 0; return o; };
  const render = { view: { x: s.x, y: 1.7, z: s.z, sy: 0, cy: 1, cp: 1 }, loose: { bodies: [] }, fx: { jets: [] }, take: (r) => taken.push(r) }; let k = 5; const rnd = () => ((k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296);
  const E = EL.create({ g, seed: 9, movers, rnd, el: null, y: () => 0, note: (t) => notes.push(t), pay: (n, l, side) => paid.push([n, l, side]), s, render, surface: { sample: flat, blocked: () => false, wallHit: () => null }, busy: false, push() {} });
  const run = (sec) => { for (let t = 0; t < sec; t += .1) E.tick(.1, false); };
  run(1); assert.equal(render.weather.rain, null); assert.equal(E.w.label, 'Clear'); assert.equal(s.gripK, 1);
  // fire first, while it is dry
  assert.equal(E.key({ code: 'KeyT' }), true); assert.equal(E.fire.fires.length, 1, notes.join(' | ')); assert.equal(E.fire.fires[0].kind, 'pallets'); assert.deepEqual(paid[0], [40, 'Arson: pallets', 'mayhem']); assert.ok(/catches/.test(notes[0]));
  E.key({ code: 'KeyT' }); assert.equal(E.fire.fires.length, 1, 'not twice');
  const streets = g.roads; g.roads = []; run(4); assert.ok(render.weather.lights[3] > 0, 'it lights the street'); assert.equal(render.weather.fires, E.fire.fires);
  run(150); assert.ok(taken.length >= 1, 'what has burnt is gone from the street'); assert.ok(movers.some((m) => m.mesh === EL.MESH.heap()), 'and a heap is left'); g.roads = streets; assert.ok(E.fire.scars.length >= 1); assert.ok(paid.length >= 1 && paid.every((q) => q[2] === 'mayhem' && q[0] > 0));
  // then the weather
  E.key({ code: 'KeyY' }); assert.equal(E.hold, 'rain'); E.key({ code: 'KeyY' }); assert.equal(E.hold, 'storm'); run(40); assert.equal(E.w.label, 'Thunderstorm'); assert.ok(E.G.wet > .95 && E.G.puddle > .2, JSON.stringify(E.G));
  const V = render.weather; assert.ok(V.rain && V.rain.amount > .9 && V.rain.fall[1] < -8 && !V.rain.snow); assert.ok(V.wet > .95 && V.raining > .9 && V.sound.rain > 1); assert.ok(Math.hypot(V.wind[0], V.wind[1]) > 4, 'it blows');
  s.mode = 'drive'; run(.2); assert.ok(s.gripK < .75 && s.gripK > .5, 'less grip: ' + s.gripK); s.mode = 'walk';
  const before = E.fire.fires.length; s.x += 40; notes.length = 0; E.key({ code: 'KeyT' }); assert.equal(E.fire.fires.length, before, 'wet grass does not take'); assert.ok(/wet/i.test(notes[0]), notes[0]);
  run(.5); E.tick(.1, true); assert.equal(render.weather.rain, null, 'not under a roof'); assert.ok(render.weather.sound.rain > 0 && render.weather.sound.rain < .5, 'but it is heard');
  const kept = E.pack(); assert.equal(kept.hold, 'storm'); assert.ok(kept.t > 190); const again = EL.create({ g, seed: 9, movers: [], rnd, note() {}, pay() {}, saved: kept, s, render, surface: { sample: flat, blocked: () => false, wallHit: () => null } }); assert.equal(again.hold, 'storm'); assert.equal(again.t, kept.t);
  E.reset(); assert.equal(render.weather, null); assert.equal(movers.length, 0); assert.equal(s.gripK, 1);
});
test('the pages load it, and the worker keeps it', () => {
  const root = path.join(__dirname, '..'), page = fs.readFileSync(path.join(root, 'games/pigeoncity/index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const f of ['weather.js', 'fire.js', 'weatherfx.js', 'games/pigeoncity/elements.js']) { assert.ok(page.includes('src="' + f + '"'), f); assert.ok(sw.includes("'./" + f + "'"), f); }
  assert.ok(page.indexOf('weatherfx.js') < page.indexOf('islandflight.js') && page.indexOf('elements.js') < page.indexOf('pigeoncity/play.js'));
});
