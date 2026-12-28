'use strict';
/* THE DOORS THAT OPEN (3.5): the landmarks and the doors of the story's city (places.js), what is behind them (indoors.js, interiors.js), what is
 * below (underworld.js), and the going in and out (games/pigeoncity/explore.js). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), r = (m) => require(path.join(R, m));
const I = r('island.js'), C = r('city.js'), WK = r('cityworks.js'), W = r('games/pigeoncity/world.js'), PL = r('places.js'), IN = r('interiors.js'), U = r('underworld.js'), X = r('games/pigeoncity/explore.js');
const g = I.generate(W.params(I, C)); W.surround && W.surround(g, I); W.shape(g, I); g.places = true; W.christen(g, { story: true, seed: 1 }); const P = WK.plan(g), D = P.doors, HERO = ['cathedral', 'cityhall', 'colosseum', 'lookout', 'observatory', 'foundry', 'yard', 'monolith'];
const clear = (p, s, k) => { assert.ok(p.within(s.x, s.z, s.y), k + ' is on no floor'); assert.ok(!p.blocked(s.x, s.z, .3, s.y), k + ' is in something'); };

test('the landmarks have room, a front and a door each; a city that did not ask for them has none', () => {
  for (const k of HERO) { const s = P.sites.find((q) => q.kind === k); assert.ok(s && s.hero, k); assert.ok(D.some((d) => d.id === 'hero:' + k), k + ' has a door'); for (const b of g.buildings) assert.ok(Math.hypot(b.x - s.x, b.z - s.z) > Math.min(s.w, s.d) / 2, k + ' on a building'); }
  assert.equal(new Set(D.map((d) => d.id)).size, D.length); const v = I.generate({ seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'village' } }) }); assert.ok(!WK.plan(v).sites.some((s) => s.hero)); assert.ok(!(WK.plan(v).doors || []).length);
});
test('the doors of ordinary buildings are on a building’s wall, by a street, and well apart', () => {
  const L = D.filter((d) => d.b !== undefined); assert.ok(L.length >= 12, L.length + ' doors'); assert.ok(new Set(L.map((d) => d.kind)).size >= 5);
  L.forEach((d, i) => { const b = g.buildings[d.b]; assert.ok(Math.hypot(b.x - d.x, b.z - d.z) < Math.hypot(b.w, b.depth) / 2 + 3, d.id); for (const e of L.slice(i + 1)) assert.ok(Math.hypot(e.x - d.x, e.z - d.z) > 25, d.id + ' and ' + e.id); }); assert.ok(P.props.filter((p) => p.kind === 'doorway').length >= L.length, 'each is marked on the street');
});
test('behind every door: a floor to stand on, a way out, sound meshes, people who are not in the furniture', () => {
  const kinds = new Set(); for (const d of D) { if (d.under) continue; const p = PL.inside(g, d); assert.equal(PL.inside(g, d), p, 'made once'); kinds.add(p.kind); clear(p, p.entry, d.id); assert.ok(p.links.some((l) => l.to === 'out'), d.id + ': no way out'); { const e = p.entry, b = [e.x - Math.sin(e.yaw) * 1.7, e.z + Math.cos(e.yaw) * 1.7]; assert.ok(!p.sees(b[0], b[1], e.y), d.id + ': the eye goes out through the door'); } assert.ok(p.verts.every(Number.isFinite)); const n = p.verts.length / 13; assert.ok(p.indices.every((i) => i < n)); for (const l of p.links) if (l.to && l.to.x !== undefined) clear(p, l.to, d.id + ' ' + l.label); for (const q of p.people) assert.ok(q.say.length, d.id); }
  assert.ok(kinds.size >= 12, [...kinds].join()); for (const k of HERO) assert.ok(kinds.has(k)); assert.ok(IN.KINDS.length >= 16);
});
test('the underworld: sewers, subway, galleries, caves, a river, a lake and a bunker, all of it to be reached on foot', () => {
  const p = U.build(g), zones = new Set(), seen = new Set(), q = [], S = .5; for (const [k, s] of Object.entries(p.spots)) clear(p, s, k);
  const add = (x, z, y) => { x = Math.round(x / S) * S; z = Math.round(z / S) * S; const c = p.local(x, z); if (!p.open(c[0], c[1], y) || p.blocked(x, z, .3, y)) return; p.within(x, z, y); y = p.floor; const k = x + ',' + z + ',' + Math.round(y / 1.2); if (seen.has(k)) return; seen.add(k); q.push([x, z, y]); }, near = (s) => { for (let a = -1; a <= 1; a += .5) for (let b = -1; b <= 1; b += .5) add(s.x + a, s.z + b, s.y); };
  near(p.spots.hatch0 || Object.values(p.spots)[0]); const hit = new Set(); while (q.length) { const [x, z, y] = q.pop(); zones.add(p.where(x, z, y)); for (const [a, b] of [[S, 0], [-S, 0], [0, S], [0, -S]]) add(x + a, z + b, y); for (const l of p.links) if (!hit.has(l) && Math.hypot(l.x - x, l.z - z) < l.r && Math.abs(l.y - y) < 1.5) { hit.add(l); if (l.to && l.to.x !== undefined) near(l.to); } }
  for (const z of ['the Sewers', 'the Subway', 'the Galleries', 'the Caves', 'the Underground River', 'the Lake Below', 'the Bunker']) assert.ok(zones.has(z), z + ' cannot be reached'); assert.deepEqual(p.links.filter((l) => l.to && !hit.has(l)).map((l) => l.label), []);
  for (const d of D) if (d.under) { assert.ok(p.spots[d.under], d.id); } for (const l of p.links) if (l.to === 'out') assert.ok(l.out && Number.isFinite(l.out.x), l.label);
});
test('in at a door, down to the crypt, up in another street; a game saved below is taken up at the doorstep', () => {
  const s = { x: 0, z: 0, y: 0, yaw: 0, mode: 'walk' }, paid = [], render = {}, surface = { at: null, enter(p) { this.at = p; } }, said = []; const x = X.create({ g, P: PL, s, render, surface, state: null, pay: (n, t) => paid.push([n, t]), note: (t) => said.push(t), banner() {}, bubble() {}, chime() {}, save() {}, where() {}, talking: () => false, y: () => 5, free: () => true, cast: () => 0, person: () => ({}), inside() {}, dialog: null, hunted: false });
  const d = D.find((q) => q.id === 'hero:cathedral'); s.x = d.x; s.z = d.z; s.y = 6.7; const a = x.near(); assert.equal(a.label, 'Enter the Cathedral'); a.run(); assert.equal(surface.at, x.place); assert.equal(x.place.kind, 'cathedral'); assert.equal(paid.length, 1); assert.ok(x.near().label);
  const h = x.home(); assert.equal(h.x, d.x); assert.equal(h.mode, 'walk'); const down = x.place.links.find((l) => l.to && l.to.under); x.go(down); assert.equal(x.place.kind, 'under'); const up = x.place.links.find((l) => l.to === 'out'); x.go(up); assert.equal(x.place, null); assert.equal(surface.at, null); assert.ok(Math.hypot(s.x - up.out.x, s.z - up.out.z) < 9); assert.equal(s.y, 6.7);
  x.enter(d.id); assert.equal(paid.filter((p) => p[1] === 'The Cathedral').length, 1, 'paid for once'); const again = X.create({ g, P: PL, s, state: x.pack() }); assert.ok(again.found(d)); s.mode = 'drive'; assert.equal(x.near(), null);
});
test('the page and the worker have the new files, in order', () => {
  const page = fs.readFileSync(path.join(R, 'games/pigeoncity/index.html'), 'utf8'), sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8'), F = ['places.js', 'cityworks.js', 'indoors.js', 'interiors.js', 'underworld.js', 'islandflight.js', 'games/pigeoncity/explore.js', 'games/pigeoncity/play.js']; let at = -1; for (const f of F) { const i = page.indexOf(`<script src="${f}" defer>`); assert.ok(i > at, f); at = i; assert.ok(sw.includes(`'./${f}'`), f); }
});
