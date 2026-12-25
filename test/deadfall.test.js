/* node --test test/*.test.js — Deadfall (games/deadfall/): the rules, the island's plan, those who move, and that its page and
 * the service worker name the files it is made of. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const R = require('../games/deadfall/rules.js'), T = require('../games/deadfall/story.js'), W = require('../games/deadfall/world.js'), A = require('../games/deadfall/actors.js');
const I = require('../island.js'), C = require('../city.js');

test('the pack: stacks, pockets, ammunition apart, and what is made from what', () => {
  const G = R.newGame(); assert.equal(R.add(G, 'cloth', 10), 0); assert.equal(G.pack.length, 2); assert.equal(R.count(G, 'cloth'), 10);
  assert.equal(R.add(G, '9mm', 30), 0); assert.equal(G.pack.length, 2, 'ammunition takes no pocket');
  assert.ok(R.craft(G, R.RECIPES[0])); assert.equal(R.count(G, 'bandage'), 1); assert.equal(R.count(G, 'cloth'), 8);
  for (let i = 0; i < 20; i++) R.add(G, 'battery', 1); assert.ok(G.pack.length <= R.perks(G).slots); assert.equal(R.add(G, 'scrap', 1), 1, 'a full pack takes no more');
  assert.equal(R.take(G, 'medkit', 1), false); G.hp = 50; assert.deepEqual(R.use(G, 'bandage'), { healed: 25 });
});

test('a weapon: a magazine empties, reloads from what is carried, and cannot fire meanwhile', () => {
  const G = R.newGame(); R.add(G, 'pistol', 1); R.add(G, '9mm', 4); R.hold(G, 'pistol'); let t = 0, shots = 0;
  while (R.canFire(G, t)) { R.fire(G, t); t += 1; shots++; } assert.equal(shots, R.WEAPONS.pistol.mag); assert.ok(G.reloadT > 0); R.tick(G, 5); assert.equal(G.mags.pistol, 4); assert.equal(G.ammo['9mm'], 0);
  const f = R.fire(G, t + 9); assert.equal(f.pellets, 1); R.hold(G, 'bar'); assert.equal(R.fire(G, t + 20).melee, true);
});

test('the shotgun: loaded a shell at a time, and fired between two of them', () => {
  const G = R.newGame(), W0 = R.WEAPONS.shotgun; R.add(G, 'shotgun', 1); R.add(G, 'shell', 9); R.hold(G, 'shotgun'); G.mags.shotgun = 0; G.ammo.shell = 9; let t = 100;
  assert.ok(R.reload(G)); R.tick(G, R.reloadSpan(G) + .001); assert.equal(G.mags.shotgun, 1); assert.equal(G.ammo.shell, 8); assert.ok(G.reloadT > 0 && G.reloadN === 1, 'and goes on');
  assert.ok(R.canFire(G, t)); R.fire(G, t); assert.equal(G.mags.shotgun, 0);
  G.reloadT = 0; assert.ok(R.reload(G)); for (let i = 0; i < 200; i++) R.tick(G, .05); assert.equal(G.mags.shotgun, W0.mag); assert.equal(G.reloadT, 0); assert.equal(G.ammo.shell, 8 - W0.mag);
  G.mags.shotgun = 1; R.reload(G); R.tick(G, R.reloadSpan(G) * .5); assert.ok(R.canFire(G, t + 5)); R.fire(G, t + 5); if (G.mags.shotgun) assert.equal(G.reloadT, 0, 'a shot stops it');
});

test('what is in hand: every weapon has a body and arms, its sights come to the middle, and every pose is sound', () => {
  const V = require('../games/deadfall/viewmodel.js'), ok = (r) => r.list.every((q) => q.mesh && [...q.m, ...q.at].every(Number.isFinite));
  for (const id of R.ORDER) {
    const v = V.create(), now = { hold: id, aim: 0, speed: 0 }; let r; for (let i = 0; i < 90; i++) r = v.update(1 / 60, now); assert.ok(ok(r) && r.list.length >= 3, id); for (const q of r.list) assert.ok(q.mesh.verts.every(Number.isFinite) && Math.max(...q.mesh.indices) < q.mesh.verts.length / 10);
    if (V.WEAPON[id].sight) { for (let i = 0; i < 90; i++) r = v.update(1 / 60, { ...now, aim: 1 }); const g = r.list[0], S = V.WEAPON[id].sight, at = [0, 1].map((k) => g.at[k] + g.m[k] * S[0] + g.m[3 + k] * S[1] + g.m[6 + k] * S[2]); assert.ok(Math.hypot(...at) < .004, id + ' sights on the middle'); v.fire(id); }
    v.swing(); for (let i = 0; i < 70; i++) { r = v.update(1 / 60, { ...now, reload: { k: i / 70, empty: true, first: true }, run: i % 2 > 0, speed: 8 }); assert.ok(ok(r)); }
  }
});

test('striking the dead: heads count for more, runs multiply, ranks come of it', () => {
  const G = R.newGame(), z = (kind) => ({ kind, hp: R.KINDS[kind].hp, alive: true });
  const a = z('walker'); assert.equal(R.strike(G, a, { damage: 1.5 }).killed, false); const r = R.strike(G, a, { damage: 1.5 }); assert.ok(r.killed && r.points === 50);
  const b = z('walker'), h = R.strike(G, b, { damage: 1.5, head: true }); assert.ok(h.killed && h.points > r.points); assert.equal(G.tally.heads, 1); assert.equal(G.chain, 2);
  let ranked = 0; for (let i = 0; i < 20; i++) ranked = R.strike(G, z('walker'), { damage: 9 }).ranked || ranked; assert.ok(ranked >= 1 && R.perks(G).slots > 8);
  R.tick(G, 8); assert.equal(G.chain, 0); const lost = R.death(G).lost; assert.ok(lost > 0 && G.hp > 0 && G.tally.deaths === 1);
  assert.equal(R.grade(0).letter, 'D'); assert.equal(R.grade(70000).letter, 'S');
});

test('the other two groups: standing, what it means, and trade in rations', () => {
  const G = R.newGame(); assert.equal(R.attitude(G, 'cordon'), 'wary'); R.shift(G, 'cordon', -40); assert.equal(R.attitude(G, 'cordon'), 'hostile');
  assert.equal(R.buy(G, 'tally', 0), 'poor'); R.add(G, 'ration', 5); assert.equal(R.buy(G, 'tally', 0), 'ok'); assert.equal(G.ammo.shell, 6); assert.equal(R.count(G, 'ration'), 3);
  R.add(G, 'scrap', 5); assert.equal(R.gift(G, 'tally'), 'ok'); assert.ok(G.standing.tally > R.FACTIONS.tally.start); assert.equal(R.sell(G, 'tally', 0), 'poor');
  for (const f in R.TRADE) assert.ok(T.FACTIONS[f] && T.FACTIONS[f].warn.length && T.FACTIONS[f].colour);
});

test('the day: more of the dead after dark and as the days go, and a new day at six', () => {
  const G = R.newGame(); G.hour = 12; const noon = R.crowd(G, 'centre'); G.hour = 23; assert.ok(R.crowd(G, 'centre') > noon); assert.equal(R.phase(23), 'night'); assert.equal(R.dark(12), 0);
  G.hour = 5.99; assert.equal(R.tick(G, R.HOUR), 'day'); assert.equal(G.day, 2); assert.deepEqual(R.loot('house', 7), R.loot('house', 7)); assert.ok(R.loot('shop', 3).length >= 1);
  for (const k of ['house', 'shop', 'garage', 'office', 'wreck']) for (const q of R.loot(k, 11)) assert.ok(R.nameOf(q.id) !== q.id, q.id);
});

test('the missions can be done from first to last, and name only what exists', () => {
  const seen = []; const G = R.newGame(), Q = R.Quest.create({ missions: T.MISSIONS, emit: (t, e) => { seen.push(t); if (t === 'got') for (const [id, n] of e.items) R.add(G, id, n); } }); Q.begin(); let guard = 0;
  while (Q.mission() && guard++ < 200) {
    const v = Q.step();
    if (v.do === 'search') for (const id of v.at) Q.on('search', { id }); else if (v.do === 'kill') Q.on('kill', { kind: 'walker' }); else if (v.do === 'reach') Q.on('at', { id: v.at });
    else if (v.do === 'have') { R.add(G, v.item, v.n); Q.on('pack', { count: (id) => R.count(G, id) }); } else if (v.do === 'give') { assert.ok(R.count(G, v.item) >= 1, v.item + ' is carried when it is asked for'); R.take(G, v.item, v.n || 1); Q.on('give', { id: v.at }); }
    else if (v.do === 'clear') Q.on('clear', { id: v.at }); else if (v.do === 'hold') Q.tick(v.secs + 1, true);
  }
  assert.ok(Q.state.over); assert.equal(Q.state.done.length, T.MISSIONS.length); assert.ok(seen.includes('end'));
  for (const m of T.MISSIONS) for (const [id] of m.give) assert.ok(R.ITEMS[id] || R.WEAPONS[id] || id in R.newGame().ammo, id);
});

test('the island: a town, and every place the missions name, apart from one another, on dry open ground', () => {
  const seed = 4211, p = W.params(I, C, seed), g = I.generate(p); assert.ok(W.real(g)); assert.equal(p.island.city.wear, 100); assert.equal(p.island.city.pedestrians, 0);
  const P = W.plan(g, seed), again = W.plan(g, seed); assert.deepEqual(Object.keys(P.places), Object.keys(again.places)); assert.equal(P.home.x, again.home.x);
  for (const m of T.MISSIONS) for (const v of m.steps) for (const id of [].concat(v.at || [], v.alt || [])) { const q = P.places[id]; assert.ok(q, id); assert.ok(P.dry(q.x, q.z), id + ' is dry'); assert.ok(!P.built(q.x, q.z), id + ' is not inside a building'); }
  assert.equal(P.camps.length, 2); for (const c of P.camps) { assert.ok(Math.hypot(c.x - P.home.x, c.z - P.home.z) > 300); assert.ok(c.posts.length >= 3); assert.ok(Math.hypot(c.cx - c.x, c.cz - c.z) > 6, 'what a camp keeps is behind its gate'); }
  assert.ok(Math.hypot(P.camps[0].x - P.camps[1].x, P.camps[0].z - P.camps[1].z) > 300); assert.ok(P.caches.length > 120 && P.nests.length >= 4 && P.wrecks.length > 100);
  for (const id of ['clinic', 'depot', 'mast', 'drop']) assert.ok(P.caches.some((c) => c.id === id), id + ' can be searched'); assert.ok(P.nests.some((n) => n.id === 'mast' && n.boss));
  assert.equal(W.course(W.bearing(0, 0, 0, -120)), '120 m N');
});

test('those who move: the dead come for one, hear a noise, and stop at a wall; a shot strikes what it is aimed at', () => {
  const K = R.KINDS.walker, open = () => false, c = { K, blocked: open, night: 0, lure: null, rnd: () => .5, bite() { c.bitten = (c.bitten || 0) + 1; } };
  const z = { x: 10, z: 0, kind: 'walker', alive: true, state: 'idle', home: [10, 0], h: 0 }, me = { x: 0, z: 0, safe: false, mode: 'walk' };
  for (let i = 0; i < 400; i++) A.dead(z, .05, me, c); assert.equal(z.state, 'chase'); assert.ok(Math.hypot(z.x, z.z) < 1.4); assert.ok(c.bitten >= 1);
  const far = { x: 60, z: 0, kind: 'walker', alive: true, state: 'idle', home: [60, 0], h: 0 }; A.dead(far, .05, me, c); assert.equal(far.state, 'idle'); assert.equal(A.noise([far], 0, 0, 80), 1); assert.equal(far.state, 'seek');
  const shut = { x: 10, z: 0, kind: 'walker', alive: true, state: 'idle', home: [10, 0], h: 0 }; for (let i = 0; i < 200; i++) A.dead(shut, .05, me, { ...c, blocked: (x) => x < 6 }); assert.ok(shut.x >= 5.9, 'a wall stops it');
  A.dead(z, .05, { ...me, safe: true }, c); assert.equal(z.state, 'idle', 'nothing follows through the door');
  const list = [{ x: 0, z: -10, gy: 0, r: .4, tall: 1.78, alive: true }, { x: 0, z: -20, gy: 0, r: .4, tall: 1.78, alive: true }];
  const body = A.rayHit([0, 1.2, 0], [0, 0, -1], list, 50); assert.ok(body.who === list[0] && !body.head); assert.ok(A.rayHit([0, 1.65, 0], [0, 0, -1], list, 50).head); assert.equal(A.rayHit([0, 1.2, 0], [1, 0, 0], list, 50), null); assert.equal(A.rayHit([0, 1.2, 0], [0, 0, -1], list, 5), null);
  assert.ok(A.hitChance(5) > A.hitChance(60)); assert.ok(A.hitChance(20, 8) < A.hitChance(20)); assert.equal(A.sight((x) => x > 4 && x < 6, 0, 0, 10, 0), false); assert.equal(A.sight(open, 0, 0, 10, 0), true);
});

test('the others: wary men warn one who is past the gate and then turn on them; hostile ones shoot; the dead come first', () => {
  const said = [], c = { mood: 'wary', inside: true, blocked: () => false, sees: () => true, foe: () => null, shoot(m, z) { c.shots = (c.shots || 0) + 1; c.at = z; }, say: (m, k) => said.push(k), provoke() { c.provoked = true; }, rnd: () => .5 };
  const m = { x: 10, z: 0, post: { x: 10, z: 0 }, state: 'post', h: 0 }, me = { x: 0, z: 0, safe: false, mode: 'walk' };
  for (let i = 0; i < 100; i++) A.man(m, .1, me, c); assert.ok(said.filter((k) => k === 'warn').length >= 2); assert.ok(c.provoked); assert.ok(!c.shots);
  c.inside = false; A.man(m, .1, me, c); assert.equal(m.state, 'post'); c.mood = 'hostile'; for (let i = 0; i < 40; i++) A.man(m, .1, me, c); assert.equal(m.state, 'fight'); assert.ok(c.shots >= 1 && c.at === null);
  const z = { x: 12, z: 0, alive: true }; c.foe = () => z; c.shots = 0; for (let i = 0; i < 30; i++) A.man(m, .1, me, c); assert.ok(c.shots >= 1 && c.at === z);
});

test('the page is of the engine\'s version and names its files, and the service worker keeps them', () => {
  const page = fs.readFileSync('games/deadfall/index.html', 'utf8'), sw = fs.readFileSync('sw.js', 'utf8'), version = /'([\d.]+)'/.exec(fs.readFileSync('version.js', 'utf8'))[1];
  assert.ok(page.includes('data-version="' + version + '"')); assert.ok(page.includes('data-kiosk="deadfall"'));
  for (const f of fs.readdirSync('games/deadfall').filter((n) => /\.(js|css)$/.test(n))) { assert.ok(page.includes('games/deadfall/' + f), f + ' is on the page'); assert.ok(sw.includes("'./games/deadfall/" + f + "'"), f + ' is kept'); }
  for (const m of page.matchAll(/<script src="([^"]+)"/g)) assert.ok(fs.existsSync(m[1]), m[1]);
});
